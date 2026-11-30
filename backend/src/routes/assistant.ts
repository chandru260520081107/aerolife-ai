import { Router, type Response } from 'express';
import {
  assistantMessageSchema,
  conversationCreateSchema,
  idParamSchema,
  parse,
} from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { notFound } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import type { AppDependencies } from '../wiring.js';

function writeEvent(res: Response, event: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export function createAssistantRouter(deps: AppDependencies): Router {
  const router = Router();
  const { config, repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.get('/conversations', async (req, res) => {
    const userId = currentUserId(req);
    const conversations = await repos.conversations.list(userId, 50);
    res.json({ conversations });
  });

  router.post('/conversations', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(conversationCreateSchema, req.body ?? {});
    const conversation = await services.assistant.createConversation(
      userId,
      input.title ?? 'New conversation',
    );
    res.status(201).json({ conversation });
  });

  router.get('/conversations/:id', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const conversation = await repos.conversations.get(userId, id, 200);
    if (!conversation) throw notFound('Conversation not found');
    res.json({ conversation });
  });

  router.delete('/conversations/:id', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const deleted = await repos.conversations.softDelete(userId, id);
    if (!deleted) throw notFound('Conversation not found');
    res.status(204).end();
  });

  router.post(
    '/chat',
    rateLimit({
      windowMs: 60_000,
      max: config.gemini.perMinute,
      prefix: 'assistant',
      message: 'Too many assistant messages. Wait a minute before asking again.',
    }),
    async (req, res) => {
      const userId = currentUserId(req);
      const input = parse(assistantMessageSchema, req.body);

      let conversationId = input.conversationId;
      if (conversationId) {
        const existing = await repos.conversations.get(userId, conversationId, 1);
        if (!existing) throw notFound('Conversation not found');
      } else {
        const created = await services.assistant.createConversation(
          userId,
          input.message.replace(/\s+/g, ' ').slice(0, 60),
        );
        conversationId = created.id;
      }

      if (deps.gemini.available) await services.assistant.checkQuota(userId);

      res.status(200);
      res.setHeader('content-type', 'text/event-stream; charset=utf-8');
      res.setHeader('cache-control', 'no-cache, no-transform');
      res.setHeader('connection', 'keep-alive');
      res.setHeader('x-accel-buffering', 'no');
      res.flushHeaders();

      const heartbeat = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) res.write(': keep-alive\n\n');
      }, 15_000);
      let closed = false;
      req.on('close', () => {
        closed = true;
      });

      try {
        for await (const event of services.assistant.streamChat({
          userId,
          conversationId,
          message: input.message,
          location: input.location,
        })) {
          if (closed) break;
          writeEvent(res, event);
        }
      } catch (error) {
        logger.error('assistant.stream_failed', {
          error: error instanceof Error ? error.message : String(error),
          userId,
        });
        writeEvent(res, {
          type: 'error',
          code: 'ASSISTANT_STREAM_FAILED',
          message: 'The assistant stream ended unexpectedly. No readings were invented.',
        });
      } finally {
        clearInterval(heartbeat);
        if (!res.writableEnded && !res.destroyed) res.end();
      }
    },
  );

  router.post('/ask', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(assistantMessageSchema, req.body);
    let conversationId = input.conversationId;
    if (!conversationId) {
      const created = await services.assistant.createConversation(
        userId,
        input.message.replace(/\s+/g, ' ').slice(0, 60),
      );
      conversationId = created.id;
    }
    if (deps.gemini.available) await services.assistant.checkQuota(userId);
    const result = await services.assistant.ask({
      userId,
      conversationId,
      message: input.message,
      location: input.location,
    });
    res.json({ ...result, conversationId });
  });

  return router;
}
