import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `No route for ${req.method} ${req.path}`,
      requestId: req.requestId,
    },
  });
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
        requestId: req.requestId,
      },
    });
    return;
  }

  if (error instanceof AppError) {
    if (error.status >= 500) {
      logger.error('request.failed', {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status: error.status,
        code: error.code,
        error: error.message,
      });
    }
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.expose ? error.message : 'Internal server error',
        ...(error.expose && error.details !== undefined ? { details: error.details } : {}),
        requestId: req.requestId,
      },
    });
    return;
  }

  const maybeBodyError = error as { type?: string; status?: number; message?: string };
  if (maybeBodyError?.type === 'entity.too.large') {
    res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.', requestId: req.requestId },
    });
    return;
  }
  if (maybeBodyError?.type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.', requestId: req.requestId },
    });
    return;
  }

  logger.error('request.unhandled_error', {
    requestId: req.requestId,
    method: req.method,
    path: req.path,
    error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : error,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again.',
      requestId: req.requestId,
    },
  });
}
