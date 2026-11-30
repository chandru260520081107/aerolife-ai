import { Router } from 'express';
import { z } from 'zod';
import {
  challengeCreateSchema,
  communityCreateSchema,
  communityJoinSchema,
  contributionSchema,
  idParamSchema,
  parse,
} from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import type { AppDependencies } from '../wiring.js';

export function createCommunityRouter(deps: AppDependencies): Router {
  const router = Router();
  const { repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.get('/', async (req, res) => {
    const userId = currentUserId(req);
    const communities = await repos.communities.list(userId, 50);
    res.json({ communities });
  });

  router.post('/', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(communityCreateSchema, req.body);
    const community = await repos.communities.create(userId, {
      name: input.name,
      city: input.city ?? null,
      description: input.description ?? '',
    });
    res.status(201).json({ community });
  });

  router.post('/join', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(communityJoinSchema, req.body);
    const community = await repos.communities.joinByCode(userId, input.code);
    if (!community) throw notFound('No community matches that invite code.');
    res.json({ community });
  });

  router.get('/:id', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const community = await repos.communities.get(userId, id);
    if (!community) throw notFound('Community not found');
    const challenges = await repos.communities.challenges(userId, id);
    const role = await repos.communities.role(userId, id);
    res.json({ community, challenges, role });
  });

  router.post('/:id/join', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const community = await repos.communities.join(userId, id);
    if (!community) throw notFound('Community not found');
    res.json({ community });
  });

  router.post('/:id/leave', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const left = await repos.communities.leave(userId, id);
    if (!left) throw notFound('You are not a member of this community.');
    const community = await repos.communities.get(userId, id);
    res.json({ community });
  });

  router.get('/:id/invite', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const role = await repos.communities.role(userId, id);
    if (role !== 'organizer') throw forbidden('Only organizers can view the invite code.');
    const code = await repos.communities.inviteCodeFor(userId, id);
    if (!code) throw notFound('Invite code not found');
    res.json({ code });
  });

  router.get('/:id/challenges', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const challenges = await repos.communities.challenges(userId, id);
    res.json({ challenges });
  });

  router.post('/:id/challenges', async (req, res) => {
    const userId = currentUserId(req);
    const { id } = parse(idParamSchema, req.params);
    const role = await repos.communities.role(userId, id);
    if (role !== 'organizer') throw forbidden('Only organizers can create challenges.');
    const input = parse(challengeCreateSchema, req.body);
    if (input.endsOn < input.startsOn) throw badRequest('The end date must be on or after the start date.');
    const challenge = await repos.communities.createChallenge(userId, id, {
      title: input.title,
      description: input.description ?? '',
      metric: input.metric,
      targetValue: input.targetValue,
      unit: input.unit,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
    });
    res.status(201).json({ challenge });
  });

  router.post('/challenges/:challengeId/join', async (req, res) => {
    const userId = currentUserId(req);
    const { challengeId } = parse(
      z.object({ challengeId: idParamSchema.shape.id }),
      req.params,
    );
    const joined = await repos.communities.joinChallenge(userId, challengeId);
    if (!joined) throw forbidden('Join the community before joining its challenge.');
    res.json({ joined: true });
  });

  router.post('/challenges/:challengeId/contribute', async (req, res) => {
    const userId = currentUserId(req);
    const { challengeId } = parse(
      z.object({ challengeId: idParamSchema.shape.id }),
      req.params,
    );
    const input = parse(contributionSchema, req.body);
    const result = await repos.communities.contribute(
      userId,
      challengeId,
      input.amount,
      input.note ?? '',
    );
    if (!result) throw forbidden('Join the challenge before contributing.');
    if (result.challenge.metric === 'co2e_kg') {
      await services.impact.logCommunity(userId, {
        label: `Community contribution: ${result.challenge.title}`,
        co2eKg: input.amount,
        challengeId,
      });
    }
    res.status(201).json(result);
  });

  return router;
}
