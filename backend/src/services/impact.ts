import {
  DEFAULT_EMISSION_FACTORS,
  calculateEmissions,
  clampOccupancy,
  type EmissionFactor,
  type ImpactRecord,
  type ImpactSummary,
  type TravelMode,
} from '@aerolife/shared';
import type { ImpactRepository } from '../db/repos/impacts.js';
import { loadEmissionFactors } from './travel.js';

/** Grid carbon intensity used for electricity savings (kg CO₂e/kWh). */
export const GRID_CO2E_KG_PER_KWH = 0.71;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function weekStart(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  const day = parsed.getUTCDay();
  const diff = (day + 6) % 7; // Monday = 0
  parsed.setUTCDate(parsed.getUTCDate() - diff);
  return parsed.toISOString().slice(0, 10);
}

export interface JourneyInput {
  mode: TravelMode;
  baselineMode?: TravelMode;
  distanceKm: number;
  occupancy?: number;
  occurredOn?: string;
  label?: string;
}

export class ImpactService {
  private readonly factors: Record<TravelMode, EmissionFactor>;

  constructor(
    private readonly deps: { impacts: ImpactRepository; emissionFactorsJson?: string },
  ) {
    this.factors = loadEmissionFactors(deps.emissionFactorsJson);
  }

  async logJourney(userId: string, input: JourneyInput): Promise<ImpactRecord> {
    const baselineMode = input.baselineMode ?? 'car_petrol';
    const occupancy = clampOccupancy(input.occupancy ?? 1);
    const distance = Math.max(0, Math.min(2000, input.distanceKm));
    const chosen = calculateEmissions(input.mode, distance, occupancy, this.factors);
    const baseline = calculateEmissions(baselineMode, distance, occupancy, this.factors);
    const saved = Math.max(0, baseline.grams - chosen.grams);

    return this.deps.impacts.insert(userId, {
      kind: 'journey',
      label: input.label ?? `${chosen.label} instead of ${baseline.label.toLowerCase()}`,
      occurredOn: input.occurredOn ?? todayUtc(),
      co2eSavedGrams: saved,
      confidence: saved > 0 ? 'medium' : 'high',
      baseline: {
        mode: baselineMode,
        distanceKm: distance,
        occupancy,
        co2eGrams: baseline.grams,
      },
      recommended: {
        mode: input.mode,
        distanceKm: distance,
        occupancy,
        co2eGrams: chosen.grams,
      },
      formula: `${baseline.formula} − ${chosen.formula} = ${Math.round(saved)} g CO₂e avoided (estimate).`,
      source: 'user-logged',
    });
  }

  async logEnergy(
    userId: string,
    input: { label: string; kwhSaved: number; occurredOn?: string; note?: string },
  ): Promise<ImpactRecord> {
    const kwh = Math.max(0, Math.min(10000, input.kwhSaved));
    const grams = kwh * GRID_CO2E_KG_PER_KWH * 1000;
    return this.deps.impacts.insert(userId, {
      kind: 'energy',
      label: input.label,
      occurredOn: input.occurredOn ?? todayUtc(),
      co2eSavedGrams: grams,
      confidence: 'medium',
      baseline: { kwh, note: input.note ?? '' },
      recommended: { kwhSaved: kwh },
      formula: `${kwh} kWh × ${GRID_CO2E_KG_PER_KWH} kg CO₂e/kWh = ${(grams / 1000).toFixed(2)} kg CO₂e avoided (grid-average estimate).`,
      source: 'user-logged',
    });
  }

  async logCommunity(
    userId: string,
    input: { label: string; co2eKg: number; challengeId: string; occurredOn?: string },
  ): Promise<ImpactRecord> {
    return this.deps.impacts.insert(userId, {
      kind: 'community',
      label: input.label,
      occurredOn: input.occurredOn ?? todayUtc(),
      co2eSavedGrams: Math.max(0, input.co2eKg) * 1000,
      confidence: 'medium',
      baseline: { challengeId: input.challengeId },
      recommended: { co2eKg: input.co2eKg },
      formula: 'Contribution logged by the user to a community CO₂e challenge; no independent measurement.',
      source: 'user-logged',
    });
  }

  /**
   * Marks a recommendation as completed. No emission reduction is claimed:
   * completion alone is not evidence of a measured outcome.
   */
  async logRecommendation(
    userId: string,
    input: { label: string; occurredOn?: string; category?: string },
  ): Promise<ImpactRecord> {
    return this.deps.impacts.insert(userId, {
      kind: 'recommendation',
      label: input.label,
      occurredOn: input.occurredOn ?? todayUtc(),
      co2eSavedGrams: 0,
      confidence: 'high',
      baseline: { completed: false, category: input.category ?? 'general' },
      recommended: { completed: true },
      formula:
        'Completion count only — no emission or exposure saving is claimed without a measured baseline.',
      source: 'user-logged',
    });
  }

  async summary(
    userId: string,
    options: { days?: number; communityCount?: number } = {},
  ): Promise<ImpactSummary> {
    const days = Math.min(365, Math.max(1, options.days ?? 90));
    const to = todayUtc();
    const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const records = await this.deps.impacts.list(userId, from, to, 1000);

    const totalGrams = records.reduce((sum, record) => sum + record.co2eSavedGrams, 0);
    const journeys = records.filter((record) => record.kind === 'journey');
    const sustainableDistanceKm = journeys.reduce((sum, record) => {
      const value = Number(record.recommended.distanceKm ?? 0);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0);

    const byKind: Record<string, number> = {};
    for (const record of records) {
      byKind[record.kind] = (byKind[record.kind] ?? 0) + record.co2eSavedGrams / 1000;
    }
    for (const key of Object.keys(byKind)) {
      byKind[key] = Math.round((byKind[key] ?? 0) * 100) / 100;
    }

    const weekly = new Map<string, number>();
    for (const record of records) {
      const key = weekStart(record.occurredOn);
      weekly.set(key, (weekly.get(key) ?? 0) + record.co2eSavedGrams / 1000);
    }
    const byWeek = [...weekly.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([week, value]) => ({ week, co2eSavedKg: Math.round(value * 100) / 100 }));

    const totalKg = totalGrams / 1000;
    const recommendationsCompleted = records.filter((record) => record.kind === 'recommendation').length;
    const energyActions = records.filter((record) => record.kind === 'energy').length;
    const communityCount = options.communityCount ?? records.filter((r) => r.kind === 'community').length;

    const milestones = [
      { id: 'first-journey', label: 'Log your first sustainable journey', achieved: journeys.length >= 1, progress: Math.min(1, journeys.length / 1) },
      { id: 'ten-journeys', label: '10 sustainable journeys', achieved: journeys.length >= 10, progress: Math.min(1, journeys.length / 10) },
      { id: 'fifty-kg', label: '50 kg CO₂e avoided', achieved: totalKg >= 50, progress: Math.min(1, totalKg / 50) },
      { id: 'hundred-kg', label: '100 kg CO₂e avoided', achieved: totalKg >= 100, progress: Math.min(1, totalKg / 100) },
      { id: 'recommendations', label: 'Complete 10 AI recommendations', achieved: recommendationsCompleted >= 10, progress: Math.min(1, recommendationsCompleted / 10) },
      { id: 'community', label: 'Join a community challenge', achieved: communityCount > 0, progress: communityCount > 0 ? 1 : 0 },
    ];

    return {
      range: { from, to },
      totalCo2eSavedKg: Math.round(totalKg * 100) / 100,
      totalJourneys: journeys.length,
      sustainableDistanceKm: Math.round(sustainableDistanceKm * 10) / 10,
      recommendationsCompleted,
      energyActions,
      byKind,
      byWeek,
      milestones,
      confidenceNote:
        'All figures are estimates from documented emission factors and user-logged distances or energy values. They are not measured emissions reductions and do not imply a guaranteed change in personal exposure.',
      records,
    };
  }

  async exportCsv(userId: string, days = 90): Promise<string> {
    const summary = await this.summary(userId, { days });
    const escape = (value: unknown): string => {
      const text = String(value ?? '');
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const header = [
      'id',
      'kind',
      'label',
      'occurred_on',
      'co2e_saved_kg',
      'confidence',
      'source',
      'formula',
    ];
    const rows = summary.records.map((record) =>
      [
        record.id,
        record.kind,
        record.label,
        record.occurredOn,
        (record.co2eSavedGrams / 1000).toFixed(3),
        record.confidence,
        record.source,
        record.formula,
      ]
        .map(escape)
        .join(','),
    );
    return [header.join(','), ...rows].join('\n');
  }
}

export const DEFAULT_IMPACT_FACTORS = DEFAULT_EMISSION_FACTORS;
