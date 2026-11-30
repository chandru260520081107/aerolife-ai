import { config as defaultConfig, type AppConfig } from './config.js';
import { createDatabase, type Database } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { createAlertRepository, type AlertRepository } from './db/repos/alerts.js';
import {
  createCommunityRepository,
  type CommunityRepository,
} from './db/repos/communities.js';
import {
  createConversationRepository,
  type ConversationRepository,
} from './db/repos/conversations.js';
import { createImpactRepository, type ImpactRepository } from './db/repos/impacts.js';
import { createLocationRepository, type LocationRepository } from './db/repos/locations.js';
import { createRoutineRepository, type RoutineRepository } from './db/repos/routines.js';
import { createUsageRepository, type UsageRepository } from './db/repos/usage.js';
import { createUserRepository, type UserRepository } from './db/repos/users.js';
import { GeminiService } from './ai/gemini.js';
import { createProviders, type Providers } from './integrations/providers.js';
import { AlertService } from './services/alerts.js';
import { AssistantService } from './services/assistant.js';
import { EnvironmentService } from './services/environment.js';
import { ImpactService } from './services/impact.js';
import { IndoorService } from './services/indoor.js';
import { KnowledgeService } from './services/knowledge.js';
import { PlannerService } from './services/planner.js';
import { TravelService } from './services/travel.js';
import { logger } from './lib/logger.js';

export interface Repositories {
  users: UserRepository;
  locations: LocationRepository;
  conversations: ConversationRepository;
  routines: RoutineRepository;
  impacts: ImpactRepository;
  communities: CommunityRepository;
  alerts: AlertRepository;
  usage: UsageRepository;
}

export interface Services {
  environment: EnvironmentService;
  assistant: AssistantService;
  planner: PlannerService;
  indoor: IndoorService;
  travel: TravelService;
  impact: ImpactService;
  alerts: AlertService;
  knowledge: KnowledgeService;
}

export interface AppDependencies {
  config: AppConfig;
  db: Database;
  providers: Providers;
  repos: Repositories;
  services: Services;
  gemini: GeminiService;
}

export async function createDependencies(cfg: AppConfig = defaultConfig): Promise<AppDependencies> {
  const db = await createDatabase();
  if (cfg.autoMigrate) await runMigrations(db);

  const repos: Repositories = {
    users: createUserRepository(db),
    locations: createLocationRepository(db),
    conversations: createConversationRepository(db),
    routines: createRoutineRepository(db),
    impacts: createImpactRepository(db),
    communities: createCommunityRepository(db),
    alerts: createAlertRepository(db),
    usage: createUsageRepository(db),
  };

  const providers = createProviders(cfg);
  const gemini = new GeminiService({
    apiKey: cfg.gemini.apiKey,
    model: cfg.gemini.model,
  });

  const environment = new EnvironmentService(providers, {
    cacheSeconds: cfg.environmentCacheSeconds,
  });

  const services: Services = {
    environment,
    assistant: new AssistantService({
      environment,
      gemini,
      conversations: repos.conversations,
      users: repos.users,
      usage: repos.usage,
      aiPerDay: cfg.gemini.perDay,
    }),
    planner: new PlannerService({
      environment,
      gemini,
      routines: repos.routines,
      users: repos.users,
      impacts: repos.impacts,
    }),
    indoor: new IndoorService({ environment, gemini, users: repos.users }),
    travel: new TravelService({
      environment,
      routingBaseUrl: cfg.routingBaseUrl,
      timeoutMs: cfg.externalTimeoutMs,
      emissionFactorsJson: cfg.emissionFactorsJson,
    }),
    impact: new ImpactService({ impacts: repos.impacts, emissionFactorsJson: cfg.emissionFactorsJson }),
    alerts: new AlertService({ alerts: repos.alerts }),
    knowledge: new KnowledgeService(gemini),
  };

  if (!gemini.available) {
    logger.warn('ai.not_configured', {
      note: 'GEMINI_API_KEY is unset. Deterministic guidance will be labelled as rules, never as AI.',
    });
  }
  if (cfg.dataMode === 'mock') {
    logger.warn('data.mock_mode', {
      note: 'DATA_MODE=mock. Synthetic readings are labelled mock in every API response.',
    });
  }

  return { config: cfg, db, providers, repos, services, gemini };
}
