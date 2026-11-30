import { Router } from 'express';
import { alertQuerySchema, idParamSchema, locationBodySchema, parse } from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import type { AppDependencies } from '../wiring.js';
import { loadProfile, resolveLocation } from './shared.js';

export function createAlertRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.get('/', async (req, res) => {
    const userId = currentUserId(req);
    const query = parse(alertQuerySchema, req.query);
    const alerts = await services.alerts.list(userId, query.unread ?? false);
    const unread = await services.alerts.unreadCount(userId);
    res.json({ alerts, unread });
  });

  router.get('/unread-count', async (req, res) => {
    const userId = currentUserId(req);
    const unread = await services.alerts.unreadCount(userId);
    res.json({ unread });
  });

  router.post('/evaluate', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(locationBodySchema, req.body ?? {});
    const location = await resolveLocation(deps, userId, input.location);
    const { bundle } = await services.environment.get({
      latitude: location.latitude,
      longitude: location.longitude,
      name: location.name,
      admin1: location.admin1 ?? null,
      country: location.country ?? null,
      countryCode: location.countryCode ?? null,
      timezone: location.timezone ?? null,
    });
    const profile = await loadProfile(deps, userId);
    const alerts = await services.alerts.evaluate(userId, bundle, profile.notifications);
    const unread = await services.alerts.unreadCount(userId);
    res.json({ alerts, unread });
  });

  router.post('/read-all', async (req, res) => {
    const userId = currentUserId(req);
    const updated = await services.alerts.markAllRead(userId);
    res.json({ updated });
  });

  router.post('/:id/read', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const updated = await services.alerts.markRead(userId, id);
    if (!updated) throw notFound('Alert not found');
    const unread = await services.alerts.unreadCount(userId);
    res.json({ unread });
  });

  return router;
}
