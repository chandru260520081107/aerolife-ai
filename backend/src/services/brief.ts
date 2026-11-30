import {
  rankByScore,
  type EnvironmentBundle,
  type RankedRecommendation,
  type Recommendation,
  type UserProfile,
} from '@aerolife/shared';
import { recommendedCadrM3h } from '@aerolife/shared';
import { findBestWindows } from '../calculations/forecast.js';
import { formatTimeInZone } from '../lib/time.js';

export interface DailyBrief {
  generatedAt: string;
  headline: string;
  summary: string;
  aqi: number;
  category: string;
  categoryColor: string;
  dataMode: 'live' | 'mock' | 'stale';
  locationName: string;
  bestWindow: { start: string; end: string; meanAqi: number } | null;
  recommendations: RankedRecommendation[];
  dataGaps: string[];
}

function baseRecommendation(
  input: Omit<Recommendation, 'id' | 'source' | 'assumptions'> & {
    assumptions?: string[];
    exposure?: number;
    affordability?: number;
  },
): Recommendation & { exposure: number; affordability: number } {
  return {
    id: input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48),
    title: input.title,
    action: input.action,
    why: input.why,
    when: input.when,
    category: input.category,
    cost: input.cost,
    impact: input.impact,
    feasibility: input.feasibility,
    preferenceFit: input.preferenceFit,
    benefit: input.benefit,
    source: 'rules',
    assumptions: input.assumptions ?? [],
    exposure: input.exposure ?? input.benefit,
    affordability: input.affordability ?? 70,
  };
}

export function buildDailyBrief(bundle: EnvironmentBundle, profile: UserProfile): DailyBrief {
  const aqi = bundle.current.aqi.index;
  const tz = bundle.location.timezone;
  const best = findBestWindows(bundle.forecast, { durationHours: 2, limit: 1, horizonHours: 24 })[0] ?? null;
  const sensitive =
    profile.household.sensitiveMembers || profile.household.children > 0 || profile.household.seniors > 0;
  const area = profile.home?.areaM2 ?? (profile.home?.rooms ?? 2) * 12;
  const cadr = recommendedCadrM3h(area, profile.home?.ceilingHeightM ?? 2.4, sensitive ? 6 : 5);
  const pm25 = bundle.current.pollutants.find((p) => p.key === 'pm2_5')?.value ?? null;
  const dataMode: DailyBrief['dataMode'] = bundle.sources.some((s) => s.mode === 'mock')
    ? 'mock'
    : bundle.sources.some((s) => s.mode === 'stale')
      ? 'stale'
      : 'live';

  const recommendations: Array<Recommendation & { exposure: number; affordability: number }> = [];

  if (best && best.meanAqi < aqi) {
    const reduction = Math.max(1, Math.min(95, Math.round((1 - best.meanAqi / Math.max(1, aqi)) * 100)));
    recommendations.push(
      baseRecommendation({
        title: `Move outdoor time to ${formatTimeInZone(best.start, tz)}–${formatTimeInZone(best.end, tz)}`,
        action: 'Schedule exercise, errands or a walk inside the cleanest two-hour window in the next 24 hours.',
        why: `The forecast averages AQI ${Math.round(best.meanAqi)} in that window versus ${aqi} now.`,
        when: `${formatTimeInZone(best.start, tz)}–${formatTimeInZone(best.end, tz)} local time`,
        category: 'outdoor',
        cost: { level: 'free', estimate: 'No cost' },
        impact: {
          summary: `Roughly ${reduction}% lower particulate exposure for the same activity, based on the AQI ratio.`,
          exposureReductionPct: reduction,
          confidence: 'medium',
        },
        feasibility: 92,
        preferenceFit: profile.activities.exercise === 'none' ? 40 : 85,
        benefit: 85,
        exposure: 95,
        affordability: 100,
        assumptions: ['AQI is used as a proxy for particulate concentration.', 'Screening estimate, not personal dosimetry.'],
      }),
    );
  }

  recommendations.push(
    baseRecommendation({
      title:
        profile.home?.purifier === 'none'
          ? `Plan clean-air delivery of about ${cadr} m³/h`
          : 'Run the purifier in the room you use most',
      action:
        profile.home?.purifier === 'none'
          ? `Keep windows closed at peak pollution and size a HEPA unit near ${cadr} m³/h for your main room.`
          : 'Run filtration on a high setting in the bedroom before sleep and keep the filter clean.',
      why: `Outdoor PM2.5 is ${pm25 ?? 'unavailable'} µg/m³; indoor concentrations track outdoor levels with a lag.`,
      when: aqi > 100 ? 'Today, especially during peak hours and at night' : 'Tonight and during future pollution episodes',
      category: 'indoor',
      cost: {
        level: profile.home?.purifier === 'none' ? 'medium' : 'free',
        estimate: profile.home?.purifier === 'none' ? '₹8,000–25,000 / $120–350' : 'Electricity only',
      },
      impact: {
        summary: `Correct sizing for ~${Math.round(area)} m² at 5 air changes per hour; houseplants are not a substitute.`,
        confidence: 'medium',
      },
      feasibility: profile.home?.purifier === 'none' ? 55 : 90,
      preferenceFit: 75,
      benefit: 80,
      exposure: 85,
      affordability: profile.home?.purifier === 'none' ? (profile.budget === 'free' ? 25 : 55) : 95,
      assumptions: ['Room is closed while the purifier runs.', 'CADR sizing rule of thumb.'],
    }),
  );

  if (aqi > 100) {
    recommendations.push(
      baseRecommendation({
        title: 'Replace a solo car trip with transit or carpool',
        action: 'For today’s main commute, choose metro, bus or a shared car if the route is practical.',
        why: 'Per-person emissions fall with occupancy and modal shift; exposure inside a filtered cabin is often lower than beside traffic.',
        when: 'During the morning or evening commute',
        category: 'travel',
        cost: { level: 'low', estimate: 'Normal fare, or shared fuel cost' },
        impact: {
          summary: 'CO₂e avoided depends on trip distance and occupancy; calculate the exact route in Smart Travel.',
          confidence: 'medium',
        },
        feasibility: profile.transport.modes.some((m) => ['bus', 'metro', 'carpool'].includes(m)) ? 80 : 45,
        preferenceFit: 70,
        benefit: 65,
        exposure: 60,
        affordability: 80,
        assumptions: ['Assumes a practical transit route exists.', 'No guaranteed exposure reduction is claimed.'],
      }),
    );
  }

  if (profile.home?.smokingIndoors || profile.home?.incenseOrCandles !== 'never') {
    recommendations.push(
      baseRecommendation({
        title: 'Remove indoor combustion today',
        action: profile.home?.smokingIndoors
          ? 'Smoke outdoors, away from windows and doors; do not rely on a purifier for second-hand smoke.'
          : 'Skip incense, candles and mosquito coils indoors, or use them only with strong exhaust.',
        why: 'Combustion indoors adds fine particles at the point of exposure, where filtration helps least.',
        when: 'Today and every day',
        category: 'indoor',
        cost: { level: 'free', estimate: 'No cost' },
        impact: {
          summary: 'Eliminates a direct indoor PM2.5 source; no quantified health claim is made.',
          confidence: 'high',
        },
        feasibility: 85,
        preferenceFit: 55,
        benefit: 70,
        exposure: 80,
        affordability: 100,
        assumptions: ['Behaviour change is feasible for the household.'],
      }),
    );
  }

  const ranked = rankByScore(recommendations).map((item) => ({
    ...item,
    rankExplanation: item.rankExplanation,
  }));

  const headline =
    aqi <= 50
      ? `Air is good in ${bundle.location.name} — normal outdoor activity is reasonable`
      : aqi <= 100
        ? `Air is acceptable in ${bundle.location.name} — sensitive people should pace exertion`
        : aqi <= 200
          ? `Moderate pollution in ${bundle.location.name} — reduce prolonged outdoor exertion`
          : aqi <= 300
            ? `Poor air in ${bundle.location.name} — keep outdoor time short`
            : `Very poor air in ${bundle.location.name} — prioritise indoor protection`;

  const summary = `AQI ${aqi} (${bundle.current.aqi.category}). ${
    best
      ? best.meanAqi < aqi
        ? `Cleanest window: ${formatTimeInZone(best.start, tz)}–${formatTimeInZone(best.end, tz)} (mean AQI ≈ ${Math.round(best.meanAqi)}).`
        : `Lowest forecast window: ${formatTimeInZone(best.start, tz)}–${formatTimeInZone(best.end, tz)} (mean AQI ≈ ${Math.round(best.meanAqi)}), which is not better than current conditions.`
      : 'No clean outdoor window in the next 24 hours.'
  } ${sensitive ? 'Your household includes a sensitive member, so stricter limits apply.' : ''}`;

  return {
    generatedAt: new Date().toISOString(),
    headline,
    summary,
    aqi,
    category: bundle.current.aqi.category,
    categoryColor: bundle.current.aqi.categoryColor,
    dataMode,
    locationName: bundle.location.name,
    bestWindow: best ? { start: best.start, end: best.end, meanAqi: best.meanAqi } : null,
    recommendations: ranked,
    dataGaps: bundle.unavailable,
  };
}
