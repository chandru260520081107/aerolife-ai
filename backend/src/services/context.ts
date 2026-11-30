import type { EnvironmentBundle, UserProfile } from '@aerolife/shared';
import { aqiRiskBand, weatherLabel } from '@aerolife/shared';
import { findBestWindows, findWorstWindow, summariseForecast } from '../calculations/forecast.js';

export interface GuidanceContext {
  generatedAt: string;
  currentLocalTime: string;
  timezone: string;
  location: {
    name: string;
    admin1: string | null;
    country: string | null;
    latitude: number;
    longitude: number;
  };
  airQuality: {
    index: number;
    category: string;
    standard: string;
    standardLabel: string;
    dominantPollutant: string | null;
    advice: string;
    observedAt: string | null;
    dataMode: string;
    providers: string[];
    pollutants: Array<{ key: string; value: number | null; unit: string; subIndex: number | null }>;
    note: string;
  };
  weather: {
    temperatureC: number | null;
    humidityPct: number | null;
    windSpeedKmh: number | null;
    windDirection: string | null;
    condition: string;
    precipitationMm: number | null;
    boundaryLayerHeightM: number | null;
  };
  stagnation: { score: number; level: string; factors: string[]; explanation: string };
  forecast: {
    next24h: Array<{ time: string; aqi: number | null; pm25: number | null; windKmh: number | null }>;
    summary: ReturnType<typeof summariseForecast>;
    bestWindows: Array<{ start: string; end: string; meanAqi: number }>;
    worstWindow: { start: string; end: string; meanAqi: number } | null;
  };
  history: { average24h: number | null; peak24h: number | null };
  profile: {
    persona: string;
    budget: string;
    household: {
      adults: number;
      children: number;
      seniors: number;
      sensitiveMembers: boolean;
      notes: string;
    };
    home: UserProfile['home'];
    transportModes: string[];
    carOccupancy: number;
    activities: UserProfile['activities'];
    notifications: { aqiThreshold: number; enabled: boolean };
  };
  dataGaps: string[];
  riskBand: 0 | 1 | 2 | 3;
}

function localTime(iso: string | null, timezone: string): string {
  if (!iso) return 'unknown';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toISOString();
  }
}

export function buildGuidanceContext(
  bundle: EnvironmentBundle,
  profile: UserProfile,
  now = new Date(),
): GuidanceContext {
  const summary = summariseForecast(bundle.forecast, bundle.current.aqi.index);
  const bestWindows = findBestWindows(bundle.forecast, {
    durationHours: 2,
    limit: 3,
    horizonHours: 24,
    now,
  }).map(({ start, end, meanAqi }) => ({ start, end, meanAqi }));
  const worst = findWorstWindow(bundle.forecast, { durationHours: 2, horizonHours: 24, now });

  const next24h = bundle.forecast
    .filter((point) => new Date(point.time).getTime() >= now.getTime() - 30 * 60_000)
    .filter((_, index) => index % 2 === 0)
    .slice(0, 13)
    .map((point) => ({
      time: point.time,
      aqi: point.aqi,
      pm25: point.pm2_5,
      windKmh: point.windSpeedKmh,
    }));

  const historyValues = bundle.history.map((p) => p.aqi).filter((v): v is number => v != null);

  return {
    generatedAt: now.toISOString(),
    currentLocalTime: localTime(now.toISOString(), bundle.location.timezone),
    timezone: bundle.location.timezone,
    location: {
      name: bundle.location.name,
      admin1: bundle.location.admin1,
      country: bundle.location.country,
      latitude: bundle.location.latitude,
      longitude: bundle.location.longitude,
    },
    airQuality: {
      index: bundle.current.aqi.index,
      category: bundle.current.aqi.category,
      standard: bundle.current.aqi.standard,
      standardLabel: bundle.current.aqi.standardLabel,
      dominantPollutant: bundle.current.aqi.dominantPollutant,
      advice: bundle.current.aqi.advice,
      observedAt: bundle.current.observedAt,
      dataMode: bundle.sources.some((s) => s.mode === 'mock')
        ? 'mock'
        : bundle.sources.some((s) => s.mode === 'stale')
          ? 'stale'
          : 'live',
      providers: bundle.sources.map((s) => s.provider),
      pollutants: bundle.current.pollutants.map((p) => ({
        key: p.key,
        value: p.value,
        unit: p.unit,
        subIndex: p.subIndex,
      })),
      note:
        'AQI is computed by AEROLIFE from the listed concentrations; air quality values are modelled estimates unless a source explicitly says observation.',
    },
    weather: {
      temperatureC: bundle.current.weather.temperatureC,
      humidityPct: bundle.current.weather.humidityPct,
      windSpeedKmh: bundle.current.weather.windSpeedKmh,
      windDirection: bundle.current.weather.windDirectionLabel,
      condition: bundle.current.weather.weatherCode
        ? weatherLabel(bundle.current.weather.weatherCode)
        : bundle.current.weather.weatherLabel,
      precipitationMm: bundle.current.weather.precipitationMm,
      boundaryLayerHeightM: bundle.current.weather.boundaryLayerHeightM,
    },
    stagnation: bundle.stagnationRisk,
    forecast: {
      next24h,
      summary,
      bestWindows,
      worstWindow: worst ? { start: worst.start, end: worst.end, meanAqi: worst.meanAqi } : null,
    },
    history: {
      average24h:
        historyValues.length > 0
          ? Math.round((historyValues.reduce((a, b) => a + b, 0) / historyValues.length) * 10) / 10
          : null,
      peak24h: historyValues.length > 0 ? Math.max(...historyValues) : null,
    },
    profile: {
      persona: profile.persona,
      budget: profile.budget,
      household: profile.household,
      home: profile.home,
      transportModes: profile.transport.modes,
      carOccupancy: profile.transport.carOccupancy,
      activities: profile.activities,
      notifications: {
        aqiThreshold: profile.notifications.aqiThreshold,
        enabled: profile.notifications.enabled,
      },
    },
    dataGaps: bundle.unavailable,
    riskBand: aqiRiskBand(bundle.current.aqi.index),
  };
}

/** Human-readable local time for a specific ISO instant. */
export function formatLocal(iso: string, timezone: string): string {
  return localTime(iso, timezone);
}
