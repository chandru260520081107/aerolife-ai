/**
 * Deterministic indoor-air calculations used by the indoor air module and by
 * the recommendation engine. These are transparent engineering rules of thumb,
 * not product endorsements.
 */

export interface VentilationPoint {
  time: string;
  pm25: number | null;
}

export interface VentilationWindow {
  start: string;
  end: string;
  outdoorPm25: number;
}

/**
 * Recommended clean-air delivery rate (CADR) in m³/h.
 *
 * Rule of thumb: 5 air changes per hour for a living space, adjusted upward for
 * rooms where a sensitive person sleeps. CADR in m³/h ≈ room volume × ACH.
 * A purifier should be sized at or above this value on its highest usable speed.
 */
export function recommendedCadrM3h(
  areaM2: number,
  ceilingHeightM = 2.4,
  airChangesPerHour = 5,
): number {
  const area = Number.isFinite(areaM2) ? Math.max(1, areaM2) : 20;
  const height = Number.isFinite(ceilingHeightM) ? Math.max(2, Math.min(5, ceilingHeightM)) : 2.4;
  const ach = Math.max(2, Math.min(12, airChangesPerHour));
  return Math.round(area * height * ach);
}

/** Convert a CADR rating in ft³/min (common in product listings) to m³/h. */
export function cadrFt3MinToM3h(cadr: number): number {
  return Math.round(cadr * 1.699);
}

/**
 * Pick the best one-hour ventilation window in the next `horizonHours`.
 * A window is only suggested when outdoor PM2.5 is below `maxOutdoorPm25`;
 * otherwise the advice is to keep windows closed and rely on filtration.
 */
export function selectVentilationWindow(
  points: VentilationPoint[],
  options: { now?: Date; horizonHours?: number; maxOutdoorPm25?: number } = {},
): VentilationWindow | null {
  const horizon = options.horizonHours ?? 24;
  const threshold = options.maxOutdoorPm25 ?? 35;
  const now = options.now ?? new Date();
  const candidates = points
    .filter((p) => p.pm25 != null && Number.isFinite(p.pm25))
    .filter((p) => {
      const t = new Date(p.time).getTime();
      return Number.isFinite(t) && t >= now.getTime() - 30 * 60_000 && t <= now.getTime() + horizon * 3_600_000;
    })
    .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

  let best: VentilationWindow | null = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const window = candidates.slice(i, i + 2);
    if (window.length < 2) break;
    const values = window.map((w) => w.pm25 as number);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    if (mean > threshold) continue;
    if (!best || mean < best.outdoorPm25) {
      best = {
        start: window[0]!.time,
        end: window[1]!.time,
        outdoorPm25: Math.round(mean * 10) / 10,
      };
    }
  }
  return best;
}

/**
 * Number of purifiers needed to cover a home, assuming each unit is rated for
 * the room it is placed in. Bedrooms are prioritised for sensitive occupants.
 */
export function purifierUnitsNeeded(rooms: number, purifierState: string): number {
  if (purifierState === 'multiple') return Math.max(0, rooms);
  if (purifierState === 'one-room') return Math.max(1, rooms);
  return Math.max(1, Math.ceil(rooms / 2));
}
