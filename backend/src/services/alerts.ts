import type { Alert, EnvironmentBundle, NotificationPreferences } from '@aerolife/shared';
import type { AlertRepository, NewAlert } from '../db/repos/alerts.js';
import { findBestWindows, findWorstWindow } from '../calculations/forecast.js';
import { formatTimeInZone, todayInZone } from '../lib/time.js';

function hourBucket(iso: string, timezone: string): string {
  return formatTimeInZone(iso, timezone).replace(':', '');
}

export function deriveForecastAlerts(
  bundle: EnvironmentBundle,
  preferences: NotificationPreferences,
  now = new Date(),
): NewAlert[] {
  if (!preferences.enabled) return [];
  const date = todayInZone(bundle.location.timezone, now);
  const tz = bundle.location.timezone;
  const current = bundle.current.aqi.index;
  const alerts: NewAlert[] = [];

  if (current >= preferences.aqiThreshold) {
    const severity = current >= 300 ? 'critical' : 'warning';
    alerts.push({
      kind: 'threshold-exceeded',
      severity,
      title: `AQI ${current} — above your alert threshold`,
      body: `${bundle.location.name} is currently ${bundle.current.aqi.category} (${bundle.current.aqi.standardLabel}), dominated by ${
        bundle.current.aqi.dominantPollutant ?? 'an unavailable pollutant'
      }. ${bundle.current.aqi.advice}`,
      payload: { aqi: current, threshold: preferences.aqiThreshold, observedAt: bundle.current.observedAt },
      dedupeKey: `threshold:${date}:${Math.floor(Number(hourBucket(bundle.current.observedAt ?? now.toISOString(), tz)) / 600)}`,
    });
  }

  const forecast = bundle.forecast.filter((point) => new Date(point.time).getTime() >= now.getTime() - 30 * 60_000);
  if (preferences.forecastAlerts && forecast.length > 0) {
    const peak = forecast.reduce(
      (best, point) => ((point.aqi ?? 0) > (best.aqi ?? 0) ? point : best),
      forecast[0]!,
    );
    const peakAqi = peak.aqi ?? 0;
    if (peakAqi - current >= 40 && peakAqi > preferences.aqiThreshold) {
      alerts.push({
        kind: 'forecast-deterioration',
        severity: peakAqi >= 300 ? 'critical' : 'warning',
        title: `Air quality may deteriorate to AQI ${Math.round(peakAqi)}`,
        body: `Forecast peak around ${formatTimeInZone(peak.time, tz)} local time. Check updated readings before outdoor exercise or travel. Forecasts carry uncertainty.`,
        payload: { peakAqi, peakTime: peak.time, currentAqi: current },
        dedupeKey: `forecast:${date}:${hourBucket(peak.time, tz)}`,
      });
    }
  }

  if (preferences.betterWindowAlerts) {
    const windows = findBestWindows(bundle.forecast, { durationHours: 2, limit: 1, horizonHours: 24, now });
    const best = windows[0];
    if (best && current >= preferences.aqiThreshold * 0.8 && best.meanAqi <= Math.max(50, current * 0.7)) {
      alerts.push({
        kind: 'better-window',
        severity: 'info',
        title: `Cleaner window around ${formatTimeInZone(best.start, tz)}`,
        body: `Forecast AQI averages about ${Math.round(best.meanAqi)} between ${formatTimeInZone(
          best.start,
          tz,
        )} and ${formatTimeInZone(best.end, tz)} — a better time for outdoor activity if the forecast holds.`,
        payload: { start: best.start, end: best.end, meanAqi: best.meanAqi },
        dedupeKey: `window:${date}:${hourBucket(best.start, tz)}`,
      });
    }
  }

  const worst = findWorstWindow(bundle.forecast, { durationHours: 2, horizonHours: 12, now });
  if (bundle.stagnationRisk.level === 'high' && worst) {
    alerts.push({
      kind: 'forecast-deterioration',
      severity: 'info',
      title: 'Conditions may trap pollution near the ground',
      body: `${bundle.stagnationRisk.explanation} The least favourable 2-hour window is around ${formatTimeInZone(
        worst.start,
        tz,
      )}.`,
      payload: { stagnation: bundle.stagnationRisk, windowStart: worst.start },
      dedupeKey: `stagnation:${date}:${Math.floor(Number(hourBucket(worst.start, tz)) / 600)}`,
    });
  }

  return alerts;
}

export class AlertService {
  constructor(private readonly deps: { alerts: AlertRepository }) {}

  async evaluate(
    userId: string,
    bundle: EnvironmentBundle,
    preferences: NotificationPreferences,
  ): Promise<Alert[]> {
    const derived = deriveForecastAlerts(bundle, preferences);
    if (derived.length > 0) {
      await this.deps.alerts.upsertMany(userId, derived);
    }
    return this.deps.alerts.list(userId, 30);
  }

  async list(userId: string, unreadOnly = false): Promise<Alert[]> {
    return this.deps.alerts.list(userId, 30, unreadOnly);
  }

  async unreadCount(userId: string): Promise<number> {
    return this.deps.alerts.unreadCount(userId);
  }

  async markRead(userId: string, id: string): Promise<boolean> {
    return this.deps.alerts.markRead(userId, id);
  }

  async markAllRead(userId: string): Promise<number> {
    return this.deps.alerts.markAllRead(userId);
  }
}
