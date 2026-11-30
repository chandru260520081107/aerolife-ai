import { config as loadDotenv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const here = dirname(fileURLToPath(import.meta.url));
// backend/src → repo root, backend/dist → repo root
loadDotenv({ path: resolve(here, '../../.env') });
loadDotenv();

const booleanish = z
  .string()
  .optional()
  .transform((v) => (v == null ? undefined : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  APP_ORIGIN: z.string().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default('.pglite'),
  AUTO_MIGRATE: booleanish,
  JWT_SECRET: z.string().optional(),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 30).default(168),
  COOKIE_SECURE: booleanish,
  SEED_DEMO: booleanish,
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
  AI_REQUESTS_PER_MINUTE: z.coerce.number().int().min(1).max(60).default(8),
  AI_REQUESTS_PER_DAY: z.coerce.number().int().min(1).max(5000).default(120),
  GOOGLE_AIR_QUALITY_API_KEY: z.string().optional(),
  AIR_QUALITY_PROVIDER: z.enum(['open-meteo', 'google']).default('open-meteo'),
  GOOGLE_MAPS_API_KEY: z.string().optional(),
  DATA_MODE: z.enum(['live', 'mock']).default('live'),
  ENVIRONMENT_CACHE_SECONDS: z.coerce.number().int().min(0).max(3600).default(300),
  EXTERNAL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(6000),
  ROUTING_BASE_URL: z.string().default('https://routing.openstreetmap.de'),
  EMISSION_FACTORS_JSON: z.string().optional(),
});

export type AppConfig = ReturnType<typeof buildConfig>;

function buildConfig() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const env = parsed.data;
  const isProduction = env.NODE_ENV === 'production';
  const isTest = env.NODE_ENV === 'test';

  let jwtSecret = env.JWT_SECRET?.trim();
  if (!jwtSecret) {
    if (isProduction) {
      throw new Error('JWT_SECRET is required in production (min 32 characters).');
    }
    jwtSecret = 'development-only-secret-change-me-0123456789abcdef';
  }
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters.');
  }

  const origins = new Set<string>([env.APP_ORIGIN]);
  for (const origin of (env.CORS_ORIGINS ?? '').split(',')) {
    const trimmed = origin.trim();
    if (trimmed) origins.add(trimmed);
  }

  return {
    env: env.NODE_ENV,
    isProduction,
    isTest,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    appOrigin: env.APP_ORIGIN,
    allowedOrigins: [...origins],
    databaseUrl: env.DATABASE_URL?.trim() || null,
    pgliteDir: env.PGLITE_DIR,
    autoMigrate: env.AUTO_MIGRATE ?? true,
    jwtSecret,
    sessionTtlHours: env.SESSION_TTL_HOURS,
    cookieSecure: env.COOKIE_SECURE ?? isProduction,
    seedDemo: env.SEED_DEMO ?? false,
    gemini: {
      apiKey: env.GEMINI_API_KEY?.trim() || null,
      model: env.GEMINI_MODEL,
      perMinute: env.AI_REQUESTS_PER_MINUTE,
      perDay: env.AI_REQUESTS_PER_DAY,
      enabled: Boolean(env.GEMINI_API_KEY?.trim()),
    },
    googleAirQualityApiKey: env.GOOGLE_AIR_QUALITY_API_KEY?.trim() || null,
    airQualityProvider: env.AIR_QUALITY_PROVIDER,
    googleMapsApiKey: env.GOOGLE_MAPS_API_KEY?.trim() || null,
    dataMode: env.DATA_MODE,
    environmentCacheSeconds: env.ENVIRONMENT_CACHE_SECONDS,
    externalTimeoutMs: env.EXTERNAL_TIMEOUT_MS,
    routingBaseUrl: env.ROUTING_BASE_URL.replace(/\/$/, ''),
    emissionFactorsJson: env.EMISSION_FACTORS_JSON,
  };
}

export const config = buildConfig();
