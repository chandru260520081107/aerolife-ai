import { z } from 'zod';
import type { PlannerItem, Routine } from '@aerolife/shared';
import type { GeminiService } from '../ai/gemini.js';
import type { RoutineRepository } from '../db/repos/routines.js';
import type { ImpactRepository } from '../db/repos/impacts.js';
import type { UserRepository } from '../db/repos/users.js';
import type { EnvironmentService } from './environment.js';
import { loadUserContext, type ContextLocation } from './userContext.js';
import { fallbackPlan, type PlanItemDraft } from '../ai/fallback.js';
import { PLANNER_SCHEMA } from '../ai/schemas.js';
import { PLANNER_SYSTEM, plannerPrompt } from '../ai/prompts.js';
import { aqiAtTime, exposureRiskFromAqi } from '../calculations/forecast.js';
import { todayInZone, zonedDateTimeToIso } from '../lib/time.js';
import { logger } from '../lib/logger.js';
import { notFound } from '../lib/errors.js';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

const aiPlanSchema = z.object({
  summary: z.string().min(10).max(800),
  items: z
    .array(
      z.object({
        startTime: z.string().regex(timePattern),
        endTime: z.string().regex(timePattern),
        activity: z.string().min(2).max(120),
        recommendation: z.string().min(10).max(600),
        rationale: z.string().min(10).max(700),
        category: z.enum(['outdoor', 'indoor', 'travel', 'energy', 'community', 'health']),
        exposureRisk: z.enum(['low', 'moderate', 'high']).optional(),
      }),
    )
    .min(4)
    .max(10),
});

export class PlannerService {
  constructor(
    private readonly deps: {
      environment: EnvironmentService;
      gemini: GeminiService;
      routines: RoutineRepository;
      users: UserRepository;
      impacts: ImpactRepository;
    },
  ) {}

  async generate(
    userId: string,
    location: ContextLocation,
  ): Promise<{ routine: Routine; source: 'gemini' | 'rules'; notice?: string }> {
    const { bundle, profile, ctx } = await loadUserContext(
      { environment: this.deps.environment, users: this.deps.users },
      userId,
      location,
    );
    const date = todayInZone(bundle.location.timezone);
    let items: PlanItemDraft[] = [];
    let summary = '';
    let source: 'gemini' | 'rules' = 'rules';
    let notice: string | undefined;

    if (this.deps.gemini.available) {
      try {
        const result = await this.deps.gemini.generateJson<unknown>({
          system: PLANNER_SYSTEM,
          prompt: plannerPrompt(ctx),
          schema: PLANNER_SCHEMA,
          maxOutputTokens: 2600,
        });
        const parsed = aiPlanSchema.safeParse(result.data);
        if (!parsed.success) {
          throw new Error(`Planner output failed validation: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
        }
        const tz = bundle.location.timezone;
        items = parsed.data.items
          .map((item) => {
            const startTime = zonedDateTimeToIso(date, item.startTime, tz);
            let endTime = zonedDateTimeToIso(date, item.endTime, tz);
            if (new Date(endTime).getTime() <= new Date(startTime).getTime()) {
              endTime = new Date(new Date(startTime).getTime() + 30 * 60_000).toISOString();
            }
            const aqi = aqiAtTime(bundle.forecast, startTime);
            return {
              startTime,
              endTime,
              activity: item.activity,
              recommendation: item.recommendation,
              rationale: item.rationale,
              category: item.category,
              exposureRisk: exposureRiskFromAqi(aqi),
              aqiAtTime: aqi,
            } satisfies PlanItemDraft;
          })
          .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
        summary = parsed.data.summary;
        source = 'gemini';
      } catch (error) {
        logger.warn('planner.ai_fallback', {
          error: error instanceof Error ? error.message : String(error),
        });
        notice = 'Gemini was unavailable or returned invalid JSON; this routine was produced by the deterministic planner.';
      }
    } else {
      notice = 'Gemini is not configured; this routine was produced by the deterministic planner.';
    }

    if (items.length < 4) {
      const fallback = fallbackPlan(ctx, bundle.forecast);
      items = fallback.items;
      summary = fallback.summary;
      source = 'rules';
    }

    const routine = await this.deps.routines.save({
      userId,
      date,
      locationName: bundle.location.name,
      source,
      summary,
      context: {
        aqi: ctx.airQuality.index,
        category: ctx.airQuality.category,
        dataMode: ctx.airQuality.dataMode,
        providers: ctx.airQuality.providers,
        bestWindow: ctx.forecast.bestWindows[0] ?? null,
        dataGaps: ctx.dataGaps,
        generatedAt: new Date().toISOString(),
      },
      items,
    });

    return { routine, source, notice };
  }

  async setItemStatus(
    userId: string,
    routineId: string,
    itemId: string,
    status: PlannerItem['status'],
  ): Promise<Routine> {
    const existing = await this.deps.routines.getById(userId, routineId);
    if (!existing) throw notFound('Routine not found');
    const item = existing.items.find((entry) => entry.id === itemId);
    if (!item) throw notFound('Routine item not found');

    const updated = await this.deps.routines.setItemStatus(userId, routineId, itemId, status);
    if (!updated) throw notFound('Routine item not found');

    if (status === 'completed' && item.status !== 'completed') {
      await this.deps.impacts.insert(userId, {
        kind: 'recommendation',
        label: item.activity,
        occurredOn: existing.date,
        co2eSavedGrams: 0,
        confidence: 'high',
        baseline: { status: item.status },
        recommended: { status: 'completed', routineId, itemId },
        formula: 'Completion count only — no emission saving is claimed for this action.',
        source: 'user-logged',
      });
    }

    return updated;
  }
}
