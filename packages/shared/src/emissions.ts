/**
 * Transport emission accounting.
 *
 * Default factors are *per passenger-kilometre* for shared modes and
 * *per vehicle-kilometre* for private vehicles, in grams of CO₂-equivalent.
 * They are configurable through EMISSION_FACTORS_JSON on the backend so a
 * deployment can substitute authoritative regional factors without code
 * changes. Values are indicative lifecycle averages, not a substitute for a
 * verified local inventory.
 */

import type { TravelMode } from './types.js';

export interface EmissionFactor {
  mode: TravelMode;
  label: string;
  gramsPerKm: number;
  /** true → factor already per passenger; false → divide by occupancy. */
  perPassenger: boolean;
  source: string;
  note?: string;
}

export const DEFAULT_EMISSION_FACTORS: Record<TravelMode, EmissionFactor> = {
  walk: {
    mode: 'walk',
    label: 'Walking',
    gramsPerKm: 0,
    perPassenger: true,
    source: 'Zero direct combustion emissions (lifecycle food/energy effects excluded).',
  },
  cycle: {
    mode: 'cycle',
    label: 'Cycling',
    gramsPerKm: 0,
    perPassenger: true,
    source: 'Zero direct combustion emissions (manufacturing excluded).',
  },
  bus: {
    mode: 'bus',
    label: 'City bus',
    gramsPerKm: 103,
    perPassenger: true,
    source: 'DEFRA/BEIS 2024 indicative bus passenger factor (~0.103 kg CO₂e/passenger-km).',
    note: 'Assumes average urban bus occupancy; a nearly empty bus is far higher per passenger.',
  },
  metro: {
    mode: 'metro',
    label: 'Metro / rail',
    gramsPerKm: 41,
    perPassenger: true,
    source: 'DEFRA/BEIS 2024 indicative light rail / metro passenger factor (~0.041 kg CO₂e/passenger-km).',
    note: 'Depends heavily on the local electricity mix.',
  },
  car_petrol: {
    mode: 'car_petrol',
    label: 'Petrol car',
    gramsPerKm: 170,
    perPassenger: false,
    source: 'DEFRA/BEIS 2024 average petrol car (~0.170 kg CO₂e/km, tank-to-wheel + upstream).',
  },
  car_diesel: {
    mode: 'car_diesel',
    label: 'Diesel car',
    gramsPerKm: 169,
    perPassenger: false,
    source: 'DEFRA/BEIS 2024 average diesel car (~0.169 kg CO₂e/km).',
  },
  car_ev: {
    mode: 'car_ev',
    label: 'Battery electric car',
    gramsPerKm: 48,
    perPassenger: false,
    source: 'Assumes ~0.15 kWh/km and ~320 g CO₂e/kWh grid intensity; adjust for your grid.',
    note: 'Lifecycle emissions vary widely with the electricity mix and battery manufacturing.',
  },
  carpool: {
    mode: 'carpool',
    label: 'Carpool (petrol car, shared)',
    gramsPerKm: 170,
    perPassenger: false,
    source: 'Petrol car factor divided by the number of occupants entered by the user.',
  },
  motorcycle: {
    mode: 'motorcycle',
    label: 'Motorcycle / scooter',
    gramsPerKm: 103,
    perPassenger: false,
    source: 'Indicative average motorcycle factor (~0.103 kg CO₂e/km); varies strongly by engine size.',
  },
};

export interface EmissionResult {
  mode: TravelMode;
  label: string;
  distanceKm: number;
  occupancy: number;
  grams: number;
  kg: number;
  effectiveGramsPerKm: number;
  formula: string;
  source: string;
  note?: string;
}

export function clampOccupancy(occupancy: number): number {
  if (!Number.isFinite(occupancy)) return 1;
  return Math.max(1, Math.min(8, Math.round(occupancy)));
}

export function calculateEmissions(
  mode: TravelMode,
  distanceKm: number,
  occupancy = 1,
  factors: Record<TravelMode, EmissionFactor> = DEFAULT_EMISSION_FACTORS,
): EmissionResult {
  const factor = factors[mode] ?? DEFAULT_EMISSION_FACTORS[mode];
  const safeDistance = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : 0;
  const people = clampOccupancy(occupancy);
  const divisor = factor.perPassenger ? 1 : people;
  const effective = factor.gramsPerKm / divisor;
  const grams = Math.round(safeDistance * effective * 1000) / 1000;
  const formula = factor.perPassenger
    ? `${safeDistance.toFixed(2)} km × ${factor.gramsPerKm} g CO₂e/passenger-km = ${Math.round(grams)} g`
    : `${safeDistance.toFixed(2)} km × ${factor.gramsPerKm} g CO₂e/km ÷ ${people} occupant(s) = ${Math.round(grams)} g`;

  return {
    mode,
    label: factor.label,
    distanceKm: safeDistance,
    occupancy: people,
    grams,
    kg: grams / 1000,
    effectiveGramsPerKm: Math.round(effective * 100) / 100,
    formula,
    source: factor.source,
    note: factor.note,
  };
}

/** Road-distance estimate when no routing service is reachable. */
export function haversineKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const R = 6371.0088;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const ROAD_DETOUR_FACTOR = 1.35;

export function estimatedRoadDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  return Math.round(haversineKm(a, b) * ROAD_DETOUR_FACTOR * 100) / 100;
}

/** Average speeds (km/h) used only for fallback duration estimates. */
export const FALLBACK_SPEEDS_KMH: Record<TravelMode, number> = {
  walk: 4.8,
  cycle: 15,
  bus: 18,
  metro: 32,
  car_petrol: 24,
  car_diesel: 24,
  car_ev: 24,
  carpool: 24,
  motorcycle: 26,
};
