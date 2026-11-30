/**
 * Transparent recommendation ranking.
 *
 * The score is a weighted sum of five normalised criteria. Weights are exposed
 * and returned with each ranked item so a reviewer can reproduce the ordering.
 */

export interface RankingCriteria {
  /** Environmental / exposure benefit, 0–100. */
  benefit: number;
  /** Relevance to the user's current exposure risk, 0–100. */
  exposure: number;
  /** Affordability for the user's stated budget, 0–100. */
  affordability: number;
  /** Practical feasibility in the user's context, 0–100. */
  feasibility: number;
  /** Fit with stated preferences, 0–100. */
  preferenceFit: number;
}

export type RankingWeights = RankingCriteria;

export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  benefit: 0.3,
  exposure: 0.25,
  affordability: 0.2,
  feasibility: 0.15,
  preferenceFit: 0.1,
};

const clamp = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
};

export interface ScoreResult {
  score: number;
  contributions: RankingCriteria;
  explanation: string;
}

export function scoreRecommendation(
  criteria: RankingCriteria,
  weights: RankingWeights = DEFAULT_RANKING_WEIGHTS,
): ScoreResult {
  const normalised: RankingCriteria = {
    benefit: clamp(criteria.benefit),
    exposure: clamp(criteria.exposure),
    affordability: clamp(criteria.affordability),
    feasibility: clamp(criteria.feasibility),
    preferenceFit: clamp(criteria.preferenceFit),
  };
  const totalWeight =
    weights.benefit + weights.exposure + weights.affordability + weights.feasibility + weights.preferenceFit || 1;

  const contributions: RankingCriteria = {
    benefit: (normalised.benefit * weights.benefit) / totalWeight,
    exposure: (normalised.exposure * weights.exposure) / totalWeight,
    affordability: (normalised.affordability * weights.affordability) / totalWeight,
    feasibility: (normalised.feasibility * weights.feasibility) / totalWeight,
    preferenceFit: (normalised.preferenceFit * weights.preferenceFit) / totalWeight,
  };

  const score = Math.round(Object.values(contributions).reduce((a, b) => a + b, 0) * 10) / 10;
  const strongest = (Object.entries(contributions) as Array<[keyof RankingCriteria, number]>).sort(
    (a, b) => b[1] - a[1],
  )[0];

  return {
    score,
    contributions,
    explanation:
      `Score ${score}/100. Strongest driver: ${strongest?.[0] ?? 'benefit'}. ` +
      `Weights — benefit ${Math.round(weights.benefit * 100)}%, exposure ${Math.round(
        weights.exposure * 100,
      )}%, affordability ${Math.round(weights.affordability * 100)}%, feasibility ${Math.round(
        weights.feasibility * 100,
      )}%, preference ${Math.round(weights.preferenceFit * 100)}%.`,
  };
}

export interface Rankable {
  benefit?: number;
  exposure?: number;
  affordability?: number;
  feasibility?: number;
  preferenceFit?: number;
}

export function rankByScore<T extends Rankable>(
  items: T[],
  weights: RankingWeights = DEFAULT_RANKING_WEIGHTS,
): Array<T & { score: number; rankExplanation: string }> {
  return items
    .map((item) => {
      const result = scoreRecommendation(
        {
          benefit: item.benefit ?? 50,
          exposure: item.exposure ?? 50,
          affordability: item.affordability ?? 50,
          feasibility: item.feasibility ?? 50,
          preferenceFit: item.preferenceFit ?? 50,
        },
        weights,
      );
      return { ...item, score: result.score, rankExplanation: result.explanation };
    })
    .sort((a, b) => b.score - a.score);
}
