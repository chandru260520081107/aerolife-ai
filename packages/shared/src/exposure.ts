/**
 * Screening-level inhalation exposure estimates.
 *
 * IMPORTANT: this is a comparative screening model, not personal dosimetry and
 * not a health prediction. It combines ambient concentration, time spent,
 * breathing rate and an assumed protection factor so the app can compare
 * activity patterns ("walk during the cleaner hour", "car cabin with recirculation")
 * in a transparent way.
 */

export interface ExposureInput {
  concentrationUgM3: number;
  durationMinutes: number;
  /** Litres per minute of inhaled air. */
  breathingRateLpm: number;
  /** 0–1 multiplier applied to ambient concentration. */
  protectionFactor: number;
}

export interface ExposureResult {
  inhaledUg: number;
  formula: string;
  assumptions: string[];
}

export const BREATHING_RATES_LPM = {
  rest: 8,
  light: 15,
  moderate: 30,
  vigorous: 50,
} as const;

export type ActivityLevel = keyof typeof BREATHING_RATES_LPM;

export const PROTECTION_FACTORS = {
  outdoor: 1,
  /** Car windows closed, recirculation + cabin filter. */
  carFiltered: 0.4,
  /** Public transport with windows closed; highly variable. */
  transit: 0.7,
  /** Indoors, windows closed, no filtration (infiltration ~0.6–0.9). */
  indoorUnfiltered: 0.75,
  /** Indoors with a correctly sized HEPA unit on high. */
  indoorHepa: 0.3,
} as const;

export function estimateInhaledDose(input: ExposureInput): ExposureResult {
  const concentration = Math.max(0, input.concentrationUgM3);
  const minutes = Math.max(0, input.durationMinutes);
  const rate = Math.max(0, input.breathingRateLpm);
  const protection = Math.max(0, Math.min(1, input.protectionFactor));
  // µg/m³ × L/min × min ÷ 1000 = µg inhaled
  const inhaledUg = (concentration * rate * minutes * protection) / 1000;
  return {
    inhaledUg: Math.round(inhaledUg * 100) / 100,
    formula:
      `C (µg/m³) × breathing rate (L/min) × minutes × protection ÷ 1000` +
      ` = ${concentration.toFixed(1)} × ${rate} × ${minutes} × ${protection.toFixed(2)} ÷ 1000`,
    assumptions: [
      'Ambient concentration is treated as representative for the whole period.',
      'Breathing rate is an average for the stated activity level.',
      'Protection factor is a planning assumption, not a measured filtration efficiency.',
      'Screening comparison only — not a medical or personal exposure measurement.',
    ],
  };
}

/**
 * Relative exposure index (dimensionless, 0–100) used for comparing journey
 * options. Normalised against a 60-minute vigorous outdoor reference so the
 * number stays stable across requests.
 */
export function exposureIndex(input: ExposureInput): number {
  const reference = estimateInhaledDose({
    concentrationUgM3: 100,
    durationMinutes: 60,
    breathingRateLpm: BREATHING_RATES_LPM.vigorous,
    protectionFactor: 1,
  }).inhaledUg;
  if (reference <= 0) return 0;
  const dose = estimateInhaledDose(input).inhaledUg;
  return Math.round(Math.min(100, (dose / reference) * 100) * 10) / 10;
}
