import { Router } from 'express';
import {
  environmentQuerySchema,
  optionalPlaceQuerySchema,
  parse,
  searchQuerySchema,
} from '../api/schemas.js';
import { geocodePlaces } from '../integrations/openMeteo.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { buildDailyBrief } from '../services/brief.js';
import { serviceUnavailable } from '../lib/errors.js';
import type { AppDependencies } from '../wiring.js';
import { loadProfile, resolveLocation } from './shared.js';

export function createEnvironmentRouter(deps: AppDependencies): Router {
  const router = Router();
  const { config, repos, services } = deps;

  router.get(
    '/search',
    rateLimit({
      windowMs: 60_000,
      max: 60,
      prefix: 'geocode',
      message: 'Too many location searches. Please wait a moment.',
    }),
    async (req, res) => {
      const { q, limit } = parse(searchQuerySchema, req.query);
      try {
        const results = await geocodePlaces(q, {
          count: limit ?? 6,
          timeoutMs: config.externalTimeoutMs,
        });
        res.json({ results, query: q });
      } catch {
        throw serviceUnavailable(
          'The location search service is temporarily unavailable. No results have been invented.',
        );
      }
    },
  );

  router.get(
    '/',
    rateLimit({
      windowMs: 60_000,
      max: 120,
      prefix: 'environment',
      message: 'Too many environmental data requests. Please wait a moment.',
    }),
    async (req, res) => {
      const query = parse(environmentQuerySchema, req.query);
      const result = await services.environment.get({
        latitude: query.latitude,
        longitude: query.longitude,
        name: query.name ?? 'Selected location',
        admin1: query.admin1 ?? null,
        country: query.country ?? null,
        countryCode: query.countryCode ?? null,
        timezone: query.timezone ?? null,
        standard: query.standard,
      });
      res.json(result);
    },
  );

  router.get('/brief', requireAuth(repos.users), async (req, res) => {
    const userId = currentUserId(req);
    const query = parse(optionalPlaceQuerySchema, req.query);
    const place =
      query.latitude != null && query.longitude != null
        ? {
            name: query.name ?? 'Selected location',
            admin1: query.admin1 ?? null,
            country: query.country ?? null,
            countryCode: query.countryCode ?? null,
            latitude: query.latitude,
            longitude: query.longitude,
            timezone: query.timezone ?? null,
          }
        : null;
    const location = await resolveLocation(deps, userId, place);
    const { bundle, stale, cacheHit } = await services.environment.get({
      latitude: location.latitude,
      longitude: location.longitude,
      name: location.name,
      admin1: location.admin1 ?? null,
      country: location.country ?? null,
      countryCode: location.countryCode ?? null,
      timezone: location.timezone ?? null,
      standard: query.standard,
    });
    const profile = await loadProfile(deps, userId);
    const brief = buildDailyBrief(bundle, profile);
    const alerts = profile.notifications.enabled
      ? await services.alerts.evaluate(userId, bundle, profile.notifications)
      : await services.alerts.list(userId);
    const unreadAlerts = await services.alerts.unreadCount(userId);
    res.json({ brief, bundle, alerts, unreadAlerts, cacheHit, stale, location });
  });

  return router;
}
