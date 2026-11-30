import type { Database } from '../index.js';

export interface UsageRow {
  requests: number;
  inputTokens: number;
  outputTokens: number;
}

export function createUsageRepository(db: Database) {
  return {
    async get(userId: string, day: string): Promise<UsageRow> {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT requests, input_tokens, output_tokens FROM ai_usage WHERE user_id = $1 AND day = $2',
        [userId, day],
      );
      const row = rows[0];
      return {
        requests: Number(row?.requests ?? 0),
        inputTokens: Number(row?.input_tokens ?? 0),
        outputTokens: Number(row?.output_tokens ?? 0),
      };
    },

    async increment(
      userId: string,
      day: string,
      usage: { requests?: number; inputTokens?: number; outputTokens?: number } = {},
    ): Promise<UsageRow> {
      const rows = await db.query<Record<string, unknown>>(
        `INSERT INTO ai_usage (user_id, day, requests, input_tokens, output_tokens)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, day) DO UPDATE SET
           requests = ai_usage.requests + EXCLUDED.requests,
           input_tokens = ai_usage.input_tokens + EXCLUDED.input_tokens,
           output_tokens = ai_usage.output_tokens + EXCLUDED.output_tokens
         RETURNING requests, input_tokens, output_tokens`,
        [
          userId,
          day,
          usage.requests ?? 1,
          usage.inputTokens ?? 0,
          usage.outputTokens ?? 0,
        ],
      );
      return {
        requests: Number(rows[0]?.requests ?? 0),
        inputTokens: Number(rows[0]?.input_tokens ?? 0),
        outputTokens: Number(rows[0]?.output_tokens ?? 0),
      };
    },
  };
}

export type UsageRepository = ReturnType<typeof createUsageRepository>;
