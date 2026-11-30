import { randomBytes, randomUUID } from 'node:crypto';
import type { Challenge, CommunitySummary } from '@aerolife/shared';
import type { Database } from '../index.js';
import { toIso } from '../mappers.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function inviteCode(): string {
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'community'
  );
}

function mapCommunity(row: Record<string, unknown>): CommunitySummary {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    city: (row.city as string | null) ?? null,
    description: String(row.description ?? ''),
    memberCount: Number(row.member_count ?? 0),
    totalCo2eSavedKg: Math.round(Number(row.total_co2e_kg ?? 0) * 10) / 10,
    activeChallenges: Number(row.active_challenges ?? 0),
    joined: Boolean(row.joined),
    role: (row.role as 'member' | 'organizer' | null) ?? null,
  };
}

function mapChallenge(row: Record<string, unknown>): Challenge {
  const target = Number(row.target_value ?? 0);
  const total = Number(row.total_contribution ?? 0);
  return {
    id: String(row.id),
    communityId: String(row.community_id),
    title: String(row.title),
    description: String(row.description ?? ''),
    metric: String(row.metric) as Challenge['metric'],
    targetValue: target,
    unit: String(row.unit),
    startsOn: String(row.starts_on),
    endsOn: String(row.ends_on),
    participantCount: Number(row.participant_count ?? 0),
    totalContribution: Math.round(total * 100) / 100,
    joined: Boolean(row.joined),
    myContribution: Math.round(Number(row.my_contribution ?? 0) * 100) / 100,
    progressPct: target > 0 ? Math.min(100, Math.round((total / target) * 1000) / 10) : 0,
    createdByMe: Boolean(row.created_by_me),
  };
}

export function createCommunityRepository(db: Database) {
  return {
    async list(userId: string, limit = 30): Promise<CommunitySummary[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT c.id, c.name, c.slug, c.city, c.description,
           (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS member_count,
           (SELECT COALESCE(sum(cp.contribution), 0)
              FROM challenge_participants cp
              JOIN challenges ch ON ch.id = cp.challenge_id
             WHERE ch.community_id = c.id AND ch.metric = 'co2e_kg') AS total_co2e_kg,
           (SELECT count(*)::int FROM challenges ch2
             WHERE ch2.community_id = c.id AND ch2.ends_on >= $2) AS active_challenges,
           EXISTS(SELECT 1 FROM community_members cm2
                  WHERE cm2.community_id = c.id AND cm2.user_id = $1) AS joined,
           (SELECT cm3.role FROM community_members cm3
             WHERE cm3.community_id = c.id AND cm3.user_id = $1) AS role
         FROM communities c
         ORDER BY member_count DESC, c.created_at DESC
         LIMIT $3`,
        [userId, new Date().toISOString().slice(0, 10), Math.min(100, Math.max(1, limit))],
      );
      return rows.map(mapCommunity);
    },

    async get(userId: string, id: string): Promise<CommunitySummary | null> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT c.id, c.name, c.slug, c.city, c.description,
           (SELECT count(*)::int FROM community_members cm WHERE cm.community_id = c.id) AS member_count,
           (SELECT COALESCE(sum(cp.contribution), 0)
              FROM challenge_participants cp
              JOIN challenges ch ON ch.id = cp.challenge_id
             WHERE ch.community_id = c.id AND ch.metric = 'co2e_kg') AS total_co2e_kg,
           (SELECT count(*)::int FROM challenges ch2
             WHERE ch2.community_id = c.id AND ch2.ends_on >= $3) AS active_challenges,
           EXISTS(SELECT 1 FROM community_members cm2
                  WHERE cm2.community_id = c.id AND cm2.user_id = $1) AS joined,
           (SELECT cm3.role FROM community_members cm3
             WHERE cm3.community_id = c.id AND cm3.user_id = $1) AS role
         FROM communities c WHERE c.id = $2`,
        [userId, id, new Date().toISOString().slice(0, 10)],
      );
      return rows[0] ? mapCommunity(rows[0]) : null;
    },

    async create(
      userId: string,
      input: { name: string; city: string | null; description: string },
    ): Promise<CommunitySummary> {
      const id = randomUUID();
      const slug = `${slugify(input.name)}-${randomBytes(3).toString('hex')}`;
      const code = inviteCode();
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO communities (id, name, slug, city, description, invite_code, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, input.name, slug, input.city, input.description, code, userId],
        );
        await tx.query(
          `INSERT INTO community_members (community_id, user_id, role) VALUES ($1, $2, 'organizer')`,
          [id, userId],
        );
      });
      const created = await this.get(userId, id);
      if (!created) throw new Error('Community creation failed');
      return created;
    },

    async inviteCodeFor(userId: string, communityId: string): Promise<string | null> {
      const rows = await db.query<{ invite_code: string }>(
        `SELECT c.invite_code FROM communities c
         JOIN community_members cm ON cm.community_id = c.id
         WHERE c.id = $1 AND cm.user_id = $2 AND cm.role = 'organizer'`,
        [communityId, userId],
      );
      return rows[0]?.invite_code ?? null;
    },

    async joinByCode(userId: string, code: string): Promise<CommunitySummary | null> {
      const rows = await db.query<{ id: string }>(
        'SELECT id FROM communities WHERE upper(invite_code) = upper($1)',
        [code],
      );
      const communityId = rows[0]?.id;
      if (!communityId) return null;
      await db.query(
        `INSERT INTO community_members (community_id, user_id, role)
         VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
        [communityId, userId],
      );
      return this.get(userId, communityId);
    },

    async join(userId: string, communityId: string): Promise<CommunitySummary | null> {
      const exists = await db.query<{ id: string }>('SELECT id FROM communities WHERE id = $1', [
        communityId,
      ]);
      if (!exists[0]) return null;
      await db.query(
        `INSERT INTO community_members (community_id, user_id, role)
         VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
        [communityId, userId],
      );
      return this.get(userId, communityId);
    },

    async leave(userId: string, communityId: string): Promise<boolean> {
      const rows = await db.query<{ community_id: string }>(
        'DELETE FROM community_members WHERE community_id = $1 AND user_id = $2 RETURNING community_id',
        [communityId, userId],
      );
      return rows.length > 0;
    },

    async role(userId: string, communityId: string): Promise<'member' | 'organizer' | null> {
      const rows = await db.query<{ role: string }>(
        'SELECT role FROM community_members WHERE community_id = $1 AND user_id = $2',
        [communityId, userId],
      );
      return (rows[0]?.role as 'member' | 'organizer' | undefined) ?? null;
    },

    async challenges(userId: string, communityId: string): Promise<Challenge[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT ch.*,
           (SELECT count(*)::int FROM challenge_participants cp WHERE cp.challenge_id = ch.id) AS participant_count,
           (SELECT COALESCE(sum(cp.contribution), 0) FROM challenge_participants cp
             WHERE cp.challenge_id = ch.id) AS total_contribution,
           EXISTS(SELECT 1 FROM challenge_participants cp2
                  WHERE cp2.challenge_id = ch.id AND cp2.user_id = $1) AS joined,
           COALESCE((SELECT cp3.contribution FROM challenge_participants cp3
                     WHERE cp3.challenge_id = ch.id AND cp3.user_id = $1), 0) AS my_contribution,
           (ch.created_by = $1) AS created_by_me
         FROM challenges ch
         WHERE ch.community_id = $2
         ORDER BY ch.ends_on DESC, ch.created_at DESC`,
        [userId, communityId],
      );
      return rows.map(mapChallenge);
    },

    async createChallenge(
      userId: string,
      communityId: string,
      input: {
        title: string;
        description: string;
        metric: Challenge['metric'];
        targetValue: number;
        unit: string;
        startsOn: string;
        endsOn: string;
      },
    ): Promise<Challenge> {
      const id = randomUUID();
      await db.query(
        `INSERT INTO challenges
           (id, community_id, title, description, metric, target_value, unit, starts_on, ends_on, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          id,
          communityId,
          input.title,
          input.description,
          input.metric,
          input.targetValue,
          input.unit,
          input.startsOn,
          input.endsOn,
          userId,
        ],
      );
      const rows = await this.challenges(userId, communityId);
      const created = rows.find((challenge) => challenge.id === id);
      if (!created) throw new Error('Challenge creation failed');
      return created;
    },

    async joinChallenge(userId: string, challengeId: string): Promise<boolean> {
      const rows = await db.query<{ id: string }>(
        `INSERT INTO challenge_participants (challenge_id, user_id)
         SELECT $1, $2 FROM challenges ch
         JOIN community_members cm ON cm.community_id = ch.community_id AND cm.user_id = $2
         WHERE ch.id = $1
         ON CONFLICT DO NOTHING
         RETURNING challenge_id AS id`,
        [challengeId, userId],
      );
      if (rows.length > 0) return true;
      const existing = await db.query<{ challenge_id: string }>(
        'SELECT challenge_id FROM challenge_participants WHERE challenge_id = $1 AND user_id = $2',
        [challengeId, userId],
      );
      return existing.length > 0;
    },

    async contribute(
      userId: string,
      challengeId: string,
      amount: number,
      note: string,
    ): Promise<{ challenge: Challenge; contributionId: string } | null> {
      const participant = await db.query<{ contribution: number }>(
        'SELECT contribution FROM challenge_participants WHERE challenge_id = $1 AND user_id = $2',
        [challengeId, userId],
      );
      if (!participant[0]) return null;
      const contributionId = randomUUID();
      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE challenge_participants SET contribution = contribution + $3
           WHERE challenge_id = $1 AND user_id = $2`,
          [challengeId, userId, amount],
        );
        await tx.query(
          `INSERT INTO contributions (id, challenge_id, user_id, amount, unit, note)
           SELECT $1, $2, $3, $4, ch.unit, $5 FROM challenges ch WHERE ch.id = $2`,
          [contributionId, challengeId, userId, amount, note],
        );
      });
      const rows = await db.query<Record<string, unknown>>(
        `SELECT ch.*,
           (SELECT count(*)::int FROM challenge_participants cp WHERE cp.challenge_id = ch.id) AS participant_count,
           (SELECT COALESCE(sum(cp.contribution), 0) FROM challenge_participants cp
             WHERE cp.challenge_id = ch.id) AS total_contribution,
           true AS joined,
           COALESCE((SELECT cp3.contribution FROM challenge_participants cp3
                     WHERE cp3.challenge_id = ch.id AND cp3.user_id = $1), 0) AS my_contribution,
           (ch.created_by = $1) AS created_by_me
         FROM challenges ch WHERE ch.id = $2`,
        [userId, challengeId],
      );
      return rows[0] ? { challenge: mapChallenge(rows[0]), contributionId } : null;
    },

    async memberCount(communityId: string): Promise<number> {
      const rows = await db.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM community_members WHERE community_id = $1',
        [communityId],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async createdAt(communityId: string): Promise<string | null> {
      const rows = await db.query<{ created_at: unknown }>(
        'SELECT created_at FROM communities WHERE id = $1',
        [communityId],
      );
      return rows[0] ? toIso(rows[0].created_at) : null;
    },
  };
}

export type CommunityRepository = ReturnType<typeof createCommunityRepository>;
