import { Router } from 'express';
import { z } from 'zod';
import {
  idParamSchema,
  locationBodySchema,
  parse,
  plannerHistoryQuerySchema,
  plannerLatestQuerySchema,
  plannerStatusSchema,
} from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import type { AppDependencies } from '../wiring.js';
import { resolveLocation } from './shared.js';

export function createPlannerRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.post('/generate', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(locationBodySchema, req.body ?? {});
    const location = await resolveLocation(deps, userId, input.location);
    const result = await services.planner.generate(userId, location);
    res.status(201).json(result);
  });

  router.get('/latest', async (req, res) => {
    const userId = currentUserId(req);
    const query = parse(plannerLatestQuerySchema, req.query);
    const routine = await repos.routines.getLatest(userId, query.date);
    res.json({ routine });
  });

  router.get('/history', async (req, res) => {
    const userId = currentUserId(req);
    const query = parse(plannerHistoryQuerySchema, req.query);
    const routines = await repos.routines.list(userId, query.limit ?? 14);
    res.json({ routines });
  });

  router.get('/:id', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const routine = await repos.routines.getById(userId, id);
    if (!routine) throw notFound('Routine not found');
    res.json({ routine });
  });

  router.patch('/:id/items/:itemId', async (req, res) => {
    const userId = currentUserId(req);
    const { id, itemId } = parse(
      z.object({ id: idParamSchema.shape.id, itemId: idParamSchema.shape.id }),
      req.params,
    );
    const { status } = parse(plannerStatusSchema, req.body);
    const routine = await services.planner.setItemStatus(userId, id, itemId, status);
    res.json({ routine });
  });

  return router;
}
