import type { NextFunction, Request, Response } from 'express';
import { tooManyRequests } from '../lib/errors.js';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  prefix: string;
  key?: (req: Request) => string;
  message?: string;
}

/**
 * In-process fixed-window rate limiter.
 *
 * Suitable for a single Cloud Run instance and local development. For
 * multi-instance deployments, replace with a shared store (Memorystore/Redis);
 * see docs/SECURITY.md.
 */
export function rateLimit(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  let calls = 0;

  const prune = (now: number) => {
    if (calls++ % 500 !== 0) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    prune(now);
    const identity = options.key?.(req) ?? req.user?.id ?? req.ip ?? 'unknown';
    const key = `${options.prefix}:${identity}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('x-ratelimit-limit', String(options.max));
      res.setHeader('x-ratelimit-remaining', String(options.max - 1));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.max - existing.count);
    res.setHeader('x-ratelimit-limit', String(options.max));
    res.setHeader('x-ratelimit-remaining', String(remaining));
    res.setHeader('x-ratelimit-reset', String(Math.ceil(existing.resetAt / 1000)));

    if (existing.count > options.max) {
      res.setHeader('retry-after', String(Math.max(1, Math.ceil((existing.resetAt - now) / 1000))));
      next(
        tooManyRequests(options.message ?? 'Too many requests. Please wait a moment and try again.', {
          retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        }),
      );
      return;
    }
    next();
  };
}
