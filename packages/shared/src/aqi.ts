/**
 * Air Quality Index calculation.
 *
 * AQI values are always *computed from pollutant concentrations* by this module
 * rather than copied from a provider, so the displayed standard, units,
 * dominant pollutant and category are auditable.
 *
 * Two standards are supported:
 *  - `cpcb`   — India Central Pollution Control Board national AQI
 *  - `us-epa` — United States EPA AQI (2024 PM2.5 breakpoints)
 *
 * Caveat: CPCB sub-indices are defined over 24-hour averages (8-hour for CO/O3).
 * We apply the same breakpoints to the current modelled hourly concentration and
 * label the result as an *instantaneous sub-index estimate* in the UI.
 */

import type {
  AqiCategoryInfo,
  AqiResult,
  AqiStandard,
  PollutantKey,
  SubIndex,
} from './types.js';

export interface PollutantInput {
  pm2_5?: number | null;
  pm10?: number | null;
  nitrogen_dioxide?: number | null;
  sulphur_dioxide?: number | null;
  carbon_monoxide?: number | null;
  ozone?: number | null;
}

interface Breakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

const CPCB_BREAKPOINTS: Record<PollutantKey, Breakpoint[]> = {
  pm2_5: [
    { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50 },
    { cLow: 30, cHigh: 60, iLow: 50, iHigh: 100 },
    { cLow: 60, cHigh: 90, iLow: 100, iHigh: 200 },
    { cLow: 90, cHigh: 120, iLow: 200, iHigh: 300 },
    { cLow: 120, cHigh: 250, iLow: 300, iHigh: 400 },
    { cLow: 250, cHigh: 500, iLow: 400, iHigh: 500 },
  ],
  pm10: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
    { cLow: 50, cHigh: 100, iLow: 50, iHigh: 100 },
    { cLow: 100, cHigh: 250, iLow: 100, iHigh: 200 },
    { cLow: 250, cHigh: 350, iLow: 200, iHigh: 300 },
    { cLow: 350, cHigh: 430, iLow: 300, iHigh: 400 },
    { cLow: 430, cHigh: 600, iLow: 400, iHigh: 500 },
  ],
  nitrogen_dioxide: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
    { cLow: 40, cHigh: 80, iLow: 50, iHigh: 100 },
    { cLow: 80, cHigh: 180, iLow: 100, iHigh: 200 },
    { cLow: 180, cHigh: 280, iLow: 200, iHigh: 300 },
    { cLow: 280, cHigh: 400, iLow: 300, iHigh: 400 },
    { cLow: 400, cHigh: 1000, iLow: 400, iHigh: 500 },
  ],
  sulphur_dioxide: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
    { cLow: 40, cHigh: 80, iLow: 50, iHigh: 100 },
    { cLow: 80, cHigh: 380, iLow: 100, iHigh: 200 },
    { cLow: 380, cHigh: 800, iLow: 200, iHigh: 300 },
    { cLow: 800, cHigh: 1600, iLow: 300, iHigh: 400 },
    { cLow: 1600, cHigh: 3000, iLow: 400, iHigh: 500 },
  ],
  carbon_monoxide: [
    { cLow: 0, cHigh: 1, iLow: 0, iHigh: 50 },
    { cLow: 1, cHigh: 2, iLow: 50, iHigh: 100 },
    { cLow: 2, cHigh: 10, iLow: 100, iHigh: 200 },
    { cLow: 10, cHigh: 17, iLow: 200, iHigh: 300 },
    { cLow: 17, cHigh: 34, iLow: 300, iHigh: 400 },
    { cLow: 34, cHigh: 60, iLow: 400, iHigh: 500 },
  ],
  ozone: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
    { cLow: 50, cHigh: 100, iLow: 50, iHigh: 100 },
    { cLow: 100, cHigh: 168, iLow: 100, iHigh: 200 },
    { cLow: 168, cHigh: 208, iLow: 200, iHigh: 300 },
    { cLow: 208, cHigh: 748, iLow: 300, iHigh: 400 },
    { cLow: 748, cHigh: 1200, iLow: 400, iHigh: 500 },
  ],
};

/**
 * US EPA breakpoints. Gases are expressed in ppb / ppm and converted from the
 * µg/m³ values returned by the air quality provider using molar conversions at
 * 25 °C (documented in docs/DATA_SOURCES.md).
 */
const US_EPA_BREAKPOINTS: Record<PollutantKey, Breakpoint[]> = {
  pm2_5: [
    { cLow: 0, cHigh: 9.0, iLow: 0, iHigh: 50 },
    { cLow: 9.1, cHigh: 35.4, iLow: 51, iHigh: 100 },
    { cLow: 35.5, cHigh: 55.4, iLow: 101, iHigh: 150 },
    { cLow: 55.5, cHigh: 125.4, iLow: 151, iHigh: 200 },
    { cLow: 125.5, cHigh: 225.4, iLow: 201, iHigh: 300 },
    { cLow: 225.5, cHigh: 500, iLow: 301, iHigh: 500 },
  ],
  pm10: [
    { cLow: 0, cHigh: 54, iLow: 0, iHigh: 50 },
    { cLow: 55, cHigh: 154, iLow: 51, iHigh: 100 },
    { cLow: 155, cHigh: 254, iLow: 101, iHigh: 150 },
    { cLow: 255, cHigh: 354, iLow: 151, iHigh: 200 },
    { cLow: 355, cHigh: 424, iLow: 201, iHigh: 300 },
    { cLow: 425, cHigh: 604, iLow: 301, iHigh: 500 },
  ],
  // ppb
  ozone: [
    { cLow: 0, cHigh: 54, iLow: 0, iHigh: 50 },
    { cLow: 55, cHigh: 70, iLow: 51, iHigh: 100 },
    { cLow: 71, cHigh: 85, iLow: 101, iHigh: 150 },
    { cLow: 86, cHigh: 105, iLow: 151, iHigh: 200 },
    { cLow: 106, cHigh: 200, iLow: 201, iHigh: 300 },
    { cLow: 201, cHigh: 604, iLow: 301, iHigh: 500 },
  ],
  nitrogen_dioxide: [
    { cLow: 0, cHigh: 53, iLow: 0, iHigh: 50 },
    { cLow: 54, cHigh: 100, iLow: 51, iHigh: 100 },
    { cLow: 101, cHigh: 360, iLow: 101, iHigh: 150 },
    { cLow: 361, cHigh: 649, iLow: 151, iHigh: 200 },
    { cLow: 650, cHigh: 1249, iLow: 201, iHigh: 300 },
    { cLow: 1250, cHigh: 2049, iLow: 301, iHigh: 500 },
  ],
  sulphur_dioxide: [
    { cLow: 0, cHigh: 35, iLow: 0, iHigh: 50 },
    { cLow: 36, cHigh: 75, iLow: 51, iHigh: 100 },
    { cLow: 76, cHigh: 185, iLow: 101, iHigh: 150 },
    { cLow: 186, cHigh: 304, iLow: 151, iHigh: 200 },
    { cLow: 305, cHigh: 604, iLow: 201, iHigh: 300 },
    { cLow: 605, cHigh: 1004, iLow: 301, iHigh: 500 },
  ],
  // ppm
  carbon_monoxide: [
    { cLow: 0, cHigh: 4.4, iLow: 0, iHigh: 50 },
    { cLow: 4.5, cHigh: 9.4, iLow: 51, iHigh: 100 },
    { cLow: 9.5, cHigh: 12.4, iLow: 101, iHigh: 150 },
    { cLow: 12.5, cHigh: 15.4, iLow: 151, iHigh: 200 },
    { cLow: 15.5, cHigh: 30.4, iLow: 201, iHigh: 300 },
    { cLow: 30.5, cHigh: 50.4, iLow: 301, iHigh: 500 },
  ],
};

const GAS_CONVERSION: Partial<Record<PollutantKey, number>> = {
  // µg/m³ → ppb
  ozone: 2.0,
  nitrogen_dioxide: 1.88,
  sulphur_dioxide: 2.62,
  // µg/m³ → ppm
  carbon_monoxide: 1145,
};

export const CPCB_CATEGORIES: AqiCategoryInfo[] = [
  {
    min: 0,
    max: 50,
    label: 'Good',
    advice: 'Air quality is satisfactory. Normal outdoor activity is reasonable.',
    color: '#1f7a4d',
    onColor: '#ffffff',
  },
  {
    min: 51,
    max: 100,
    label: 'Satisfactory',
    advice: 'Acceptable for most people. Sensitive individuals may prefer shorter outdoor exertion.',
    color: '#8aa62f',
    onColor: '#12200a',
  },
  {
    min: 101,
    max: 200,
    label: 'Moderate',
    advice: 'Reduce prolonged or heavy outdoor exertion, especially for children and sensitive adults.',
    color: '#d99a1a',
    onColor: '#2b1a00',
  },
  {
    min: 201,
    max: 300,
    label: 'Poor',
    advice: 'Avoid prolonged outdoor exertion. Keep windows closed during peak pollution hours.',
    color: '#d1602a',
    onColor: '#ffffff',
  },
  {
    min: 301,
    max: 400,
    label: 'Very poor',
    advice: 'Stay indoors where possible, use filtered air if available, and avoid outdoor exercise.',
    color: '#b3261e',
    onColor: '#ffffff',
  },
  {
    min: 401,
    max: 500,
    label: 'Severe',
    advice: 'Serious pollution episode. Minimise outdoor exposure and follow local health authority guidance.',
    color: '#6d1b4b',
    onColor: '#ffffff',
  },
];

export const US_EPA_CATEGORIES: AqiCategoryInfo[] = [
  {
    min: 0,
    max: 50,
    label: 'Good',
    advice: 'Air quality is satisfactory. Normal outdoor activity is reasonable.',
    color: '#1f7a4d',
    onColor: '#ffffff',
  },
  {
    min: 51,
    max: 100,
    label: 'Moderate',
    advice: 'Acceptable for most people. Unusually sensitive individuals may reduce prolonged exertion.',
    color: '#d99a1a',
    onColor: '#2b1a00',
  },
  {
    min: 101,
    max: 150,
    label: 'Unhealthy for sensitive groups',
    advice: 'Sensitive groups should reduce prolonged or heavy outdoor exertion.',
    color: '#d1602a',
    onColor: '#ffffff',
  },
  {
    min: 151,
    max: 200,
    label: 'Unhealthy',
    advice: 'Everyone should reduce prolonged or heavy outdoor exertion.',
    color: '#b3261e',
    onColor: '#ffffff',
  },
  {
    min: 201,
    max: 300,
    label: 'Very unhealthy',
    advice: 'Avoid outdoor exertion. Keep indoor air as clean as practical.',
    color: '#6d1b4b',
    onColor: '#ffffff',
  },
  {
    min: 301,
    max: 500,
    label: 'Hazardous',
    advice: 'Emergency conditions. Minimise outdoor exposure and follow local health authority guidance.',
    color: '#4a1020',
    onColor: '#ffffff',
  },
];

const STANDARD_LABELS: Record<AqiStandard, string> = {
  cpcb: 'CPCB National AQI (India)',
  'us-epa': 'US EPA AQI',
};

export const STANDARD_BASIS: Record<AqiStandard, string> = {
  cpcb:
    'CPCB breakpoints applied to current modelled hourly concentrations — an instantaneous sub-index estimate, not a 24-hour regulatory average.',
  'us-epa':
    'US EPA breakpoints (2024 PM2.5 revision) applied to current modelled concentrations; gases converted from µg/m³ to ppb/ppm at 25 °C.',
};

export function categoriesFor(standard: AqiStandard): AqiCategoryInfo[] {
  return standard === 'cpcb' ? CPCB_CATEGORIES : US_EPA_CATEGORIES;
}

export function categoryForIndex(standard: AqiStandard, index: number): AqiCategoryInfo {
  const categories = categoriesFor(standard);
  const clamped = Math.max(0, Math.min(500, index));
  return (
    categories.find((c) => clamped >= c.min && clamped <= c.max) ??
    categories[categories.length - 1]!
  );
}

function toStandardUnits(key: PollutantKey, value: number, standard: AqiStandard): number {
  if (standard === 'cpcb' && key === 'carbon_monoxide') return value / 1000; // µg/m³ → mg/m³
  if (standard === 'us-epa') {
    const divisor = GAS_CONVERSION[key];
    if (divisor) return value / divisor;
  }
  return value;
}

export function subIndexFor(
  standard: AqiStandard,
  key: PollutantKey,
  concentration: number | null | undefined,
): number | null {
  if (concentration == null || !Number.isFinite(concentration) || concentration < 0) return null;
  const table = standard === 'cpcb' ? CPCB_BREAKPOINTS : US_EPA_BREAKPOINTS;
  const value = toStandardUnits(key, concentration, standard);
  const points = table[key];
  const last = points[points.length - 1]!;
  if (value > last.cHigh) return 500;
  for (const point of points) {
    if (value >= point.cLow && value <= point.cHigh) {
      const span = point.cHigh - point.cLow || 1;
      const index = point.iLow + ((point.iHigh - point.iLow) / span) * (value - point.cLow);
      return Math.round(Math.max(0, Math.min(500, index)));
    }
  }
  // Below the first breakpoint's lower bound (only possible for 0).
  return 0;
}

export interface ComputeAqiOptions {
  standard?: AqiStandard;
  observedAt?: string | null;
}

export function computeAqi(
  pollutants: PollutantInput,
  options: ComputeAqiOptions = {},
): AqiResult {
  const standard = options.standard ?? 'cpcb';
  const keys: PollutantKey[] = [
    'pm2_5',
    'pm10',
    'nitrogen_dioxide',
    'sulphur_dioxide',
    'carbon_monoxide',
    'ozone',
  ];

  const subIndices: SubIndex[] = [];
  for (const key of keys) {
    const value = pollutants[key];
    if (value == null || !Number.isFinite(value)) continue;
    const index = subIndexFor(standard, key, value);
    if (index == null) continue;
    subIndices.push({
      pollutant: key,
      value,
      unit: key === 'carbon_monoxide' ? 'µg/m³' : 'µg/m³',
      index,
      category: categoryForIndex(standard, index).label,
    });
  }

  if (subIndices.length === 0) {
    return {
      standard,
      standardLabel: STANDARD_LABELS[standard],
      index: 0,
      category: 'Unavailable',
      categoryColor: '#6b7280',
      onColor: '#ffffff',
      advice: 'No pollutant concentrations were available for this location.',
      dominantPollutant: null,
      subIndices: [],
      basis: STANDARD_BASIS[standard],
    };
  }

  // CPCB methodology: the overall AQI is the maximum sub-index; the pollutant
  // with the highest sub-index is the "dominant pollutant".
  const worst = subIndices.reduce((a, b) => (b.index > a.index ? b : a));
  const category = categoryForIndex(standard, worst.index);

  return {
    standard,
    standardLabel: STANDARD_LABELS[standard],
    index: worst.index,
    category: category.label,
    categoryColor: category.color,
    onColor: category.onColor,
    advice: category.advice,
    dominantPollutant: worst.pollutant,
    subIndices,
    basis: STANDARD_BASIS[standard],
  };
}

/** Convenience helper used by forecast scoring. */
export function aqiFromPm25(pm25: number, standard: AqiStandard = 'cpcb'): number {
  return subIndexFor(standard, 'pm2_5', pm25) ?? 0;
}

/** Risk band 0–3 used by the planner/alert engines. */
export function aqiRiskBand(index: number): 0 | 1 | 2 | 3 {
  if (index <= 50) return 0;
  if (index <= 100) return 1;
  if (index <= 200) return 2;
  return 3;
}

export const WMO_WEATHER_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snowfall',
  73: 'Moderate snowfall',
  75: 'Heavy snowfall',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

export function weatherLabel(code: number | null | undefined): string {
  if (code == null) return 'Unavailable';
  return WMO_WEATHER_LABELS[code] ?? `Weather code ${code}`;
}

export function windDirectionLabel(deg: number | null | undefined): string | null {
  if (deg == null || !Number.isFinite(deg)) return null;
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return directions[Math.round(((deg % 360) / 22.5)) % 16] ?? null;
}
