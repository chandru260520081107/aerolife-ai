import { z } from 'zod';
import {
  DEFAULT_EMISSION_FACTORS,
  BREATHING_RATES_LPM,
  PROTECTION_FACTORS,
  calculateEmissions,
  clampOccupancy,
  estimatedRoadDistanceKm,
  exposureIndex,
  FALLBACK_SPEEDS_KMH,
  haversineKm,
  type EmissionFactor,
  type JourneyOption,
  type Place,
  type TravelComparison,
  type TravelMode,
} from '@aerolife/shared';
import type { EnvironmentService } from './environment.js';
import { routeBetween } from '../integrations/openMeteo.js';
import type { RouteResult } from '../integrations/types.js';
import { logger } from '../lib/logger.js';

const overrideSchema = z.record(
  z.string(),
  z.object({
    gramsPerKm: z.number().min(0).max(2000),
    perPassenger: z.boolean().optional(),
    source: z.string().max(400).optional(),
    note: z.string().max(400).optional(),
  }),
);

export function loadEmissionFactors(json?: string): Record<TravelMode, EmissionFactor> {
  if (!json) return DEFAULT_EMISSION_FACTORS;
  try {
    const parsed = overrideSchema.parse(JSON.parse(json));
    const merged = { ...DEFAULT_EMISSION_FACTORS };
    for (const [mode, value] of Object.entries(parsed)) {
      if (!(mode in merged)) continue;
      const key = mode as TravelMode;
      merged[key] = {
        ...merged[key],
        gramsPerKm: value.gramsPerKm,
        perPassenger: value.perPassenger ?? merged[key].perPassenger,
        source: value.source ?? merged[key].source,
        note: value.note ?? merged[key].note,
      };
    }
    return merged;
  } catch (error) {
    logger.warn('travel.invalid_emission_overrides', {
      error: error instanceof Error ? error.message : String(error),
    });
    return DEFAULT_EMISSION_FACTORS;
  }
}

interface ModeProfile {
  label: string;
  breathing: number;
  protection: number;
  category: 'active' | 'transit' | 'private';
}

const MODE_PROFILES: Record<TravelMode, ModeProfile> = {
  walk: { label: 'Walking', breathing: BREATHING_RATES_LPM.moderate, protection: PROTECTION_FACTORS.outdoor, category: 'active' },
  cycle: { label: 'Cycling', breathing: BREATHING_RATES_LPM.vigorous, protection: PROTECTION_FACTORS.outdoor, category: 'active' },
  bus: { label: 'City bus', breathing: BREATHING_RATES_LPM.light, protection: PROTECTION_FACTORS.transit, category: 'transit' },
  metro: { label: 'Metro / rail', breathing: BREATHING_RATES_LPM.light, protection: PROTECTION_FACTORS.transit, category: 'transit' },
  car_petrol: { label: 'Petrol car', breathing: BREATHING_RATES_LPM.rest, protection: PROTECTION_FACTORS.carFiltered, category: 'private' },
  car_diesel: { label: 'Diesel car', breathing: BREATHING_RATES_LPM.rest, protection: PROTECTION_FACTORS.carFiltered, category: 'private' },
  car_ev: { label: 'Electric car', breathing: BREATHING_RATES_LPM.rest, protection: PROTECTION_FACTORS.carFiltered, category: 'private' },
  carpool: { label: 'Carpool', breathing: BREATHING_RATES_LPM.rest, protection: PROTECTION_FACTORS.carFiltered, category: 'private' },
  motorcycle: { label: 'Motorcycle / scooter', breathing: BREATHING_RATES_LPM.light, protection: 0.9, category: 'private' },
};

const ALL_MODES: TravelMode[] = [
  'walk',
  'cycle',
  'bus',
  'metro',
  'car_petrol',
  'car_diesel',
  'car_ev',
  'carpool',
  'motorcycle',
];

export interface TravelRequest {
  origin: Place;
  destination: Place;
  departAt?: string;
  occupancy?: number;
}

export interface TravelPreferences {
  modes: TravelMode[];
  carOccupancy: number;
  hasVehicle: boolean;
  licence: boolean;
}

export class TravelService {
  private readonly factors: Record<TravelMode, EmissionFactor>;

  constructor(
    private readonly deps: {
      environment: EnvironmentService;
      routingBaseUrl: string;
      timeoutMs: number;
      emissionFactorsJson?: string;
    },
  ) {
    this.factors = loadEmissionFactors(deps.emissionFactorsJson);
  }

  async compare(request: TravelRequest, preferences: TravelPreferences): Promise<TravelComparison> {
    const departAt = request.departAt ?? new Date().toISOString();
    const occupancy = clampOccupancy(request.occupancy ?? preferences.carOccupancy ?? 1);

    const [car, bike, foot] = await Promise.all([
      routeBetween(request.origin, request.destination, 'car', {
        baseUrl: this.deps.routingBaseUrl,
        timeoutMs: this.deps.timeoutMs,
      }),
      routeBetween(request.origin, request.destination, 'bike', {
        baseUrl: this.deps.routingBaseUrl,
        timeoutMs: this.deps.timeoutMs,
      }),
      routeBetween(request.origin, request.destination, 'foot', {
        baseUrl: this.deps.routingBaseUrl,
        timeoutMs: this.deps.timeoutMs,
      }),
    ]);

    const directKm = haversineKm(request.origin, request.destination);
    const fallbackRoadKm = estimatedRoadDistanceKm(request.origin, request.destination);
    const carDistance = car?.distanceKm ?? fallbackRoadKm;
    const carDuration = car?.durationMinutes ?? (fallbackRoadKm / FALLBACK_SPEEDS_KMH.car_petrol) * 60;
    const routingProvider = car
      ? 'OpenStreetMap routing (OSRM)'
      : 'Haversine distance × 1.35 road factor (routing service unavailable)';

    if (!car) {
      logger.warn('travel.routing_fallback', { directKm });
    }

    const distanceFor = (mode: TravelMode): number => {
      if (mode === 'walk') return foot?.distanceKm ?? Math.max(directKm * 1.2, 0.1);
      if (mode === 'cycle') return bike?.distanceKm ?? Math.max(directKm * 1.2, 0.1);
      if (mode === 'bus') return carDistance * 1.05;
      if (mode === 'metro') return carDistance * 0.95;
      return carDistance;
    };

    const durationFor = (mode: TravelMode): number => {
      if (mode === 'walk') return foot?.durationMinutes ?? (distanceFor('walk') / FALLBACK_SPEEDS_KMH.walk) * 60;
      if (mode === 'cycle') return bike?.durationMinutes ?? (distanceFor('cycle') / FALLBACK_SPEEDS_KMH.cycle) * 60;
      if (mode === 'bus') return carDuration * 1.45 + 8;
      if (mode === 'metro') return carDuration * 1.2 + 6;
      if (mode === 'motorcycle') return carDuration * 0.9;
      return carDuration;
    };

    // Current PM2.5 at the origin is used for the exposure screening.
    let pm25: number | null = null;
    let aqi: number | null = null;
    let dataNote = 'No current PM2.5 reading was available; exposure comparison is omitted.';
    try {
      const { bundle } = await this.deps.environment.get({
        latitude: request.origin.latitude,
        longitude: request.origin.longitude,
        name: request.origin.name,
        country: request.origin.country ?? null,
        standard: undefined,
      });
      pm25 = bundle.current.pollutants.find((p) => p.key === 'pm2_5')?.value ?? null;
      aqi = bundle.current.aqi.index;
      dataNote = `${bundle.current.aqi.standardLabel}; ${bundle.sources[0]?.provider ?? 'environment provider'}.`;
    } catch {
      // Comparison remains available without exposure data.
    }

    const modeOccupancy = (mode: TravelMode): number => {
      if (mode === 'carpool') return Math.max(2, occupancy);
      return 1;
    };

    const rawOptions = ALL_MODES.map((mode) => {
      const profile = MODE_PROFILES[mode];
      const distanceKm = Math.round(distanceFor(mode) * 100) / 100;
      const durationMinutes = Math.round(durationFor(mode) * 10) / 10;
      const emission = calculateEmissions(mode, distanceKm, modeOccupancy(mode), this.factors);
      const exposure =
        pm25 == null
          ? 0
          : exposureIndex({
              concentrationUgM3: pm25,
              durationMinutes,
              breathingRateLpm: profile.breathing,
              protectionFactor: profile.protection,
            });
      return {
        mode,
        profile,
        distanceKm,
        durationMinutes,
        emission,
        exposure,
        assumptions: [
          `Distance: ${car ? 'OSRM route geometry' : 'straight-line × 1.35 road factor'}.`,
          mode === 'carpool' ? `Occupancy assumed ${modeOccupancy(mode)} people.` : 'Occupancy: 1 traveller.',
          mode === 'car_ev'
            ? 'EV emissions assume ~0.15 kWh/km and ~320 g CO₂e/kWh grid intensity.'
            : 'Emission factors are indicative averages; override with regional factors for official reporting.',
          'Exposure is a screening estimate using ambient PM2.5, breathing rate and an assumed protection factor.',
        ],
      };
    });

    const baseline = rawOptions.find((option) => option.mode === 'car_petrol')!;
    const maxExposure = Math.max(...rawOptions.map((o) => o.exposure), 1);

    const options: JourneyOption[] = rawOptions.map((option) => {
      const saved = baseline.emission.grams - option.emission.grams;
      const savingsPct =
        baseline.emission.grams > 0 ? Math.round((saved / baseline.emission.grams) * 1000) / 10 : 0;
      return {
        mode: option.mode,
        label: option.profile.label,
        distanceKm: option.distanceKm,
        durationMinutes: option.durationMinutes,
        co2eGrams: Math.round(option.emission.grams * 10) / 10,
        co2ePerKm: option.emission.effectiveGramsPerKm,
        co2eSavedGrams: Math.round(saved * 10) / 10,
        savingsPct,
        exposure: {
          index: option.exposure,
          relative: Math.round((option.exposure / maxExposure) * 100),
          note:
            pm25 == null
              ? 'No current PM2.5 data.'
              : `Screening estimate for a ${Math.round(option.durationMinutes)}-minute trip at ambient PM2.5 ${pm25} µg/m³.`,
        },
        confidence: car ? 'medium' : 'low',
        assumptions: option.assumptions,
      };
    });

    const maxEmission = Math.max(...options.map((o) => o.co2eGrams), 1);
    const maxDuration = Math.max(...options.map((o) => o.durationMinutes), 1);
    const preferred = new Set(preferences.modes);

    const scored = options
      .filter((option) => {
        if (!preferences.hasVehicle && ['car_petrol', 'car_diesel', 'car_ev'].includes(option.mode)) {
          return true; // still comparable, but scored lower below
        }
        return true;
      })
      .map((option) => {
        const preferenceScore = preferred.has(option.mode) ? 1 : 0.35;
        let score =
          0.45 * (1 - option.co2eGrams / maxEmission) +
          0.25 * (1 - option.exposure.index / maxExposure) +
          0.2 * (1 - option.durationMinutes / maxDuration) +
          0.1 * preferenceScore;
        if (aqi != null && aqi > 200 && MODE_PROFILES[option.mode].category === 'active') score *= 0.5;
        if (aqi != null && aqi > 300 && MODE_PROFILES[option.mode].category === 'active') score *= 0.7;
        if (!preferences.hasVehicle && MODE_PROFILES[option.mode].category === 'private') score *= 0.6;
        if (option.distanceKm < 2 && MODE_PROFILES[option.mode].category === 'private') score *= 0.85;
        return { option, score };
      })
      .sort((a, b) => b.score - a.score);

    const recommended = scored[0]?.option ?? options[0]!;

    const recommendationWhy = `Best balance of estimated emissions (${Math.round(
      recommended.co2eGrams,
    )} g CO₂e), relative exposure (${recommended.exposure.relative}/100) and travel time (${Math.round(
      recommended.durationMinutes,
    )} min). ${
      aqi != null && aqi > 200
        ? 'Because current AQI is high, active travel was penalised in the ranking.'
        : ''
    } Lowest emissions alone do not make a route safest for breathing or for road safety.`;

    return {
      origin: request.origin,
      destination: request.destination,
      departAt,
      options,
      recommendedMode: recommended.mode,
      recommendationWhy,
      methodology: {
        formula:
          'CO₂e (g) = distance (km) × emission factor (g CO₂e/km) ÷ occupancy for private vehicles. ' +
          'Savings = petrol-car baseline − alternative. Exposure index = concentration × breathing rate × duration × protection factor ÷ 1000, normalised.',
        factors: ALL_MODES.map((mode) => ({
          mode,
          gramsPerKm: this.factors[mode].gramsPerKm,
          source: this.factors[mode].source,
        })),
        routingProvider,
        notes: [
          'Emission factors are indicative lifecycle averages and are configurable via EMISSION_FACTORS_JSON.',
          'The recommended option is a decision aid, not a safety guarantee. Consider traffic, lighting and personal mobility.',
          dataNote,
          'Savings are estimates, not measured reductions; they do not imply a guaranteed drop in personal PM2.5 exposure.',
        ],
      },
      safetyNote:
        'Do not treat the lowest-emission option as automatically the safest. Walking and cycling can increase breathing rate near traffic; choose routes away from arterial roads, use lighting and follow local traffic rules.',
    };
  }
}
