import type { NextFunction, Request, Response } from 'express';
import { AppError, badRequest } from '../lib/errors.js';

/**
 * CSRF hardening for cookie-authenticated browser requests:
 * any state-changing request that carries an Origin header must come from an
 * allowed origin. SameSite=Lax cookies plus this check block cross-site form
 * and fetch submissions. Bearer-token API clients are unaffected.
 */
export function originCheck(allowedOrigins: string[]) {
  const allowed = new Set(allowedOrigins);
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    const origin = req.header('origin');
    if (!origin) {
      next();
      return;
    }
    if (!allowed.has(origin)) {
      next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.'));
      return;
    }
    if (req.method !== 'GET' && req.is('application/json') === false && req.headers['content-length'] !== '0') {
      const hasBody =
        (req.headers['content-length'] != null && req.headers['content-length'] !== '0') ||
        req.headers['transfer-encoding'] != null;
      if (hasBody) {
        next(badRequest('State-changing requests must use application/json.'));
        return;
      }
    }
    next();
  };
}
