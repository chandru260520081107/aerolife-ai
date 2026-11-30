import { Router } from 'express';
import { parse, profilePatchSchema } from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import type { AppDependencies } from '../wiring.js';
import { assertTimezone, loadProfile, publicUser } from './shared.js';

export function createProfileRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos } = deps;

  router.use(requireAuth(repos.users));

  router.get('/', async (req, res) => {
    const userId = currentUserId(req);
    const profile = await loadProfile(deps, userId);
    const locations = await repos.locations.list(userId);
    res.json({ profile, locations });
  });

  router.patch('/', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(profilePatchSchema, req.body);
    const { displayName, persona, timezone, ...profilePatch } = input;

    if (timezone) assertTimezone(timezone);
    const user = await repos.users.updateBasics(userId, { displayName, persona, timezone });
    if (!user) throw notFound('User not found');

    if (Object.keys(profilePatch).length > 0) {
      await repos.users.updateProfile(userId, profilePatch);
    }

    const profile = await loadProfile(deps, userId);
    const locations = await repos.locations.list(userId);
    res.json({ profile, locations, user: publicUser(user) });
  });

  router.delete('/conversations', async (req, res) => {
    const userId = currentUserId(req);
    const deleted = await repos.conversations.deleteAll(userId);
    res.json({ deleted });
  });

  /**
   * Full data export for the signed-in account. Deliberately excludes password
   * hashes, session tokens and other users' data.
   */
  router.get('/export', async (req, res) => {
    const userId = currentUserId(req);
    const user = await repos.users.findById(userId);
    if (!user) throw notFound('User not found');
    const profile = await loadProfile(deps, userId);
    const locations = await repos.locations.list(userId);
    const conversationSummaries = await repos.conversations.list(userId, 100);
    const conversations = [];
    for (const summary of conversationSummaries) {
      const conversation = await repos.conversations.get(userId, summary.id, 500);
      if (conversation) conversations.push(conversation);
    }
    const routines = await repos.routines.list(userId, 60);
    const impacts = await repos.impacts.list(userId, '1970-01-01', '2999-12-31', 2000);
    const communities = await repos.communities.list(userId, 100);
    const alerts = await repos.alerts.list(userId, 100);

    const filename = `aerolife-export-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('content-disposition', `attachment; filename="${filename}"`);
    res.json({
      exportedAt: new Date().toISOString(),
      account: publicUser(user),
      profile,
      locations,
      conversations,
      routines,
      impactRecords: impacts,
      communities,
      alerts,
      notes: [
        'This export contains only data belonging to the signed-in account.',
        'Password hashes, session tokens and API keys are never included.',
        'Impact figures are estimates derived from documented factors, not measured reductions.',
      ],
    });
  });

  return router;
}
