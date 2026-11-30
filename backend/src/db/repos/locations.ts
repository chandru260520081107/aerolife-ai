import { randomUUID } from 'node:crypto';
import type { Database } from '../index.js';
import { toIso } from '../mappers.js';

export interface LocationRow {
  id: string;
  label: string;
  name: string;
  admin1: string | null;
  country: string | null;
  countryCode: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
  isPrimary: boolean;
  createdAt: string;
}

function mapLocation(row: Record<string, unknown>): LocationRow {
  return {
    id: String(row.id),
    label: String(row.label),
    name: String(row.name),
    admin1: (row.admin1 as string | null) ?? null,
    country: (row.country as string | null) ?? null,
    countryCode: (row.country_code as string | null) ?? null,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    timezone: String(row.timezone ?? 'UTC'),
    isPrimary: Boolean(row.is_primary),
    createdAt: toIso(row.created_at),
  };
}

export interface NewLocation {
  label: string;
  name: string;
  admin1?: string | null;
  country?: string | null;
  countryCode?: string | null;
  latitude: number;
  longitude: number;
  timezone?: string;
  isPrimary?: boolean;
}

export function createLocationRepository(db: Database) {
  return {
    async list(userId: string): Promise<LocationRow[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT * FROM locations WHERE user_id = $1 ORDER BY is_primary DESC, created_at ASC`,
        [userId],
      );
      return rows.map(mapLocation);
    },

    async getPrimary(userId: string): Promise<LocationRow | null> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT * FROM locations WHERE user_id = $1 ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
        [userId],
      );
      return rows[0] ? mapLocation(rows[0]) : null;
    },

    async get(userId: string, id: string): Promise<LocationRow | null> {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM locations WHERE user_id = $1 AND id = $2',
        [userId, id],
      );
      return rows[0] ? mapLocation(rows[0]) : null;
    },

    async create(userId: string, input: NewLocation): Promise<LocationRow> {
      const id = randomUUID();
      const countRows = await db.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM locations WHERE user_id = $1',
        [userId],
      );
      const isFirst = Number(countRows[0]?.count ?? 0) === 0;
      const makePrimary = input.isPrimary === true || isFirst;
      await db.transaction(async (tx) => {
        if (makePrimary) {
          await tx.query('UPDATE locations SET is_primary = false WHERE user_id = $1', [userId]);
        }
        await tx.query(
          `INSERT INTO locations
             (id, user_id, label, name, admin1, country, country_code, latitude, longitude, timezone, is_primary)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            id,
            userId,
            input.label,
            input.name,
            input.admin1 ?? null,
            input.country ?? null,
            input.countryCode ?? null,
            input.latitude,
            input.longitude,
            input.timezone ?? 'UTC',
            makePrimary,
          ],
        );
      });
      const created = await this.get(userId, id);
      if (!created) throw new Error('Location creation failed');
      return created;
    },

    async setPrimary(userId: string, id: string): Promise<LocationRow | null> {
      await db.transaction(async (tx) => {
        await tx.query('UPDATE locations SET is_primary = false WHERE user_id = $1', [userId]);
        await tx.query('UPDATE locations SET is_primary = true WHERE user_id = $1 AND id = $2', [
          userId,
          id,
        ]);
      });
      return this.get(userId, id);
    },

    async remove(userId: string, id: string): Promise<boolean> {
      const rows = await db.query<{ id: string }>(
        'DELETE FROM locations WHERE user_id = $1 AND id = $2 RETURNING id',
        [userId, id],
      );
      return rows.length > 0;
    },
  };
}

export type LocationRepository = ReturnType<typeof createLocationRepository>;
