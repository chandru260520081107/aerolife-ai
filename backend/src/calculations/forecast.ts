import type { ForecastPoint } from '@aerolife/shared';

export interface AqiWindow {
  start: string;
  end: string;
  meanAqi: number;
  minAqi: number;
  maxAqi: number;
}

export interface ForecastSummary {
  averageAqi: number | null;
  peakAqi: number | null;
  peakTime: string | null;
  lowAqi: number | null;
  lowTime: string | null;
  deterioration: number | null;
  points: number;
}

const MINUTE = 60_000;

function valid(points: ForecastPoint[]): ForecastPoint[] {
  return points
    .filter((p) => p.aqi != null && Number.isFinite(p.aqi))
    .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
}

export function findBestWindows(
  points: ForecastPoint[],
  options: { durationHours?: number; limit?: number; horizonHours?: number; now?: Date } = {},
): AqiWindow[] {
  const duration = Math.max(1, options.durationHours ?? 2);
  const limit = Math.max(1, options.limit ?? 3);
  const horizon = options.horizonHours ?? 24;
  const now = options.now ?? new Date();
  const series = valid(points).filter((p) => {
    const t = new Date(p.time).getTime();
    return t >= now.getTime() - 30 * MINUTE && t <= now.getTime() + horizon * 3_600_000;
  });

  const candidates: AqiWindow[] = [];
  for (let i = 0; i + duration <= series.length; i += 1) {
    const window = series.slice(i, i + duration);
    const first = new Date(window[0]!.time).getTime();
    const last = new Date(window[window.length - 1]!.time).getTime();
    if (last - first > duration * 3_600_000 + 30 * MINUTE) continue;
    const values = window.map((p) => p.aqi as number);
    candidates.push({
      start: window[0]!.time,
      end: window[window.length - 1]!.time,
      meanAqi: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10,
      minAqi: Math.min(...values),
      maxAqi: Math.max(...values),
    });
  }

  candidates.sort((a, b) => a.meanAqi - b.meanAqi || new Date(a.start).getTime() - new Date(b.start).getTime());

  const chosen: AqiWindow[] = [];
  for (const candidate of candidates) {
    const overlaps = chosen.some((existing) => {
      const aStart = new Date(existing.start).getTime();
      const aEnd = new Date(existing.end).getTime();
      const bStart = new Date(candidate.start).getTime();
      const bEnd = new Date(candidate.end).getTime();
      return aStart <= bEnd && bStart <= aEnd;
    });
    if (!overlaps) chosen.push(candidate);
    if (chosen.length >= limit) break;
  }
  return chosen;
}

export function findWorstWindow(
  points: ForecastPoint[],
  options: { durationHours?: number; horizonHours?: number; now?: Date } = {},
): AqiWindow | null {
  const duration = Math.max(1, options.durationHours ?? 2);
  const horizon = options.horizonHours ?? 24;
  const now = options.now ?? new Date();
  const series = valid(points).filter((p) => {
    const t = new Date(p.time).getTime();
    return t >= now.getTime() - 30 * MINUTE && t <= now.getTime() + horizon * 3_600_000;
  });
  let worst: AqiWindow | null = null;
  for (let i = 0; i + duration <= series.length; i += 1) {
    const window = series.slice(i, i + duration);
    const values = window.map((p) => p.aqi as number);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    if (!worst || mean > worst.meanAqi) {
      worst = {
        start: window[0]!.time,
        end: window[window.length - 1]!.time,
        meanAqi: Math.round(mean * 10) / 10,
        minAqi: Math.min(...values),
        maxAqi: Math.max(...values),
      };
    }
  }
  return worst;
}

export function summariseForecast(points: ForecastPoint[], currentAqi?: number | null): ForecastSummary {
  const series = valid(points);
  if (series.length === 0) {
    return {
      averageAqi: null,
      peakAqi: null,
      peakTime: null,
      lowAqi: null,
      lowTime: null,
      deterioration: null,
      points: 0,
    };
  }
  const values = series.map((p) => p.aqi as number);
  let peak = series[0]!;
  let low = series[0]!;
  for (const point of series) {
    if ((point.aqi as number) > (peak.aqi as number)) peak = point;
    if ((point.aqi as number) < (low.aqi as number)) low = point;
  }
  const average = values.reduce((a, b) => a + b, 0) / values.length;
  return {
    averageAqi: Math.round(average * 10) / 10,
    peakAqi: peak.aqi,
    peakTime: peak.time,
    lowAqi: low.aqi,
    lowTime: low.time,
    deterioration:
      currentAqi != null && peak.aqi != null ? Math.round((peak.aqi - currentAqi) * 10) / 10 : null,
    points: series.length,
  };
}

/** Nearest forecast value within 90 minutes, used to annotate planner items. */
export function aqiAtTime(points: ForecastPoint[], isoTime: string): number | null {
  const target = new Date(isoTime).getTime();
  if (!Number.isFinite(target)) return null;
  let best: { value: number; distance: number } | null = null;
  for (const point of valid(points)) {
    const distance = Math.abs(new Date(point.time).getTime() - target);
    if (distance <= 90 * MINUTE && (!best || distance < best.distance)) {
      best = { value: point.aqi as number, distance };
    }
  }
  return best?.value ?? null;
}

export function exposureRiskFromAqi(aqi: number | null): 'low' | 'moderate' | 'high' {
  if (aqi == null) return 'moderate';
  if (aqi <= 50) return 'low';
  if (aqi <= 150) return 'moderate';
  return 'high';
}
