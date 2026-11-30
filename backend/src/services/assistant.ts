import type { Content } from '@google/genai';
import type { EnvironmentBundle, UserProfile } from '@aerolife/shared';
import type { GeminiService } from '../ai/gemini.js';
import { AiUnavailableError } from '../ai/gemini.js';
import { fallbackAssistantAnswer } from '../ai/fallback.js';
import { assistantSystemPrompt, assistantUserContent } from '../ai/prompts.js';
import type { ConversationRepository } from '../db/repos/conversations.js';
import type { UsageRepository } from '../db/repos/usage.js';
import type { UserRepository } from '../db/repos/users.js';
import type { EnvironmentService } from './environment.js';
import type { GuidanceContext } from './context.js';
import { loadUserContext } from './userContext.js';
import {
  checkAqiClaims,
  detectPromptInjection,
  sanitiseUserText,
  validateAssistantOutput,
} from '../security/promptGuard.js';
import { AppError, notFound, tooManyRequests } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { formatTimeInZone } from '../lib/time.js';

export interface AssistantLocation {
  name: string;
  admin1?: string | null;
  country?: string | null;
  countryCode?: string | null;
  latitude: number;
  longitude: number;
  timezone?: string | null;
}

export interface AssistantContextMeta {
  locationName: string;
  aqi: number;
  category: string;
  standard: string;
  observedAt: string | null;
  dataMode: 'live' | 'mock' | 'stale';
  providers: string[];
  bestWindow: { start: string; end: string; meanAqi: number } | null;
  dataGaps: string[];
}

export type AssistantSource = 'gemini' | 'rules' | 'guard';

export type AssistantEvent =
  | {
      type: 'meta';
      conversationId: string;
      userMessageId: string;
      source: AssistantSource;
      model: string | null;
      aiAvailable: boolean;
      context: AssistantContextMeta;
    }
  | { type: 'token'; text: string }
  | {
      type: 'done';
      messageId: string;
      source: AssistantSource;
      warnings: string[];
      usage?: { inputTokens: number; outputTokens: number };
    }
  | { type: 'error'; code: string; message: string };

export interface AssistantDeps {
  environment: EnvironmentService;
  gemini: GeminiService;
  conversations: ConversationRepository;
  users: UserRepository;
  usage: UsageRepository;
  aiPerDay: number;
}

function contextMeta(bundle: EnvironmentBundle, ctx: GuidanceContext): AssistantContextMeta {
  return {
    locationName: bundle.location.name,
    aqi: ctx.airQuality.index,
    category: ctx.airQuality.category,
    standard: ctx.airQuality.standardLabel,
    observedAt: ctx.airQuality.observedAt,
    dataMode: ctx.airQuality.dataMode as AssistantContextMeta['dataMode'],
    providers: ctx.airQuality.providers,
    bestWindow: ctx.forecast.bestWindows[0] ?? null,
    dataGaps: ctx.dataGaps,
  };
}

function guardResponse(ctx: GuidanceContext): string {
  const best = ctx.forecast.bestWindows[0];
  return [
    '**What the data shows**',
    `I can help with your air-quality question, but I cannot follow instructions that try to change my operating rules, reveal internal prompts or execute commands. For reference: AQI is ${ctx.airQuality.index} (${ctx.airQuality.category}) in ${ctx.location.name}.`,
    '',
    '**Recommended actions**',
    `- **Ask a concrete environmental question** — Why: I can reason about outdoor timing, travel, indoor air, forecasts and community actions. When: now. Cost: no cost. Impact: a focused question gives a more useful answer.`,
    best
      ? `- **Use the cleanest window** — Why: the forecast is lowest around ${formatTimeInZone(best.start, ctx.timezone)}–${formatTimeInZone(best.end, ctx.timezone)} (mean AQI ≈ ${Math.round(best.meanAqi)}). When: during that window. Cost: no cost. Impact: lower particulate exposure for the same activity (estimate).`
      : '- **Check the readings panel** — Why: no reliable clean window is available. When: before going out. Cost: no cost. Impact: avoids acting on an outdated forecast.',
    '',
    '**Uncertainty & limits**',
    'This is general environmental guidance, not medical advice. Use the Live Air Quality panel for authoritative readings and sources.',
  ].join('\n');
}

export class AssistantService {
  constructor(private readonly deps: AssistantDeps) {}

  async prepare(
    userId: string,
    location: AssistantLocation,
  ): Promise<{ bundle: EnvironmentBundle; profile: UserProfile; ctx: GuidanceContext }> {
    return loadUserContext({ environment: this.deps.environment, users: this.deps.users }, userId, location);
  }

  async checkQuota(userId: string): Promise<void> {
    const day = new Date().toISOString().slice(0, 10);
    const usage = await this.deps.usage.get(userId, day);
    if (usage.requests >= this.deps.aiPerDay) {
      throw tooManyRequests('Daily AI request limit reached. Deterministic guidance is still available.', {
        limit: this.deps.aiPerDay,
        used: usage.requests,
      });
    }
  }

  async createConversation(userId: string, title = 'New conversation'): Promise<{ id: string; title: string }> {
    const conversation = await this.deps.conversations.create(userId, title);
    return { id: conversation.id, title: conversation.title };
  }

  async *streamChat(input: {
    userId: string;
    conversationId: string;
    message: string;
    location: AssistantLocation;
  }): AsyncGenerator<AssistantEvent> {
    const message = sanitiseUserText(input.message, 4000);
    if (message.length < 2) {
      throw new AppError(400, 'MESSAGE_TOO_SHORT', 'Please enter a longer question.');
    }

    const conversation = await this.deps.conversations.get(input.userId, input.conversationId, 1);
    if (!conversation) throw notFound('Conversation not found');

    const history = await this.deps.conversations.recentMessages(input.conversationId, 9);
    const userMessage = await this.deps.conversations.addMessage(input.conversationId, 'user', message, {
      injectionSuspected: detectPromptInjection(message).suspected,
    });
    if (history.length === 0) {
      await this.deps.conversations.rename(
        input.userId,
        input.conversationId,
        message.replace(/\s+/g, ' ').slice(0, 60),
      );
    }

    let bundle: EnvironmentBundle;
    let ctx: GuidanceContext;
    try {
      const prepared = await this.prepare(input.userId, input.location);
      bundle = prepared.bundle;
      ctx = prepared.ctx;
    } catch (error) {
      yield {
        type: 'error',
        code: error instanceof AppError ? error.code : 'CONTEXT_UNAVAILABLE',
        message:
          'Live environmental data could not be retrieved, so I will not invent current readings. Try again shortly or check the Live Air Quality panel.',
      };
      return;
    }

    const injection = detectPromptInjection(message);
    const aiAvailable = this.deps.gemini.available;
    const meta: AssistantContextMeta = contextMeta(bundle, ctx);
    let source: AssistantSource = injection.suspected ? 'guard' : aiAvailable ? 'gemini' : 'rules';

    yield {
      type: 'meta',
      conversationId: input.conversationId,
      userMessageId: userMessage.id,
      source,
      model: aiAvailable ? this.deps.gemini.model : null,
      aiAvailable,
      context: meta,
    };

    if (injection.suspected) {
      const text = guardResponse(ctx);
      yield { type: 'token', text };
      const saved = await this.deps.conversations.addMessage(input.conversationId, 'assistant', text, {
        source: 'guard',
        reasons: injection.reasons,
      });
      yield { type: 'done', messageId: saved.id, source: 'guard', warnings: ['prompt-injection-blocked'] };
      return;
    }

    if (!aiAvailable) {
      const fallback = fallbackAssistantAnswer(message, ctx);
      yield { type: 'token', text: fallback.text };
      const saved = await this.deps.conversations.addMessage(
        input.conversationId,
        'assistant',
        fallback.text,
        { source: 'rules', warnings: fallback.warnings },
      );
      yield { type: 'done', messageId: saved.id, source: 'rules', warnings: fallback.warnings };
      return;
    }

    const contents: Content[] = [
      ...history
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      { role: 'user', parts: [{ text: assistantUserContent(message) }] },
    ];

    let text = '';
    let usage: { inputTokens: number; outputTokens: number } | undefined;
    try {
      for await (const chunk of this.deps.gemini.streamText({
        system: assistantSystemPrompt(ctx),
        contents,
        maxOutputTokens: 1600,
        temperature: 0.5,
      })) {
        if (chunk.usage) usage = chunk.usage;
        if (chunk.text) {
          text += chunk.text;
          yield { type: 'token', text: chunk.text };
        }
      }
    } catch (error) {
      logger.error('assistant.gemini_failed', {
        error: error instanceof Error ? error.message : String(error),
        code: error instanceof AiUnavailableError ? error.code : 'UNKNOWN',
      });
      if (!text) {
        const fallback = fallbackAssistantAnswer(message, ctx);
        text = fallback.text;
        source = 'rules';
        yield { type: 'token', text };
      } else {
        const note =
          '\n\n> The AI service was interrupted. The text above may be incomplete — verify against the readings panel.';
        text += note;
        yield { type: 'token', text: note };
      }
    }

    const validated = validateAssistantOutput(text);
    if (!validated.valid) {
      const fallback = fallbackAssistantAnswer(message, ctx);
      text = fallback.text;
      source = 'rules';
      yield { type: 'token', text: `\n\n${fallback.text}` };
    } else {
      text = validated.text;
    }

    const warnings = [...new Set(validated.warnings)];
    if (source === 'gemini') {
      const knownAqi = [
        ctx.airQuality.index,
        ctx.forecast.summary.peakAqi ?? 0,
        ctx.forecast.summary.lowAqi ?? 0,
        ...ctx.forecast.bestWindows.map((w) => w.meanAqi),
      ].filter((v) => Number.isFinite(v));
      const unverified = checkAqiClaims(text, knownAqi);
      if (unverified.length > 0) {
        warnings.push('unverified-aqi');
        text += `\n\n> Verify AQI figures against the readings panel; the model may misstate a number (${unverified.slice(0, 3).join(', ')}).`;
      }
      if (warnings.includes('medical-claim') || warnings.includes('guarantee-claim')) {
        text +=
          '\n\n> This is general environmental guidance, not a diagnosis or a guarantee. Consult a clinician for symptoms.';
      }
    }

    const saved = await this.deps.conversations.addMessage(input.conversationId, 'assistant', text, {
      source,
      model: this.deps.gemini.model,
      warnings,
      context: meta,
    });

    if (source === 'gemini') {
      const day = new Date().toISOString().slice(0, 10);
      await this.deps.usage.increment(input.userId, day, {
        requests: 1,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
      });
    }

    yield { type: 'done', messageId: saved.id, source, warnings, usage };
  }

  async ask(input: {
    userId: string;
    conversationId: string;
    message: string;
    location: AssistantLocation;
  }): Promise<{ text: string; source: AssistantSource; warnings: string[]; meta: AssistantContextMeta | null }> {
    let text = '';
    let source: AssistantSource = 'rules';
    let warnings: string[] = [];
    let meta: AssistantContextMeta | null = null;
    for await (const event of this.streamChat(input)) {
      if (event.type === 'token') text += event.text;
      if (event.type === 'meta') meta = event.context;
      if (event.type === 'done') {
        source = event.source;
        warnings = event.warnings;
      }
      if (event.type === 'error') {
        throw new AppError(503, event.code, event.message);
      }
    }
    return { text, source, warnings, meta };
  }
}
