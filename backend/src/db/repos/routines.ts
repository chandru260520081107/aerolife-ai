import { randomUUID } from 'node:crypto';
import type { PlannerItem, Routine } from '@aerolife/shared';
import type { Database } from '../index.js';
import { parseJson, toIso } from '../mappers.js';

interface ItemInput {
  startTime: string;
  endTime: string;
  activity: string;
  recommendation: string;
  rationale: string;
  category: PlannerItem['category'];
  exposureRisk: PlannerItem['exposureRisk'];
  aqiAtTime: number | null;
}

function mapRoutine(row: Record<string, unknown>, items: Record<string, unknown>[]): Routine {
  const mappedItems: PlannerItem[] = items.map((item) => ({
    id: String(item.id),
    startTime: String(item.start_time),
    endTime: String(item.end_time),
    activity: String(item.activity),
    recommendation: String(item.recommendation),
    rationale: String(item.rationale ?? ''),
    category: String(item.category) as PlannerItem['category'],
    exposureRisk: String(item.exposure_risk) as PlannerItem['exposureRisk'],
    aqiAtTime: item.aqi_at_time == null ? null : Number(item.aqi_at_time),
    status: String(item.status) as PlannerItem['status'],
    completedAt: item.completed_at ? toIso(item.completed_at) : null,
  }));
  const completed = mappedItems.filter((i) => i.status === 'completed').length;
  const skipped = mappedItems.filter((i) => i.status === 'skipped').length;
  const total = mappedItems.length;
  return {
    id: String(row.id),
    date: String(row.date),
    source: String(row.source) as Routine['source'],
    createdAt: toIso(row.created_at),
    locationName: String(row.location_name ?? ''),
    items: mappedItems,
    summary: String(row.summary ?? ''),
    adherence: {
      completed,
      skipped,
      planned: total - completed - skipped,
      pct: total === 0 ? 0 : Math.round((completed / total) * 100),
    },
  };
}

export function createRoutineRepository(db: Database) {
  return {
    async save(input: {
      userId: string;
      date: string;
      locationName: string;
      source: Routine['source'];
      summary: string;
      context: Record<string, unknown>;
      items: ItemInput[];
    }): Promise<Routine> {
      const id = randomUUID();
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO routines (id, user_id, date, location_name, source, summary, context)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            id,
            input.userId,
            input.date,
            input.locationName,
            input.source,
            input.summary,
            JSON.stringify(input.context),
          ],
        );
        for (const [index, item] of input.items.entries()) {
          await tx.query(
            `INSERT INTO routine_items
               (id, routine_id, position, start_time, end_time, activity, recommendation, rationale,
                category, exposure_risk, aqi_at_time, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'planned')`,
            [
              randomUUID(),
              id,
              index,
              item.startTime,
              item.endTime,
              item.activity,
              item.recommendation,
              item.rationale,
              item.category,
              item.exposureRisk,
              item.aqiAtTime,
            ],
          );
        }
      });
      const routine = await this.getById(input.userId, id);
      if (!routine) throw new Error('Routine save failed');
      return routine;
    },

    async getById(userId: string, id: string): Promise<Routine | null> {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM routines WHERE id = $1 AND user_id = $2',
        [id, userId],
      );
      if (!rows[0]) return null;
      const items = await db.query<Record<string, unknown>>(
        'SELECT * FROM routine_items WHERE routine_id = $1 ORDER BY position ASC',
        [id],
      );
      return mapRoutine(rows[0], items);
    },

    async getLatest(userId: string, date?: string): Promise<Routine | null> {
      const rows = date
        ? await db.query<Record<string, unknown>>(
            `SELECT * FROM routines WHERE user_id = $1 AND date = $2
             ORDER BY created_at DESC LIMIT 1`,
            [userId, date],
          )
        : await db.query<Record<string, unknown>>(
            'SELECT * FROM routines WHERE user_id = $1 ORDER BY date DESC, created_at DESC LIMIT 1',
            [userId],
          );
      if (!rows[0]) return null;
      const items = await db.query<Record<string, unknown>>(
        'SELECT * FROM routine_items WHERE routine_id = $1 ORDER BY position ASC',
        [String(rows[0].id)],
      );
      return mapRoutine(rows[0], items);
    },

    async list(userId: string, limit = 14): Promise<Routine[]> {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM routines WHERE user_id = $1 ORDER BY date DESC, created_at DESC LIMIT $2',
        [userId, Math.min(60, Math.max(1, limit))],
      );
      const result: Routine[] = [];
      for (const row of rows) {
        const items = await db.query<Record<string, unknown>>(
          'SELECT * FROM routine_items WHERE routine_id = $1 ORDER BY position ASC',
          [String(row.id)],
        );
        result.push(mapRoutine(row, items));
      }
      return result;
    },

    async setItemStatus(
      userId: string,
      routineId: string,
      itemId: string,
      status: PlannerItem['status'],
    ): Promise<Routine | null> {
      const rows = await db.query<{ id: string }>(
        `UPDATE routine_items ri
         SET status = $3,
             completed_at = CASE WHEN $3 IN ('completed', 'skipped') THEN now() ELSE NULL END
         FROM routines r
         WHERE ri.routine_id = r.id AND r.id = $1 AND r.user_id = $2 AND ri.id = $4
         RETURNING ri.id`,
        [routineId, userId, status, itemId],
      );
      if (rows.length === 0) return null;
      return this.getById(userId, routineId);
    },

    async context(userId: string, routineId: string): Promise<Record<string, unknown>> {
      const rows = await db.query<{ context: unknown }>(
        'SELECT context FROM routines WHERE id = $1 AND user_id = $2',
        [routineId, userId],
      );
      return parseJson<Record<string, unknown>>(rows[0]?.context, {});
    },
  };
}

export type RoutineRepository = ReturnType<typeof createRoutineRepository>;
