import { Router } from 'express';
import { idParamSchema, locationCreateSchema, parse } from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { badRequest, notFound } from '../lib/errors.js';
import type { AppDependencies } from '../wiring.js';
import { assertTimezone } from './shared.js';

export function createLocationRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos } = deps;

  router.use(requireAuth(repos.users));

  router.get('/', async (req, res) => {
    const userId = currentUserId(req);
    const locations = await repos.locations.list(userId);
    res.json({ locations });
  });

  router.post('/', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(locationCreateSchema, req.body);
    const existing = await repos.locations.list(userId);
    if (existing.length >= 20) {
      throw badRequest('You can save up to 20 locations. Remove one before adding another.');
    }
    if (input.place.timezone) assertTimezone(input.place.timezone);
    const location = await repos.locations.create(userId, {
      label: input.label ?? input.place.name,
      name: input.place.name,
      admin1: input.place.admin1 ?? null,
      country: input.place.country ?? null,
      countryCode: input.place.countryCode ?? null,
      latitude: input.place.latitude,
      longitude: input.place.longitude,
      timezone: input.place.timezone ?? 'UTC',
      isPrimary: input.isPrimary,
    });
    const locations = await repos.locations.list(userId);
    res.status(201).json({ location, locations });
  });

  router.patch('/:id/primary', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const location = await repos.locations.setPrimary(userId, id);
    if (!location) throw notFound('Location not found');
    const locations = await repos.locations.list(userId);
    res.json({ location, locations });
  });

  router.delete('/:id', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const existing = await repos.locations.get(userId, id);
    if (!existing) throw notFound('Location not found');
    await repos.locations.remove(userId, id);
    const remaining = await repos.locations.list(userId);
    if (existing.isPrimary && remaining[0]) {
      await repos.locations.setPrimary(userId, remaining[0].id);
    }
    res.json({ locations: await repos.locations.list(userId) });
  });

  return router;
}
