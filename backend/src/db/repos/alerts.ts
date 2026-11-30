import { randomUUID } from 'node:crypto';
import type { Alert } from '@aerolife/shared';
import type { Database } from '../index.js';
import { parseJson, toIso } from '../mappers.js';

export interface NewAlert {
  kind: Alert['kind'];
  severity: Alert['severity'];
  title: string;
  body: string;
  payload: Record<string, unknown>;
  dedupeKey: string;
}

function mapAlert(row: Record<string, unknown>): Alert {
  return {
    id: String(row.id),
    kind: String(row.kind) as Alert['kind'],
    severity: String(row.severity) as Alert['severity'],
    title: String(row.title),
    body: String(row.body),
    payload: parseJson<Record<string, unknown>>(row.payload, {}),
    createdAt: toIso(row.created_at),
    readAt: row.read_at ? toIso(row.read_at) : null,
  };
}

export function createAlertRepository(db: Database) {
  return {
    async upsertMany(userId: string, alerts: NewAlert[]): Promise<Alert[]> {
      const created: Alert[] = [];
      for (const alert of alerts) {
        const rows = await db.query<Record<string, unknown>>(
          `INSERT INTO alerts (id, user_id, kind, severity, title, body, payload, dedupe_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (user_id, dedupe_key) DO NOTHING
           RETURNING *`,
          [
            randomUUID(),
            userId,
            alert.kind,
            alert.severity,
            alert.title,
            alert.body,
            JSON.stringify(alert.payload),
            alert.dedupeKey,
          ],
        );
        if (rows[0]) created.push(mapAlert(rows[0]));
      }
      return created;
    },

    async list(userId: string, limit = 30, unreadOnly = false): Promise<Alert[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT * FROM alerts WHERE user_id = $1 ${unreadOnly ? 'AND read_at IS NULL' : ''}
         ORDER BY created_at DESC LIMIT $2`,
        [userId, Math.min(100, Math.max(1, limit))],
      );
      return rows.map(mapAlert);
    },

    async unreadCount(userId: string): Promise<number> {
      const rows = await db.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM alerts WHERE user_id = $1 AND read_at IS NULL',
        [userId],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async markRead(userId: string, id: string): Promise<boolean> {
      const rows = await db.query<{ id: string }>(
        'UPDATE alerts SET read_at = now() WHERE id = $1 AND user_id = $2 RETURNING id',
        [id, userId],
      );
      return rows.length > 0;
    },

    async markAllRead(userId: string): Promise<number> {
      const rows = await db.query<{ id: string }>(
        'UPDATE alerts SET read_at = now() WHERE user_id = $1 AND read_at IS NULL RETURNING id',
        [userId],
      );
      return rows.length;
    },
  };
}

export type AlertRepository = ReturnType<typeof createAlertRepository>;
