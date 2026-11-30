import {
  recommendedCadrM3h,
  selectVentilationWindow,
  type ForecastPoint,
  type IndoorAssessment,
  type IndoorRecommendation,
  type PlannerItem,
} from '@aerolife/shared';
import { aqiAtTime, exposureRiskFromAqi } from '../calculations/forecast.js';
import type { GuidanceContext } from '../services/context.js';
import { formatTimeInZone, hourInZone, todayInZone, zonedDateTimeToIso } from '../lib/time.js';

export interface PlanItemDraft {
  startTime: string;
  endTime: string;
  activity: string;
  recommendation: string;
  rationale: string;
  category: PlannerItem['category'];
  exposureRisk: PlannerItem['exposureRisk'];
  aqiAtTime: number | null;
}

export interface FallbackPlan {
  summary: string;
  items: PlanItemDraft[];
}

function bandLabel(aqi: number | null): string {
  if (aqi == null) return 'unavailable';
  if (aqi <= 50) return 'good';
  if (aqi <= 100) return 'satisfactory';
  if (aqi <= 200) return 'moderate';
  if (aqi <= 300) return 'poor';
  return 'very poor or worse';
}

function money(ctx: GuidanceContext, inr: [number, number], usd: [number, number]): string {
  const india = (ctx.location.country ?? '').toLowerCase().includes('india');
  return india ? `₹${inr[0].toLocaleString('en-IN')}–${inr[1].toLocaleString('en-IN')}` : `$${usd[0]}–${usd[1]}`;
}

function pm25(ctx: GuidanceContext): number | null {
  return ctx.airQuality.pollutants.find((p) => p.key === 'pm2_5')?.value ?? null;
}

function windowText(ctx: GuidanceContext, start: string, end: string): string {
  return `${formatTimeInZone(start, ctx.timezone)}–${formatTimeInZone(end, ctx.timezone)}`;
}

interface Action {
  title: string;
  why: string;
  when: string;
  cost: string;
  impact: string;
}

function buildActions(ctx: GuidanceContext, question: string): Action[] {
  const aqi = ctx.airQuality.index;
  const best = ctx.forecast.bestWindows[0];
  const lower = question.toLowerCase();
  const wantsTravel = /travel|commute|college|school|office|bus|metro|car|bike|walk|route|journey|transport/.test(lower);
  const wantsExercise = /exercise|walk|run|jog|gym|cycle|yoga|play|sport|morning/.test(lower);
  const wantsIndoor = /indoor|home|house|purifier|ventilat|window|filter|cook|smoke|dust|incense/.test(lower);
  const wantsMask = /mask|n95|kn95|respirator/.test(lower);
  const wantsTomorrow = /tomorrow|next day|future/.test(lower);
  const sensitive =
    ctx.profile.household.sensitiveMembers ||
    ctx.profile.household.children > 0 ||
    ctx.profile.household.seniors > 0;

  const actions: Action[] = [];

  if (aqi > 50) {
    if (best && best.meanAqi < aqi) {
      const reduction = Math.max(1, Math.min(95, Math.round((1 - best.meanAqi / Math.max(1, aqi)) * 100)));
      actions.push({
        title: `Shift outdoor activity to ${windowText(ctx, best.start, best.end)}`,
        why: `The forecast averages about AQI ${Math.round(best.meanAqi)} in that window versus ${aqi} now, so the same activity should mean less inhaled particulate matter.`,
        when: wantsTomorrow ? 'Tomorrow, during the stated window' : 'Today, during the stated window',
        cost: 'No cost',
        impact: `Roughly ${reduction}% lower particulate exposure for the same time outdoors (AQI-ratio screening estimate, not a personal measurement).`,
      });
    } else {
      actions.push({
        title: 'Keep outdoor time short and low-effort',
        why: `No 2-hour forecast window is cleaner than the current AQI of ${aqi} (${ctx.airQuality.category})${best ? `; the lowest 2-hour mean is about ${Math.round(best.meanAqi)}` : ''}.`,
        when: 'Whenever outdoor time is unavoidable',
        cost: 'No cost',
        impact: 'Lower breathing rate reduces the inhaled dose, but does not remove exposure.',
      });
    }
  }

  if (wantsTravel) {
    actions.push({
      title: 'Use enclosed transit, metro or a shared car where practical',
      why: 'A filtered, enclosed cabin typically exposes you to less traffic-related particulate matter than walking or cycling beside the same road, and sharing a car cuts emissions per person.',
      when: 'For the commute, especially during the morning and evening peaks',
      cost: 'Usually no extra cost versus driving alone, or the normal fare',
      impact: 'Per-person CO₂e falls roughly in proportion to vehicle occupancy; use Smart Travel for a route-specific estimate.',
    });
  }

  if (wantsExercise || aqi > 200) {
    actions.push({
      title: aqi > 200 ? 'Move vigorous exercise indoors today' : 'Match exercise intensity to the reading',
      why:
        aqi > 200
          ? `Vigorous activity multiplies the volume of air you breathe, and the current AQI is ${aqi}.`
          : 'Hard effort increases ventilation far more than easy activity.',
      when: 'During the polluted part of the day',
      cost: 'No cost',
      impact:
        'Reducing intensity from vigorous to light can cut inhaled dose by roughly half for the same duration (screening estimate).',
    });
  }

  if (wantsIndoor || !wantsTravel) {
    const area = ctx.profile.home?.areaM2 ?? (ctx.profile.home?.rooms ?? 2) * 12;
    const cadr = recommendedCadrM3h(area, ctx.profile.home?.ceilingHeightM ?? 2.4, sensitive ? 6 : 5);
    actions.push({
      title:
        ctx.profile.home?.purifier === 'none'
          ? 'Keep windows closed at peak hours and plan a purifier'
          : 'Run filtration in the room you use most',
      why: `Outdoor PM2.5 is about ${pm25(ctx) ?? 'unavailable'} µg/m³. Closing windows reduces infiltration, and a correctly sized HEPA unit lowers indoor particle levels.`,
      when: 'Close windows while outdoor AQI is above your alert threshold; run the purifier on high in the bedroom before sleep',
      cost:
        ctx.profile.home?.purifier === 'none'
          ? money(ctx, [8000, 25000], [120, 350])
          : 'Electricity only',
      impact: `A unit rated near ${cadr} m³/h CADR is appropriate for about ${Math.round(area)} m² at 5 air changes per hour (sizing rule of thumb).`,
    });
  }

  if (wantsMask || sensitive) {
    actions.push({
      title: sensitive
        ? 'Apply stricter limits for children, older adults or sensitive members'
        : 'If you must go out, use a well-fitted N95/KN95',
      why: sensitive
        ? 'Children, older adults and people with heart or lung conditions are more vulnerable to the same concentration.'
        : 'A well-fitted respirator can reduce particle intake, but fit and leakage vary and it does not remove all risk.',
      when: 'For unavoidable outdoor exposure',
      cost: money(ctx, [300, 1200], [5, 20]),
      impact: 'Use alongside time-shifting and indoor filtration; a mask is not a substitute for reducing exposure.',
    });
  }

  if (aqi > 100 || ctx.dataGaps.length > 0) {
    actions.push({
      title: 'Verify the live reading before you leave',
      why: `This guidance uses ${ctx.airQuality.dataMode} data from ${ctx.airQuality.providers.join(', ') || 'the configured provider'}.${ctx.dataGaps.length > 0 ? ` Missing fields: ${ctx.dataGaps.slice(0, 4).join(', ')}.` : ''}`,
      when: 'Shortly before outdoor activity',
      cost: 'No cost',
      impact: 'Reduces the chance of acting on an outdated forecast or a stale reading.',
    });
  }

  if (actions.length < 3) {
    actions.push({
      title: 'Protect the indoor air you control',
      why: 'Indoor concentrations track outdoor levels with a lag; reducing infiltration and indoor combustion sources lowers your total exposure.',
      when: 'Today and through the evening',
      cost: 'No cost',
      impact: 'Avoiding incense, candles and indoor smoking removes a direct particle source at the point of exposure.',
    });
  }

  return actions.slice(0, 5);
}

export function fallbackAssistantAnswer(
  question: string,
  ctx: GuidanceContext,
): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  if (ctx.airQuality.dataMode === 'mock') warnings.push('synthetic-data');
  if (ctx.airQuality.dataMode === 'stale') warnings.push('stale-data');
  if (ctx.forecast.summary.points === 0) warnings.push('no-forecast');

  const aqi = ctx.airQuality.index;
  const best = ctx.forecast.bestWindows[0];
  const actions = buildActions(ctx, question);
  const dataLine =
    ctx.airQuality.dataMode === 'mock'
      ? '**Note:** the environmental values below are synthetic demonstration data, not live readings.'
      : ctx.airQuality.dataMode === 'stale'
        ? '**Note:** live refresh failed, so this uses the last successful reading.'
        : '';

  const text = [
    '**What the data shows**',
    `${ctx.location.name}: AQI ${aqi} (${ctx.airQuality.category}, ${ctx.airQuality.standardLabel}), dominated by ${ctx.airQuality.dominantPollutant ?? 'an unavailable pollutant'}. PM2.5 is ${pm25(ctx) ?? 'not available'} µg/m³; wind ${ctx.weather.windSpeedKmh ?? '—'} km/h. ${
      best
        ? best.meanAqi < aqi
          ? `The cleanest 2-hour window in the next 24 hours is ${windowText(ctx, best.start, best.end)} (mean AQI ≈ ${Math.round(best.meanAqi)}).`
          : `The lowest 2-hour forecast mean in the next 24 hours is ${windowText(ctx, best.start, best.end)} (AQI ≈ ${Math.round(best.meanAqi)}), which is not better than current conditions.`
        : 'No reliable clean window is available in the forecast.'
    }`,
    dataLine,
    '',
    '**Recommended actions**',
    ...actions.map(
      (action) =>
        `- **${action.title}** — Why: ${action.why} When: ${action.when} Cost: ${action.cost} Impact: ${action.impact}`,
    ),
    '',
    '**Uncertainty & limits**',
    `These are modelled estimates${ctx.dataGaps.length > 0 ? ` with gaps (${ctx.dataGaps.slice(0, 4).join(', ')})` : ''}; forecasts can shift by tens of AQI points, and street-level concentrations vary. ${
      ctx.profile.household.sensitiveMembers
        ? 'Because your household includes a sensitive member, treat the stricter option as the default. '
        : ''
    }This is general environmental guidance, not medical advice.`,
  ]
    .filter(Boolean)
    .join('\n');

  return { text, warnings };
}

export function fallbackPlan(ctx: GuidanceContext, forecast: ForecastPoint[]): FallbackPlan {
  const tz = ctx.timezone;
  const date = todayInZone(tz, new Date(ctx.generatedAt));
  const at = (time: string) => zonedDateTimeToIso(date, time, tz);
  const { activities, household } = ctx.profile;
  const sensitive = household.sensitiveMembers || household.children > 0 || household.seniors > 0;
  const workStartIso = at(activities.workStart);
  const workEndIso = at(activities.workEnd);
  const commuteMinutes = Math.max(5, Math.min(180, activities.commuteMinutes));
  const departureIso = new Date(new Date(workStartIso).getTime() - commuteMinutes * 60_000).toISOString();
  const returnIso = new Date(new Date(workEndIso).getTime() + commuteMinutes * 60_000).toISOString();
  const aqiAt = (iso: string) => aqiAtTime(forecast, iso);

  const windows = ctx.forecast.bestWindows.filter((window) => {
    const startMs = new Date(window.start).getTime();
    return !(startMs >= new Date(workStartIso).getTime() - 30 * 60_000 && startMs <= new Date(workEndIso).getTime());
  });

  let exerciseWindow = windows[0] ?? null;
  if (activities.exercise === 'morning') {
    exerciseWindow = windows.find((w) => hourInZone(w.start, tz) >= 5 && hourInZone(w.start, tz) <= 10) ?? null;
  } else if (activities.exercise === 'evening') {
    exerciseWindow = windows.find((w) => hourInZone(w.start, tz) >= 16 && hourInZone(w.start, tz) <= 21) ?? null;
  } else if (activities.exercise === 'none') {
    exerciseWindow = null;
  }

  const items: PlanItemDraft[] = [];
  const push = (
    startIso: string,
    endIso: string,
    activity: string,
    category: PlannerItem['category'],
    recommendation: string,
    rationale: string,
  ) => {
    const aqi = aqiAt(startIso);
    items.push({
      startTime: startIso,
      endTime: endIso,
      activity,
      recommendation,
      rationale,
      category,
      exposureRisk: exposureRiskFromAqi(aqi),
      aqiAtTime: aqi,
    });
  };

  const wakeIso = at(activities.wakeTime);
  push(
    wakeIso,
    new Date(new Date(wakeIso).getTime() + 30 * 60_000).toISOString(),
    'Wake up and check the reading',
    'health',
    ctx.airQuality.index > 100
      ? 'Check the live AQI before opening windows; keep them closed if the reading is above your threshold.'
      : 'Open windows briefly for fresh air while outdoor levels are relatively low.',
    `Current AQI is ${ctx.airQuality.index} (${ctx.airQuality.category}). ${ctx.stagnation.explanation}`,
  );

  if (exerciseWindow) {
    push(
      exerciseWindow.start,
      exerciseWindow.end,
      sensitive ? 'Light outdoor activity (sensitive household)' : 'Outdoor exercise',
      'outdoor',
      ctx.airQuality.index > 150
        ? 'Keep intensity light and duration short, or move the session indoors.'
        : 'Use this lower-pollution window and warm up gradually.',
      `Forecast mean AQI in this window is about ${Math.round(exerciseWindow.meanAqi)}; it is the cleanest option that fits your ${activities.exercise} preference.`,
    );
  } else if (activities.exercise !== 'none') {
    const start = at('18:00');
    push(
      start,
      new Date(new Date(start).getTime() + 30 * 60_000).toISOString(),
      'Indoor exercise',
      'health',
      'Choose an indoor session with windows closed and filtration running.',
      `No suitable outdoor window matched your schedule; current AQI ${ctx.airQuality.index} and forecast peak ${ctx.forecast.summary.peakAqi ?? 'unavailable'} favour indoor activity.`,
    );
  }

  push(
    departureIso,
    workStartIso,
    `Commute to ${ctx.profile.persona === 'student' ? 'college' : 'work'}`,
    'travel',
    ctx.airQuality.index > 150
      ? 'Prefer enclosed transit or a shared car; if walking is unavoidable, use a quieter side street away from traffic.'
      : `Your usual ${activities.commuteMode.replace('_', ' ')} is reasonable; keep windows closed in traffic.`,
    `AQI near departure is forecast around ${bandLabel(aqiAt(departureIso))}. Morning traffic adds local NO₂ and PM2.5.`,
  );

  push(
    workStartIso,
    workEndIso,
    ctx.profile.persona === 'student' ? 'College / study' : 'Work',
    'indoor',
    'Keep the workspace ventilated during the cleanest window; avoid opening windows onto a busy road at peak traffic.',
    `Outdoor AQI ranges around ${ctx.forecast.summary.lowAqi ?? '—'}–${ctx.forecast.summary.peakAqi ?? '—'} today; schedule short ventilation breaks accordingly.`,
  );

  const lunchStart = at('12:30');
  const lunchEnd = at('13:15');
  if (
    new Date(lunchStart).getTime() >= new Date(workStartIso).getTime() &&
    new Date(lunchEnd).getTime() <= new Date(workEndIso).getTime()
  ) {
    push(
      lunchStart,
      lunchEnd,
      'Lunch break',
      'indoor',
      'Eat indoors with windows closed if AQI is elevated; postpone a walk to the cleanest window.',
      `Midday AQI is forecast near ${bandLabel(aqiAt(lunchStart))}.`,
    );
  }

  push(
    workEndIso,
    returnIso,
    'Commute home',
    'travel',
    ctx.airQuality.index > 150
      ? 'Use transit or carpool; avoid prolonged waiting beside idling traffic.'
      : 'Normal commute is fine; consider walking part of the route if it avoids main roads.',
    `Evening peak traffic can raise local concentrations. Forecast AQI near departure is ${bandLabel(aqiAt(workEndIso))}.`,
  );

  const evening = at('20:00');
  push(
    evening,
    new Date(new Date(evening).getTime() + 60 * 60_000).toISOString(),
    'Evening at home',
    'indoor',
    ctx.profile.home?.purifier === 'none'
      ? 'Keep windows closed, avoid incense/candles and run the kitchen exhaust if cooking.'
      : 'Run the purifier in the main room and keep windows closed during peak pollution.',
    `Outdoor AQI near this time is ${bandLabel(aqiAt(evening))}. Indoor sources matter more when windows are shut.`,
  );

  const sleep = at('21:30');
  push(
    sleep,
    new Date(new Date(sleep).getTime() + 30 * 60_000).toISOString(),
    'Bedroom air check',
    'health',
    sensitive
      ? 'Run filtration in the bedroom and keep the door closed; check that the filter is clean.'
      : 'Ventilate briefly if outdoor air is cleaner, then close windows for sleep.',
    `Night-time inversions can trap pollution. The forecast low is AQI ${ctx.forecast.summary.lowAqi ?? 'unavailable'}; verify before opening windows.`,
  );

  items.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  const best = ctx.forecast.bestWindows[0];
  const summary = `AQI is ${ctx.airQuality.index} (${ctx.airQuality.category}). ${
    best
      ? best.meanAqi < ctx.airQuality.index
        ? `The cleanest 2-hour window is ${windowText(ctx, best.start, best.end)} (mean AQI ≈ ${Math.round(best.meanAqi)}).`
        : `The lowest 2-hour forecast mean is ${windowText(ctx, best.start, best.end)} (AQI ≈ ${Math.round(best.meanAqi)}), which is not better than current conditions.`
      : 'No clean outdoor window is available in the next 24 hours.'
  } ${
    ctx.airQuality.index > 150
      ? 'Keep vigorous activity indoors and windows closed at peak hours.'
      : 'Normal activity is reasonable with the precautions below.'
  }`;

  return { summary, items: items.slice(0, 10) };
}

function recommendation(
  tier: IndoorRecommendation['tier'],
  title: string,
  action: string,
  why: string,
  costEstimate: string,
  effort: IndoorRecommendation['effort'],
  evidence: string,
  priority: number,
  assumptions: string[] = [],
): IndoorRecommendation {
  return {
    id: `rules-${tier}-${priority}`,
    tier,
    title,
    action,
    why,
    costEstimate,
    effort,
    evidence,
    priority,
    assumptions,
  };
}

export function fallbackIndoor(ctx: GuidanceContext, forecast: ForecastPoint[]): IndoorAssessment {
  const home = ctx.profile.home;
  const sensitive =
    ctx.profile.household.sensitiveMembers ||
    ctx.profile.household.children > 0 ||
    ctx.profile.household.seniors > 0;
  const area = home?.areaM2 ?? Math.max(12, (home?.rooms ?? 2) * 12);
  const height = home?.ceilingHeightM ?? 2.4;
  const cadr = recommendedCadrM3h(area, height, sensitive ? 6 : 5);
  const outdoorPm25 = pm25(ctx);

  const ventilationPoints = forecast
    .filter((p) => p.pm2_5 != null)
    .map((p) => ({ time: p.time, pm25: p.pm2_5 }));
  const best = selectVentilationWindow(ventilationPoints, {
    now: new Date(ctx.generatedAt),
    maxOutdoorPm25: Math.min(35, Math.max(15, (outdoorPm25 ?? 60) * 0.6)),
    horizonHours: 24,
  });

  const recommendations: IndoorRecommendation[] = [];

  recommendations.push(
    recommendation(
      'free',
      best ? 'Ventilate during the cleanest window' : 'Keep windows closed while outdoor PM2.5 is elevated',
      best
        ? `Open windows for about an hour around ${windowText(ctx, best.start, best.end)} to flush accumulated CO₂ and VOCs.`
        : 'Keep windows and external doors closed; rely on filtration and source control until outdoor PM2.5 falls.',
      best
        ? `Outdoor PM2.5 is forecast to average about ${best.outdoorPm25} µg/m³ in that window, the lowest in the next 24 hours.`
        : `Outdoor PM2.5 is around ${outdoorPm25 ?? 'unavailable'} µg/m³ and no window below the ventilation threshold is forecast.`,
      'No cost',
      'low',
      'WHO global air quality guidelines (2021): ventilation timing should follow outdoor PM2.5.',
      1,
      ['Window selection uses the hourly forecast, not an indoor sensor.'],
    ),
  );

  recommendations.push(
    recommendation(
      'free',
      'Control indoor combustion at the source',
      home?.smokingIndoors
        ? 'Smoke outdoors, away from open windows and doors. Do not rely on a purifier to clear second-hand smoke.'
        : home?.incenseOrCandles === 'never'
          ? 'Keep combustion sources out of the home; avoid burning waste or coal indoors.'
          : 'Stop or sharply reduce incense, candles and mosquito coils; they add fine particles directly to the air you breathe.',
      'Combustion inside the home creates PM2.5 at the point of exposure, where outdoor filtration cannot help much.',
      'No cost',
      'low',
      'WHO household air pollution guidance; US EPA indoor particulate matter guidance.',
      2,
      ['Behaviour change is assumed to be feasible for the household.'],
    ),
  );

  if (home?.cookingFuel && ['biomass', 'mixed', 'lpg', 'natural-gas'].includes(home.cookingFuel)) {
    recommendations.push(
      recommendation(
        'free',
        'Use the kitchen exhaust every time you cook',
        'Turn on the exhaust hood or open a kitchen window slightly while cooking, and keep the fan running for 10 minutes afterwards.',
        'Cooking produces fine particles and NO₂; local exhaust removes them before they spread through the home.',
        'No cost',
        'low',
        'US EPA indoor air guidance on cooking ventilation.',
        3,
      ),
    );
  }

  recommendations.push(
    recommendation(
      'low',
      'Cut dust reservoirs with wet cleaning',
      'Wet-wipe surfaces weekly and use a vacuum with a HEPA filter rather than dry sweeping.',
      'Settled dust becomes airborne with activity; wet methods remove it instead of resuspending it.',
      money(ctx, [500, 3000], [10, 60]),
      'medium',
      'US EPA indoor particulate matter guidance.',
      4,
    ),
  );

  if (home?.dampOrMould) {
    recommendations.push(
      recommendation(
        'low',
        'Fix damp and mould sources',
        'Find and repair leaks, ventilate bathrooms after showers, and clean visible mould with appropriate protection.',
        'Moisture supports mould growth and can worsen indoor air quality independently of outdoor pollution.',
        money(ctx, [500, 5000], [10, 100]),
        'medium',
        'WHO indoor air quality guidelines on dampness and mould.',
        2,
      ),
    );
  }

  if (!home || home.purifier === 'none') {
    recommendations.push(
      recommendation(
        'medium',
        `Choose a purifier rated at least ${cadr} m³/h CADR`,
        `For about ${Math.round(area)} m² at ${sensitive ? 6 : 5} air changes per hour, look for a HEPA H13 unit rated near ${cadr} m³/h on a usable speed. Place it where people spend most time, especially the bedroom.`,
        'A correctly sized HEPA unit reduces indoor particle concentrations; an undersized unit will not keep up in the room you occupy.',
        money(ctx, [8000, 25000], [120, 350]),
        'low',
        'US EPA Guide to Air Cleaners in the Home; CADR sizing rule (volume × air changes per hour).',
        5,
        [
          'Assumes a closed room and a unit operated on medium/high.',
          'Houseplants are not a substitute for filtration.',
        ],
      ),
    );
  } else {
    recommendations.push(
      recommendation(
        'low',
        'Maintain the purifier you already own',
        'Run it on high in the bedroom for an hour before sleep, clean the pre-filter monthly and replace the HEPA filter at the manufacturer interval (typically 6–12 months).',
        'A loaded filter reduces airflow and clean-air delivery, so performance drops even though the unit still runs.',
        money(ctx, [1500, 4000], [25, 70]),
        'low',
        'US EPA air cleaner maintenance guidance.',
        5,
      ),
    );
  }

  recommendations.push(
    recommendation(
      'long-term',
      'Reduce long-term indoor sources and monitor',
      home?.cookingFuel === 'biomass'
        ? 'Plan a transition to electric or LPG cooking, and consider mechanical ventilation with filtration.'
        : 'Consider a mechanical ventilation system with filtration for the rooms you use most, and an indoor PM2.5 monitor to verify improvement.',
      'Source replacement and continuous ventilation address exposure at its origin; a monitor turns assumptions into measured feedback.',
      money(ctx, [8000, 30000], [100, 500]),
      'high',
      'WHO indoor air quality guidelines; US EPA indoor air quality resources.',
      6,
      ['Capital cost and installation feasibility vary by building.'],
    ),
  );

  const summary = `For a ${home?.rooms ?? 2}-room home${home?.areaM2 ? ` of about ${home.areaM2} m²` : ''}, aim for roughly ${cadr} m³/h of clean-air delivery in the main room. ${
    best
      ? `The best ventilation window is ${windowText(ctx, best.start, best.end)}.`
      : 'No safe ventilation window is forecast, so keep windows closed and prioritise filtration and source control.'
  }`;

  return {
    source: 'rules',
    summary,
    estimatedCadrM3h: home?.purifier === 'none' ? 0 : null,
    recommendedCadrM3h: cadr,
    ventilation: {
      bestWindow: best ? { start: best.start, end: best.end, outdoorPm25: best.outdoorPm25 } : null,
      advice: best
        ? `Open windows for about an hour from ${windowText(ctx, best.start, best.end)}.`
        : 'Keep windows closed while outdoor PM2.5 is elevated; ventilate when the forecast improves.',
    },
    recommendations: recommendations
      .sort((a, b) => a.priority - b.priority)
      .map((rec, index) => ({ ...rec, priority: index + 1 })),
    limitations: [
      'No indoor sensor readings were provided; indoor concentrations are inferred from outdoor data and home characteristics.',
      'Cost ranges are indicative and vary by country, brand and installation.',
      'A purifier reduces particles but is not a substitute for source control or medical advice.',
    ],
  };
}
