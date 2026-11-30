import {
  POLLUTANTS,
  aqiFromPm25,
  computeAqi,
  type AqiStandard,
  type DataSourceInfo,
  type EnvironmentBundle,
  type ForecastPoint,
  type PollutantReading,
  type WeatherSnapshot,
} from '@aerolife/shared';
import type { AirProvider, WeatherProvider } from '../integrations/types.js';
import { computeStagnationRisk } from '../calculations/stagnation.js';
import { logger } from '../lib/logger.js';
import { serviceUnavailable } from '../lib/errors.js';

export interface EnvironmentQuery {
  latitude: number;
  longitude: number;
  name?: string;
  admin1?: string | null;
  country?: string | null;
  countryCode?: string | null;
  timezone?: string | null;
  standard?: AqiStandard;
}

export interface EnvironmentResult {
  bundle: EnvironmentBundle;
  cacheHit: boolean;
  stale: boolean;
}

interface CacheEntry {
  expiresAt: number;
  storedAt: number;
  bundle: EnvironmentBundle;
}

const CACHE_LIMIT = 200;
const STALE_MAX_MS = 6 * 60 * 60 * 1000;

const UNAVAILABLE_WEATHER: WeatherSnapshot = {
  temperatureC: null,
  humidityPct: null,
  windSpeedKmh: null,
  windDirectionDeg: null,
  windDirectionLabel: null,
  weatherCode: null,
  weatherLabel: 'Unavailable',
  precipitationMm: null,
  boundaryLayerHeightM: null,
  observedAt: null,
};

export function defaultStandard(countryCode?: string | null): AqiStandard {
  return countryCode?.toUpperCase() === 'IN' ? 'cpcb' : 'us-epa';
}

function refreshAge(source: DataSourceInfo): DataSourceInfo {
  const fetched = new Date(source.fetchedAt).getTime();
  return {
    ...source,
    ageSeconds: Number.isFinite(fetched) ? Math.max(0, Math.round((Date.now() - fetched) / 1000)) : null,
  };
}

export class EnvironmentService {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly providers: { air: AirProvider; weather: WeatherProvider },
    private readonly options: { cacheSeconds: number },
  ) {}

  private key(query: EnvironmentQuery, standard: AqiStandard): string {
    return [
      this.providers.air.id,
      query.latitude.toFixed(2),
      query.longitude.toFixed(2),
      standard,
      query.countryCode ?? '',
    ].join(':');
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.cache) {
      if (now - entry.storedAt > STALE_MAX_MS) this.cache.delete(key);
    }
    if (this.cache.size > CACHE_LIMIT) {
      const oldest = [...this.cache.entries()].sort((a, b) => a[1].storedAt - b[1].storedAt);
      for (const [key] of oldest.slice(0, this.cache.size - CACHE_LIMIT)) this.cache.delete(key);
    }
  }

  async get(query: EnvironmentQuery): Promise<EnvironmentResult> {
    const standard = query.standard ?? defaultStandard(query.countryCode);
    const key = this.key(query, standard);
    const cached = this.cache.get(key);
    const now = Date.now();

    if (cached && cached.expiresAt > now) {
      return {
        bundle: {
          ...cached.bundle,
          sources: cached.bundle.sources.map(refreshAge),
        },
        cacheHit: true,
        stale: false,
      };
    }

    const [airResult, weatherResult] = await Promise.allSettled([
      this.providers.air.fetch(query.latitude, query.longitude),
      this.providers.weather.fetch(query.latitude, query.longitude),
    ]);

    if (airResult.status === 'rejected') {
      logger.error('environment.air_unavailable', {
        provider: this.providers.air.id,
        error: airResult.reason instanceof Error ? airResult.reason.message : String(airResult.reason),
      });
      if (cached && now - cached.storedAt < STALE_MAX_MS) {
        const staleBundle = structuredClone(cached.bundle);
        staleBundle.sources = staleBundle.sources.map((source) => ({
          ...refreshAge(source),
          mode: 'stale',
          note: `${source.note ?? ''} Showing the last successful fetch — live refresh failed.`.trim(),
        }));
        staleBundle.unavailable = [
          ...new Set([
            ...staleBundle.unavailable,
            'air-quality-live',
          ]),
        ];
        return { bundle: staleBundle, cacheHit: true, stale: true };
      }
      throw serviceUnavailable(
        'Live environmental data is temporarily unavailable. No substitute readings have been generated.',
        { provider: this.providers.air.id },
      );
    }

    const air = airResult.value;
    const weather = weatherResult.status === 'fulfilled' ? weatherResult.value : null;
    const unavailable = [...air.unavailable];

    if (!weather) {
      unavailable.push('weather');
      logger.warn('environment.weather_unavailable', { provider: this.providers.weather.id });
    }

    const timezone =
      air.timezone && air.timezone !== 'UTC'
        ? air.timezone
        : (query.timezone ?? weather?.timezone ?? 'UTC');

    const nowMs = Date.now();
    const weatherByTime = new Map((weather?.hourly ?? []).map((point) => [point.time, point]));
    const points: ForecastPoint[] = air.hourly
      .map((point) => {
        const weatherPoint = weatherByTime.get(point.time);
        return {
          time: point.time,
          pm2_5: point.pm2_5,
          pm10: point.pm10,
          aqi: point.pm2_5 == null ? null : aqiFromPm25(point.pm2_5, standard),
          temperatureC: weatherPoint?.temperatureC ?? null,
          windSpeedKmh: weatherPoint?.windSpeedKmh ?? null,
          boundaryLayerHeightM: point.boundaryLayerHeightM,
          precipitationMm: weatherPoint?.precipitationMm ?? null,
          isForecast: new Date(point.time).getTime() > nowMs,
        };
      })
      .filter((point) => Number.isFinite(new Date(point.time).getTime()))
      .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

    const forecast = points
      .filter((point) => new Date(point.time).getTime() >= nowMs - 60 * 60 * 1000)
      .slice(0, 48);
    const history = points
      .filter((point) => new Date(point.time).getTime() < nowMs)
      .slice(-48);

    if (forecast.length === 0) unavailable.push('forecast');

    const aqi = computeAqi(air.pollutants, { standard });
    if (aqi.dominantPollutant == null) unavailable.push('air-quality-current');

    const pollutants: PollutantReading[] = POLLUTANTS.map((pollutant) => {
      const value = air.pollutants[pollutant.key] ?? null;
      const sub = aqi.subIndices.find((entry) => entry.pollutant === pollutant.key);
      return {
        key: pollutant.key,
        label: pollutant.label,
        shortLabel: pollutant.shortLabel,
        unit: pollutant.unit,
        value,
        subIndex: sub?.index ?? null,
        category: sub?.category ?? null,
      };
    });

    const missingPollutants = pollutants.filter((p) => p.value == null).map((p) => p.key);
    if (missingPollutants.length > 0) {
      unavailable.push(...missingPollutants.map((key) => `pollutant:${key}`));
    }

    const precipitationNext6h = forecast
      .slice(0, 7)
      .reduce((sum, point) => sum + (point.precipitationMm ?? 0), 0);

    const weatherSnapshot: WeatherSnapshot = weather
      ? {
          ...weather.current,
          boundaryLayerHeightM: air.boundaryLayerHeightM,
        }
      : { ...UNAVAILABLE_WEATHER, boundaryLayerHeightM: air.boundaryLayerHeightM };

    const sources: DataSourceInfo[] = [...air.sources];
    if (weather) sources.push(weather.source);
    const dedupedSources = sources.filter(
      (source, index, list) => list.findIndex((s) => s.provider === source.provider) === index,
    );

    const bundle: EnvironmentBundle = {
      location: {
        name: query.name ?? 'Selected location',
        admin1: query.admin1 ?? null,
        country: query.country ?? null,
        countryCode: query.countryCode ?? null,
        latitude: query.latitude,
        longitude: query.longitude,
        timezone,
      },
      current: {
        aqi,
        pollutants,
        weather: weatherSnapshot,
        observedAt: air.observedAt,
        isForecast: false,
      },
      forecast,
      history,
      sources: dedupedSources.map(refreshAge),
      unavailable: [...new Set(unavailable)],
      alerts: [],
      stagnationRisk: computeStagnationRisk({
        boundaryLayerHeightM: air.boundaryLayerHeightM,
        windSpeedKmh: weatherSnapshot.windSpeedKmh,
        humidityPct: weatherSnapshot.humidityPct,
        precipitationNext6hMm: weather ? precipitationNext6h : null,
      }),
    };

    this.prune();
    this.cache.set(key, {
      bundle,
      storedAt: now,
      expiresAt: now + this.options.cacheSeconds * 1000,
    });

    return { bundle, cacheHit: false, stale: false };
  }
}
