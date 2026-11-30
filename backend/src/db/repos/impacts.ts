import { randomUUID } from 'node:crypto';
import type { ImpactRecord } from '@aerolife/shared';
import type { Database } from '../index.js';
import { parseJson, toIso } from '../mappers.js';

export interface NewImpactRecord {
  kind: ImpactRecord['kind'];
  label: string;
  occurredOn: string;
  co2eSavedGrams: number;
  confidence: ImpactRecord['confidence'];
  baseline: Record<string, unknown>;
  recommended: Record<string, unknown>;
  formula: string;
  source: ImpactRecord['source'];
}

function mapRecord(row: Record<string, unknown>): ImpactRecord {
  return {
    id: String(row.id),
    kind: String(row.kind) as ImpactRecord['kind'],
    label: String(row.label),
    occurredOn: String(row.occurred_on),
    co2eSavedGrams: Number(row.co2e_saved_grams ?? 0),
    confidence: String(row.confidence) as ImpactRecord['confidence'],
    baseline: parseJson<Record<string, unknown>>(row.baseline, {}),
    recommended: parseJson<Record<string, unknown>>(row.recommended, {}),
    formula: String(row.formula ?? ''),
    source: String(row.source) as ImpactRecord['source'],
    createdAt: toIso(row.created_at),
  };
}

export function createImpactRepository(db: Database) {
  return {
    async insert(userId: string, input: NewImpactRecord): Promise<ImpactRecord> {
      const id = randomUUID();
      await db.query(
        `INSERT INTO impact_records
           (id, user_id, kind, label, occurred_on, co2e_saved_grams, confidence, baseline, recommended, formula, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          id,
          userId,
          input.kind,
          input.label,
          input.occurredOn,
          Math.max(0, Math.round(input.co2eSavedGrams * 1000) / 1000),
          input.confidence,
          JSON.stringify(input.baseline),
          JSON.stringify(input.recommended),
          input.formula,
          input.source,
        ],
      );
      return { id, ...input, createdAt: new Date().toISOString() };
    },

    async list(userId: string, from: string, to: string, limit = 500): Promise<ImpactRecord[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT * FROM impact_records
         WHERE user_id = $1 AND occurred_on >= $2 AND occurred_on <= $3
         ORDER BY occurred_on DESC, created_at DESC LIMIT $4`,
        [userId, from, to, Math.min(2000, Math.max(1, limit))],
      );
      return rows.map(mapRecord);
    },

    async recent(userId: string, limit = 10): Promise<ImpactRecord[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT * FROM impact_records WHERE user_id = $1
         ORDER BY occurred_on DESC, created_at DESC LIMIT $2`,
        [userId, Math.min(100, Math.max(1, limit))],
      );
      return rows.map(mapRecord);
    },

    async total(userId: string): Promise<{ count: number; grams: number }> {
      const rows = await db.query<{ count: string; grams: string }>(
        `SELECT count(*)::text AS count, COALESCE(sum(co2e_saved_grams), 0)::text AS grams
         FROM impact_records WHERE user_id = $1`,
        [userId],
      );
      return { count: Number(rows[0]?.count ?? 0), grams: Number(rows[0]?.grams ?? 0) };
    },
  };
}

export type ImpactRepository = ReturnType<typeof createImpactRepository>;
