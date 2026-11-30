import { logger } from '../lib/logger.js';

export class UpstreamError extends Error {
  readonly provider: string;
  readonly status?: number;

  constructor(provider: string, message: string, status?: number, cause?: unknown) {
    super(message, cause ? { cause } : undefined);
    this.name = 'UpstreamError';
    this.provider = provider;
    this.status = status;
  }
}

export interface FetchJsonOptions {
  provider: string;
  timeoutMs: number;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  retries?: number;
}

function safeTarget(url: string): string {
  try {
    const parsed = new URL(url);
    // Query strings may contain API keys — log only origin + pathname.
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return 'invalid-url';
  }
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions): Promise<T> {
  const attempts = (options.retries ?? 0) + 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const started = Date.now();
    try {
      const response = await fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          accept: 'application/json',
          ...(options.body ? { 'content-type': 'application/json' } : {}),
          'user-agent': 'AEROLIFE-AI/1.0 (+https://github.com/aerolife-ai)',
          ...options.headers,
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(options.timeoutMs),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new UpstreamError(
          options.provider,
          `${options.provider} responded ${response.status}`,
          response.status,
          text.slice(0, 500),
        );
      }
      const json = (await response.json()) as T;
      logger.debug('upstream.request_ok', {
        provider: options.provider,
        target: safeTarget(url),
        durationMs: Date.now() - started,
        attempt,
      });
      return json;
    } catch (error) {
      lastError = error;
      logger.warn('upstream.request_failed', {
        provider: options.provider,
        target: safeTarget(url),
        attempt,
        durationMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      });
      if (error instanceof UpstreamError && error.status && error.status < 500) break;
    }
  }

  if (lastError instanceof UpstreamError) throw lastError;
  throw new UpstreamError(
    options.provider,
    `${options.provider} is unreachable`,
    undefined,
    lastError,
  );
}

export function localToIso(local: string, utcOffsetSeconds: number): string {
  const asUtc = Date.parse(`${local}Z`);
  if (!Number.isFinite(asUtc)) return new Date().toISOString();
  return new Date(asUtc - utcOffsetSeconds * 1000).toISOString();
}

export function at<T>(values: T[] | undefined, index: number): T | null {
  const value = values?.[index];
  return value === undefined ? null : value;
}
