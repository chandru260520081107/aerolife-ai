import { randomUUID } from 'node:crypto';
import type { Database } from '../index.js';
import { parseJson, toIso } from '../mappers.js';

export interface MessageRow {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  preview: string;
}

export function createConversationRepository(db: Database) {
  return {
    async create(userId: string, title: string): Promise<{ id: string; title: string; createdAt: string }> {
      const id = randomUUID();
      await db.query(
        'INSERT INTO conversations (id, user_id, title) VALUES ($1, $2, $3)',
        [id, userId, title.slice(0, 120)],
      );
      return { id, title, createdAt: new Date().toISOString() };
    },

    async list(userId: string, limit = 30): Promise<ConversationSummary[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT c.id, c.title, c.created_at, c.updated_at,
                (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id) AS message_count,
                COALESCE((
                  SELECT left(m.content, 140) FROM messages m
                  WHERE m.conversation_id = c.id AND m.role <> 'system'
                  ORDER BY m.created_at DESC LIMIT 1
                ), '') AS preview
         FROM conversations c
         WHERE c.user_id = $1 AND c.deleted_at IS NULL
         ORDER BY c.updated_at DESC
         LIMIT $2`,
        [userId, Math.min(100, Math.max(1, limit))],
      );
      return rows.map((row) => ({
        id: String(row.id),
        title: String(row.title),
        createdAt: toIso(row.created_at),
        updatedAt: toIso(row.updated_at),
        messageCount: Number(row.message_count ?? 0),
        preview: String(row.preview ?? ''),
      }));
    },

    async get(
      userId: string,
      id: string,
      messageLimit = 100,
    ): Promise<{ id: string; title: string; messages: MessageRow[]; createdAt: string } | null> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT id, title, created_at FROM conversations
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [id, userId],
      );
      const conversation = rows[0];
      if (!conversation) return null;
      const messages = await db.query<Record<string, unknown>>(
        `SELECT id, role, content, meta, created_at FROM messages
         WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT $2`,
        [id, Math.min(500, Math.max(1, messageLimit))],
      );
      return {
        id: String(conversation.id),
        title: String(conversation.title),
        createdAt: toIso(conversation.created_at),
        messages: messages.map((m) => ({
          id: String(m.id),
          role: String(m.role) as MessageRow['role'],
          content: String(m.content),
          meta: parseJson<Record<string, unknown>>(m.meta, {}),
          createdAt: toIso(m.created_at),
        })),
      };
    },

    async addMessage(
      conversationId: string,
      role: MessageRow['role'],
      content: string,
      meta: Record<string, unknown> = {},
    ): Promise<MessageRow> {
      const id = randomUUID();
      await db.transaction(async (tx) => {
        await tx.query(
          'INSERT INTO messages (id, conversation_id, role, content, meta) VALUES ($1, $2, $3, $4, $5)',
          [id, conversationId, role, content, JSON.stringify(meta)],
        );
        await tx.query('UPDATE conversations SET updated_at = now() WHERE id = $1', [conversationId]);
      });
      return { id, role, content, meta, createdAt: new Date().toISOString() };
    },

    async recentMessages(conversationId: string, limit = 10): Promise<MessageRow[]> {
      const rows = await db.query<Record<string, unknown>>(
        `SELECT id, role, content, meta, created_at FROM messages
         WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [conversationId, Math.min(40, Math.max(1, limit))],
      );
      return rows
        .map((m) => ({
          id: String(m.id),
          role: String(m.role) as MessageRow['role'],
          content: String(m.content),
          meta: parseJson<Record<string, unknown>>(m.meta, {}),
          createdAt: toIso(m.created_at),
        }))
        .reverse();
    },

    async rename(userId: string, id: string, title: string): Promise<void> {
      await db.query(
        'UPDATE conversations SET title = $3 WHERE id = $1 AND user_id = $2',
        [id, userId, title.slice(0, 120)],
      );
    },

    async softDelete(userId: string, id: string): Promise<boolean> {
      const rows = await db.query<{ id: string }>(
        `UPDATE conversations SET deleted_at = now()
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING id`,
        [id, userId],
      );
      return rows.length > 0;
    },

    async deleteAll(userId: string): Promise<number> {
      const rows = await db.query<{ id: string }>(
        `UPDATE conversations SET deleted_at = now()
         WHERE user_id = $1 AND deleted_at IS NULL RETURNING id`,
        [userId],
      );
      return rows.length;
    },

    async count(userId: string): Promise<number> {
      const rows = await db.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM conversations WHERE user_id = $1 AND deleted_at IS NULL`,
        [userId],
      );
      return Number(rows[0]?.count ?? 0);
    },
  };
}

export type ConversationRepository = ReturnType<typeof createConversationRepository>;
