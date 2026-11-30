import type { DataSourceInfo, PollutantInput, WeatherSnapshot } from '@aerolife/shared';
import { weatherLabel, windDirectionLabel } from '@aerolife/shared';
import type { AirData, AirProvider, HourlyAirPoint, RouteResult, WeatherData, WeatherProvider } from './types.js';
import { at, fetchJson, localToIso } from './http.js';

const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';

interface OpenMeteoAirResponse {
  latitude: number;
  longitude: number;
  timezone: string;
  utc_offset_seconds: number;
  current?: Record<string, number | string | null>;
  hourly?: {
    time: string[];
    pm2_5?: Array<number | null>;
    pm10?: Array<number | null>;
    boundary_layer_height?: Array<number | null>;
  };
}

interface OpenMeteoWeatherResponse {
  timezone: string;
  utc_offset_seconds: number;
  current?: Record<string, number | string | null>;
  hourly?: {
    time: string[];
    temperature_2m?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    precipitation?: Array<number | null>;
  };
}

const AIR_SOURCE = (fetchedAt: string): DataSourceInfo => ({
  provider: 'Open-Meteo Air Quality (CAMS)',
  providerUrl: 'https://open-meteo.com/en/docs/air-quality-api',
  licence: 'CC BY 4.0 (Open-Meteo) — CAMS model data',
  model: 'modelled-estimate',
  fetchedAt,
  ageSeconds: 0,
  mode: 'live',
  note: 'Hourly CAMS model output interpolated to this coordinate; not a regulatory monitoring-station measurement.',
});

const WEATHER_SOURCE = (fetchedAt: string): DataSourceInfo => ({
  provider: 'Open-Meteo Weather',
  providerUrl: 'https://open-meteo.com/en/docs',
  licence: 'CC BY 4.0 (Open-Meteo)',
  model: 'mixed',
  fetchedAt,
  ageSeconds: 0,
  mode: 'live',
  note: 'Current conditions and hourly forecast from a high-resolution numerical weather model.',
});

export class OpenMeteoAirProvider implements AirProvider {
  readonly id = 'open-meteo';
  readonly label = 'Open-Meteo Air Quality';
  private readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    this.timeoutMs = timeoutMs;
  }

  async fetch(latitude: number, longitude: number): Promise<AirData> {
    const url =
      `${AIR_URL}?latitude=${latitude}&longitude=${longitude}` +
      '&current=pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone,boundary_layer_height' +
      '&hourly=pm2_5,pm10,boundary_layer_height' +
      '&past_days=2&forecast_days=3&timezone=auto';

    const data = await fetchJson<OpenMeteoAirResponse>(url, {
      provider: 'open-meteo-air',
      timeoutMs: this.timeoutMs,
      retries: 1,
    });

    const offset = data.utc_offset_seconds ?? 0;
    const current = data.current ?? {};
    const pollutants: PollutantInput = {
      pm2_5: typeof current.pm2_5 === 'number' ? current.pm2_5 : null,
      pm10: typeof current.pm10 === 'number' ? current.pm10 : null,
      nitrogen_dioxide: typeof current.nitrogen_dioxide === 'number' ? current.nitrogen_dioxide : null,
      sulphur_dioxide: typeof current.sulphur_dioxide === 'number' ? current.sulphur_dioxide : null,
      carbon_monoxide: typeof current.carbon_monoxide === 'number' ? current.carbon_monoxide : null,
      ozone: typeof current.ozone === 'number' ? current.ozone : null,
    };

    const times = data.hourly?.time ?? [];
    const hourly: HourlyAirPoint[] = times.map((time, index) => ({
      time: localToIso(time, offset),
      pm2_5: at(data.hourly?.pm2_5, index),
      pm10: at(data.hourly?.pm10, index),
      boundaryLayerHeightM: at(data.hourly?.boundary_layer_height, index),
    }));

    const fetchedAt = new Date().toISOString();
    return {
      pollutants,
      observedAt: typeof current.time === 'string' ? localToIso(current.time, offset) : null,
      timezone: data.timezone ?? 'UTC',
      boundaryLayerHeightM:
        typeof current.boundary_layer_height === 'number' ? current.boundary_layer_height : null,
      hourly,
      sources: [AIR_SOURCE(fetchedAt)],
      unavailable: [],
    };
  }
}

export class OpenMeteoWeatherProvider implements WeatherProvider {
  readonly id = 'open-meteo';
  private readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    this.timeoutMs = timeoutMs;
  }

  async fetch(latitude: number, longitude: number): Promise<WeatherData> {
    const url =
      `${WEATHER_URL}?latitude=${latitude}&longitude=${longitude}` +
      '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,precipitation' +
      '&hourly=temperature_2m,wind_speed_10m,precipitation' +
      '&forecast_days=3&timezone=auto';

    const data = await fetchJson<OpenMeteoWeatherResponse>(url, {
      provider: 'open-meteo-weather',
      timeoutMs: this.timeoutMs,
      retries: 1,
    });

    const offset = data.utc_offset_seconds ?? 0;
    const current = data.current ?? {};
    const numberOrNull = (key: string): number | null =>
      typeof current[key] === 'number' ? (current[key] as number) : null;

    const weatherCode = numberOrNull('weather_code');
    const currentSnapshot: WeatherSnapshot = {
      temperatureC: numberOrNull('temperature_2m'),
      humidityPct: numberOrNull('relative_humidity_2m'),
      windSpeedKmh: numberOrNull('wind_speed_10m'),
      windDirectionDeg: numberOrNull('wind_direction_10m'),
      windDirectionLabel: windDirectionLabel(numberOrNull('wind_direction_10m')),
      weatherCode,
      weatherLabel: weatherLabel(weatherCode),
      precipitationMm: numberOrNull('precipitation'),
      boundaryLayerHeightM: null,
      observedAt:
        typeof current.time === 'string' ? localToIso(current.time, offset) : new Date().toISOString(),
    };

    const times = data.hourly?.time ?? [];
    const hourly = times.map((time, index) => ({
      time: localToIso(time, offset),
      temperatureC: at(data.hourly?.temperature_2m, index),
      windSpeedKmh: at(data.hourly?.wind_speed_10m, index),
      precipitationMm: at(data.hourly?.precipitation, index),
    }));

    return {
      current: currentSnapshot,
      hourly,
      timezone: data.timezone ?? 'UTC',
      source: WEATHER_SOURCE(new Date().toISOString()),
      unavailable: [],
    };
  }
}

export interface GeocodedPlace {
  name: string;
  admin1: string | null;
  country: string | null;
  countryCode: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
  population: number | null;
}

interface GeocodeResponse {
  results?: Array<{
    name: string;
    admin1?: string;
    country?: string;
    country_code?: string;
    latitude: number;
    longitude: number;
    timezone?: string;
    population?: number;
  }>;
}

export async function geocodePlaces(
  query: string,
  options: { count?: number; language?: string; timeoutMs: number },
): Promise<GeocodedPlace[]> {
  const url =
    `${GEOCODE_URL}?name=${encodeURIComponent(query)}` +
    `&count=${Math.min(10, Math.max(1, options.count ?? 6))}&language=${options.language ?? 'en'}&format=json`;
  const data = await fetchJson<GeocodeResponse>(url, {
    provider: 'open-meteo-geocoding',
    timeoutMs: options.timeoutMs,
  });
  return (data.results ?? [])
    .filter((result) => Number.isFinite(result.latitude) && Number.isFinite(result.longitude))
    .map((result) => ({
      name: result.name,
      admin1: result.admin1 ?? null,
      country: result.country ?? null,
      countryCode: result.country_code ?? null,
      latitude: result.latitude,
      longitude: result.longitude,
      timezone: result.timezone ?? 'UTC',
      population: result.population ?? null,
    }));
}

interface OsrmResponse {
  code: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: { coordinates: Array<[number, number]> };
  }>;
}

const PROFILE_PATH: Record<RouteResult['profile'], string> = {
  car: 'routed-car/route/v1/driving',
  bike: 'routed-bike/route/v1/cycling',
  foot: 'routed-foot/route/v1/walking',
};

export async function routeBetween(
  origin: { latitude: number; longitude: number },
  destination: { latitude: number; longitude: number },
  profile: RouteResult['profile'],
  options: { baseUrl: string; timeoutMs: number },
): Promise<RouteResult | null> {
  if (!options.baseUrl) return null;
  const coords = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
  const url = `${options.baseUrl}/${PROFILE_PATH[profile]}/${coords}?overview=full&geometries=geojson&alternatives=false&steps=false`;
  try {
    const data = await fetchJson<OsrmResponse>(url, {
      provider: `osrm-${profile}`,
      timeoutMs: Math.min(options.timeoutMs, 5000),
    });
    const route = data.routes?.[0];
    if (data.code !== 'Ok' || !route) return null;
    return {
      profile,
      distanceKm: Math.round((route.distance / 1000) * 100) / 100,
      durationMinutes: Math.round((route.duration / 60) * 10) / 10,
      geometry: (route.geometry?.coordinates ?? []).map(([lon, lat]) => [lat, lon] as [number, number]),
      provider: 'OpenStreetMap routing (OSRM)',
    };
  } catch {
    return null;
  }
}
