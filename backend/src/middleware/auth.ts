import type { NextFunction, Request, Response } from 'express';
import type { UserRepository } from '../db/repos/users.js';
import { verifySessionToken, SESSION_COOKIE } from '../security/tokens.js';
import { unauthorized } from '../lib/errors.js';

function tokenFrom(req: Request): string | null {
  const cookie = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
  if (cookie) return cookie;
  const header = req.header('authorization');
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

export function requireAuth(users: UserRepository) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = tokenFrom(req);
      if (!token) {
        next(unauthorized());
        return;
      }
      const claims = await verifySessionToken(token);
      if (!claims) {
        next(unauthorized('Your session has expired. Please sign in again.'));
        return;
      }
      const user = await users.findById(claims.sub);
      if (!user) {
        next(unauthorized('Account not found.'));
        return;
      }
      req.user = {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        persona: user.persona,
        timezone: user.timezone,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function currentUserId(req: Request): string {
  if (!req.user) throw unauthorized();
  return req.user.id;
}
