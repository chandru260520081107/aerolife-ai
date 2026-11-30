import type { StagnationRisk } from '@aerolife/shared';

export interface StagnationInput {
  boundaryLayerHeightM: number | null;
  windSpeedKmh: number | null;
  humidityPct: number | null;
  precipitationNext6hMm: number | null;
}

/**
 * Screening index for pollution accumulation. Low boundary-layer height, light
 * wind, high humidity and no rain all favour trapping of emissions near the
 * surface. This is a heuristic indicator, not a regulatory forecast.
 */
export function computeStagnationRisk(input: StagnationInput): StagnationRisk {
  let score = 0;
  const factors: string[] = [];

  if (input.boundaryLayerHeightM != null) {
    if (input.boundaryLayerHeightM < 200) {
      score += 45;
      factors.push(`Very shallow mixing layer (${Math.round(input.boundaryLayerHeightM)} m)`);
    } else if (input.boundaryLayerHeightM < 500) {
      score += 28;
      factors.push(`Shallow mixing layer (${Math.round(input.boundaryLayerHeightM)} m)`);
    } else if (input.boundaryLayerHeightM < 800) {
      score += 12;
      factors.push(`Moderate mixing layer (${Math.round(input.boundaryLayerHeightM)} m)`);
    }
  }

  if (input.windSpeedKmh != null) {
    if (input.windSpeedKmh < 5) {
      score += 30;
      factors.push(`Very light wind (${input.windSpeedKmh.toFixed(1)} km/h)`);
    } else if (input.windSpeedKmh < 12) {
      score += 16;
      factors.push(`Light wind (${input.windSpeedKmh.toFixed(1)} km/h)`);
    }
  }

  if (input.humidityPct != null && input.humidityPct > 80) {
    score += 12;
    factors.push(`High humidity (${Math.round(input.humidityPct)}%)`);
  }

  if (input.precipitationNext6hMm != null && input.precipitationNext6hMm < 0.2) {
    score += 8;
    factors.push('No meaningful rain expected in the next 6 hours');
  } else if (input.precipitationNext6hMm != null && input.precipitationNext6hMm >= 1) {
    score = Math.max(0, score - 15);
    factors.push('Rain expected, which can wash out some particles');
  }

  const clamped = Math.max(0, Math.min(100, score));
  const level = clamped < 30 ? 'low' : clamped < 60 ? 'moderate' : 'high';
  const explanation =
    factors.length === 0
      ? 'No strong accumulation signal from the available weather fields.'
      : level === 'high'
        ? 'Conditions favour pollution accumulation near the surface. Check updated readings before outdoor activity.'
        : level === 'moderate'
          ? 'Some accumulation is possible; hourly readings may be more variable than usual.'
          : 'Dispersion conditions look relatively favourable, though local sources still matter.';

  return { score: clamped, level, factors, explanation };
}
