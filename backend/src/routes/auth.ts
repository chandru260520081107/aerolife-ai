import { Router } from 'express';
import type { AuthUser } from '@aerolife/shared';
import { loginSchema, parse, registerSchema, deleteAccountSchema } from '../api/schemas.js';
import { requireAuth, currentUserId } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { hashPassword, passwordIssues, verifyPassword } from '../security/password.js';
import { SESSION_COOKIE, issueSessionToken, sessionCookieOptions } from '../security/tokens.js';
import { badRequest, conflict, unauthorized } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import type { AppDependencies } from '../wiring.js';
import { assertTimezone, loadProfile, publicUser, recordAudit } from './shared.js';

export function createAuthRouter(deps: AppDependencies): Router {
  const router = Router();
  const { config, repos } = deps;

  router.use(
    rateLimit({
      windowMs: 15 * 60_000,
      max: 30,
      prefix: 'auth',
      message: 'Too many authentication attempts. Try again in a few minutes.',
    }),
  );

  router.post('/register', async (req, res) => {
    const input = parse(registerSchema, req.body);
    const issues = passwordIssues(input.password);
    if (issues.length > 0) {
      throw badRequest('Password does not meet the requirements.', issues);
    }
    if (await repos.users.emailExists(input.email)) {
      throw conflict('An account with this email already exists. Try signing in instead.');
    }
    const timezone = input.timezone ?? 'UTC';
    assertTimezone(timezone);

    const passwordHash = await hashPassword(input.password);
    const user = await repos.users.create({
      email: input.email,
      passwordHash,
      displayName: input.displayName,
      persona: input.persona,
      timezone,
    });

    if (input.location) {
      await repos.locations.create(user.id, {
        label: 'Home',
        name: input.location.name,
        admin1: input.location.admin1 ?? null,
        country: input.location.country ?? null,
        countryCode: input.location.countryCode ?? null,
        latitude: input.location.latitude,
        longitude: input.location.longitude,
        timezone: input.location.timezone ?? timezone,
        isPrimary: true,
      });
    }

    const token = await issueSessionToken({ id: user.id, email: user.email });
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    await recordAudit(deps, user.id, 'auth.registered', { persona: user.persona });
    logger.info('auth.registered', { userId: user.id });

    const body: { user: AuthUser } = { user: publicUser(user) };
    res.status(201).json(body);
  });

  router.post('/login', async (req, res) => {
    const input = parse(loginSchema, req.body);
    const user = await repos.users.findByEmail(input.email);
    if (!user) {
      // Perform equivalent work so response timing does not reveal account existence.
      await hashPassword(input.password);
      throw unauthorized('Email or password is incorrect.');
    }
    const valid = await verifyPassword(input.password, user.password_hash);
    if (!valid) {
      await recordAudit(deps, user.id, 'auth.login_failed', {});
      throw unauthorized('Email or password is incorrect.');
    }

    const token = await issueSessionToken({ id: user.id, email: user.email });
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    await recordAudit(deps, user.id, 'auth.login', {});
    const body: { user: AuthUser } = { user: publicUser(user) };
    res.json(body);
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'lax',
      path: '/',
    });
    res.status(204).end();
  });

  router.get('/me', requireAuth(repos.users), async (req, res) => {
    const userId = currentUserId(req);
    const profile = await loadProfile(deps, userId);
    const locations = await repos.locations.list(userId);
    res.json({
      user: {
        id: profile.userId,
        email: profile.email,
        displayName: profile.displayName,
        persona: profile.persona,
      } satisfies AuthUser,
      profile,
      locations,
      primaryLocation: locations.find((location) => location.isPrimary) ?? locations[0] ?? null,
    });
  });

  router.delete('/account', requireAuth(repos.users), async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(deleteAccountSchema, req.body);
    const user = await repos.users.findById(userId);
    if (!user) throw unauthorized();
    const valid = await verifyPassword(input.password, user.password_hash);
    if (!valid) throw badRequest('Password is incorrect.');
    await repos.users.deleteAccount(userId);
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'lax',
      path: '/',
    });
    logger.info('auth.account_deleted', { userId });
    res.status(204).end();
  });

  return router;
}
