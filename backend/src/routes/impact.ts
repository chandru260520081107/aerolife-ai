import { Router } from 'express';
import {
  energyLogSchema,
  impactSummaryQuerySchema,
  journeyLogSchema,
  parse,
  recommendationLogSchema,
} from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import type { AppDependencies } from '../wiring.js';

export function createImpactRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.get('/summary', async (req, res) => {
    const userId = currentUserId(req);
    const query = parse(impactSummaryQuerySchema, req.query);
    const summary = await services.impact.summary(userId, { days: query.days ?? 90 });
    res.json({ summary });
  });

  router.post('/journey', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(journeyLogSchema, req.body);
    const record = await services.impact.logJourney(userId, input);
    res.status(201).json({ record });
  });

  router.post('/energy', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(energyLogSchema, req.body);
    const record = await services.impact.logEnergy(userId, input);
    res.status(201).json({ record });
  });

  router.post('/recommendation', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(recommendationLogSchema, req.body);
    const record = await services.impact.logRecommendation(userId, input);
    res.status(201).json({ record });
  });

  router.get('/export.csv', async (req, res) => {
    const userId = currentUserId(req);
    const query = parse(impactSummaryQuerySchema, req.query);
    const csv = await services.impact.exportCsv(userId, query.days ?? 90);
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader(
      'content-disposition',
      `attachment; filename="aerolife-impact-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.send(`\uFEFF${csv}`);
  });

  return router;
}
