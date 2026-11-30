import { randomUUID } from 'node:crypto';
import type {
  ActivityPreferences,
  BudgetLevel,
  HouseholdProfile,
  HomeProfile,
  NotificationPreferences,
  Persona,
  TransportPreferences,
  UserProfile,
} from '@aerolife/shared';
import type { Database } from '../index.js';
import { parseJson, toIso } from '../mappers.js';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  persona: Persona;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface ProfileData {
  home: HomeProfile | null;
  household: HouseholdProfile;
  budget: BudgetLevel;
  transport: TransportPreferences;
  activities: ActivityPreferences;
  notifications: NotificationPreferences;
  consent: { storeConversations: boolean; shareAggregateCommunity: boolean };
}

export const DEFAULT_PROFILE: ProfileData = {
  home: null,
  household: { adults: 1, children: 0, seniors: 0, sensitiveMembers: false, notes: '' },
  budget: 'low',
  transport: {
    modes: ['walk', 'bus', 'car_petrol'],
    carOccupancy: 1,
    hasVehicle: true,
    licence: true,
    maxWalkMinutes: 20,
  },
  activities: {
    wakeTime: '06:30',
    workStart: '09:00',
    workEnd: '17:30',
    exercise: 'flexible',
    outdoorMinutes: 30,
    commuteMode: 'bus',
    commuteMinutes: 30,
    outdoorChores: false,
  },
  notifications: {
    enabled: true,
    aqiThreshold: 100,
    forecastAlerts: true,
    betterWindowAlerts: true,
    quietHours: { start: '22:00', end: '06:00' },
  },
  consent: { storeConversations: true, shareAggregateCommunity: true },
};

const USER_COLUMNS = 'id, email, password_hash, display_name, persona, timezone, created_at, updated_at';

function mapUser(row: Record<string, unknown>): UserRow {
  return {
    id: String(row.id),
    email: String(row.email),
    password_hash: String(row.password_hash),
    display_name: String(row.display_name),
    persona: String(row.persona) as Persona,
    timezone: String(row.timezone ?? 'UTC'),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

export function createUserRepository(db: Database) {
  return {
    async create(input: {
      email: string;
      passwordHash: string;
      displayName: string;
      persona: Persona;
      timezone: string;
      profile?: Partial<ProfileData>;
    }): Promise<UserRow> {
      const id = randomUUID();
      const profile = { ...DEFAULT_PROFILE, ...input.profile };
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO users (id, email, password_hash, display_name, persona, timezone)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, input.email.toLowerCase(), input.passwordHash, input.displayName, input.persona, input.timezone],
        );
        await tx.query(
          `INSERT INTO profiles (user_id, home, household, budget, transport, activities, notifications, consent)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            profile.home ? JSON.stringify(profile.home) : null,
            JSON.stringify(profile.household),
            profile.budget,
            JSON.stringify(profile.transport),
            JSON.stringify(profile.activities),
            JSON.stringify(profile.notifications),
            JSON.stringify(profile.consent),
          ],
        );
      });
      const row = await this.findById(id);
      if (!row) throw new Error('User creation failed');
      return row;
    },

    async findById(id: string): Promise<UserRow | null> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 AND deleted_at IS NULL`,
        [id],
      );
      return rows[0] ? mapUser(rows[0]) : null;
    },

    async findByEmail(email: string): Promise<UserRow | null> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL`,
        [email],
      );
      return rows[0] ? mapUser(rows[0]) : null;
    },

    async emailExists(email: string): Promise<boolean> {
      const rows = await db.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM users WHERE lower(email) = lower($1)`,
        [email],
      );
      return Number(rows[0]?.count ?? 0) > 0;
    },

    async getProfile(userId: string): Promise<ProfileData> {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT home, household, budget, transport, activities, notifications, consent FROM profiles WHERE user_id = $1',
        [userId],
      );
      const row = rows[0];
      if (!row) return structuredClone(DEFAULT_PROFILE);
      return {
        home: parseJson<HomeProfile | null>(row.home, null),
        household: parseJson(row.household, DEFAULT_PROFILE.household),
        budget: (row.budget as BudgetLevel) ?? DEFAULT_PROFILE.budget,
        transport: parseJson(row.transport, DEFAULT_PROFILE.transport),
        activities: parseJson(row.activities, DEFAULT_PROFILE.activities),
        notifications: parseJson(row.notifications, DEFAULT_PROFILE.notifications),
        consent: parseJson(row.consent, DEFAULT_PROFILE.consent),
      };
    },

    async updateProfile(userId: string, patch: Partial<ProfileData>): Promise<ProfileData> {
      const current = await this.getProfile(userId);
      const next: ProfileData = { ...current, ...patch };
      await db.query(
        `INSERT INTO profiles (user_id, home, household, budget, transport, activities, notifications, consent, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
         ON CONFLICT (user_id) DO UPDATE SET
           home = EXCLUDED.home,
           household = EXCLUDED.household,
           budget = EXCLUDED.budget,
           transport = EXCLUDED.transport,
           activities = EXCLUDED.activities,
           notifications = EXCLUDED.notifications,
           consent = EXCLUDED.consent,
           updated_at = now()`,
        [
          userId,
          next.home ? JSON.stringify(next.home) : null,
          JSON.stringify(next.household),
          next.budget,
          JSON.stringify(next.transport),
          JSON.stringify(next.activities),
          JSON.stringify(next.notifications),
          JSON.stringify(next.consent),
        ],
      );
      return next;
    },

    async updateBasics(
      userId: string,
      patch: { displayName?: string; persona?: Persona; timezone?: string },
    ): Promise<UserRow | null> {
      await db.query(
        `UPDATE users SET
           display_name = COALESCE($2, display_name),
           persona = COALESCE($3, persona),
           timezone = COALESCE($4, timezone),
           updated_at = now()
         WHERE id = $1 AND deleted_at IS NULL`,
        [userId, patch.displayName ?? null, patch.persona ?? null, patch.timezone ?? null],
      );
      return this.findById(userId);
    },

    async deleteAccount(userId: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          'INSERT INTO audit_events (id, user_id, action, meta) VALUES ($1, $2, $3, $4)',
          [randomUUID(), null, 'account.deleted', JSON.stringify({ userId })],
        );
        await tx.query('DELETE FROM users WHERE id = $1', [userId]);
      });
    },

    async toUserProfile(user: UserRow, profile: ProfileData): Promise<UserProfile> {
      return {
        userId: user.id,
        email: user.email,
        displayName: user.display_name,
        persona: user.persona,
        timezone: user.timezone,
        home: profile.home,
        household: profile.household,
        budget: profile.budget,
        transport: profile.transport,
        activities: profile.activities,
        notifications: profile.notifications,
        consent: profile.consent,
        createdAt: user.created_at,
      };
    },
  };
}

export type UserRepository = ReturnType<typeof createUserRepository>;
