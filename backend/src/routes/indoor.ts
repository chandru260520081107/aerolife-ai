import { Router } from 'express';
import { locationBodySchema, parse } from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import type { AppDependencies } from '../wiring.js';
import { resolveLocation } from './shared.js';

export function createIndoorRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.post('/assess', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(locationBodySchema, req.body ?? {});
    const location = await resolveLocation(deps, userId, input.location);
    const assessment = await services.indoor.assess(userId, location);
    res.json({ assessment });
  });

  return router;
}
