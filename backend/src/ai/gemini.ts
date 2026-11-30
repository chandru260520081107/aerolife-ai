import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  type Content,
} from '@google/genai';
import { logger } from '../lib/logger.js';

export class AiUnavailableError extends Error {
  readonly code: string;
  constructor(code: string, message: string, cause?: unknown) {
    super(message, cause ? { cause } : undefined);
    this.name = 'AiUnavailableError';
    this.code = code;
  }
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AiStreamChunk {
  text: string;
  usage?: AiUsage;
}

export interface AiTextOptions {
  system: string;
  contents: Content[];
  maxOutputTokens?: number;
  temperature?: number;
}

export interface AiJsonOptions {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
  temperature?: number;
}

const SAFETY_SETTINGS = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
];

function usageFrom(response: unknown): AiUsage | undefined {
  const metadata = (response as { usageMetadata?: Record<string, number> } | null)?.usageMetadata;
  if (!metadata) return undefined;
  return {
    inputTokens: Number(metadata.promptTokenCount ?? 0),
    outputTokens: Number(metadata.candidatesTokenCount ?? 0),
  };
}

function isModelUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /404|not\s*found|not\s*supported|does not exist|invalid model/i.test(message);
}

/**
 * Server-side Gemini orchestration. The API key never leaves the backend.
 * Without a key, `available` is false and callers must use the deterministic
 * guidance engine instead — no synthetic "AI" output is produced.
 */
export class GeminiService {
  readonly available: boolean;
  readonly model: string;
  private readonly client: GoogleGenAI | null;
  private readonly timeoutMs: number;
  private readonly fallbackModels: string[];

  constructor(options: { apiKey: string | null; model: string; timeoutMs?: number }) {
    this.available = Boolean(options.apiKey);
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.client = options.apiKey ? new GoogleGenAI({ apiKey: options.apiKey }) : null;
    this.fallbackModels = [options.model, 'gemini-3.6-flash', 'gemini-3.5-flash-lite'].filter(
      (value, index, list) => list.indexOf(value) === index,
    );
  }

  private async withModel<T>(run: (model: string) => Promise<T>): Promise<{ result: T; model: string }> {
    let lastError: unknown;
    for (const model of this.fallbackModels) {
      try {
        const result = await run(model);
        return { result, model };
      } catch (error) {
        lastError = error;
        if (!isModelUnavailable(error)) break;
        logger.warn('ai.model_unavailable', { model });
      }
    }
    throw new AiUnavailableError(
      'AI_REQUEST_FAILED',
      lastError instanceof Error ? lastError.message : 'Gemini request failed',
      lastError,
    );
  }

  async *streamText(options: AiTextOptions): AsyncGenerator<AiStreamChunk> {
    if (!this.client) throw new AiUnavailableError('AI_NOT_CONFIGURED', 'Gemini is not configured');
    const { result: stream } = await this.withModel((model) =>
      this.client!.models.generateContentStream({
        model,
        contents: options.contents,
        config: {
          systemInstruction: options.system,
          temperature: options.temperature ?? 0.5,
          maxOutputTokens: options.maxOutputTokens ?? 1400,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          safetySettings: SAFETY_SETTINGS,
          httpOptions: { timeout: this.timeoutMs },
        },
      }),
    );

    let usage: AiUsage | undefined;
    for await (const chunk of stream) {
      const text = chunk.text;
      const chunkUsage = usageFrom(chunk);
      if (chunkUsage) usage = chunkUsage;
      if (text) yield { text };
    }
    if (usage) yield { text: '', usage };
  }

  async generateJson<T = unknown>(
    options: AiJsonOptions,
  ): Promise<{ data: T; raw: string; model: string; usage?: AiUsage }> {
    if (!this.client) throw new AiUnavailableError('AI_NOT_CONFIGURED', 'Gemini is not configured');
    const { result: response, model } = await this.withModel((modelName) =>
      this.client!.models.generateContent({
        model: modelName,
        contents: options.prompt,
        config: {
          systemInstruction: options.system,
          temperature: options.temperature ?? 0.3,
          maxOutputTokens: options.maxOutputTokens ?? 3000,
          responseMimeType: 'application/json',
          responseJsonSchema: options.schema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          safetySettings: SAFETY_SETTINGS,
          httpOptions: { timeout: this.timeoutMs },
        },
      }),
    );

    const raw = response.text ?? '';
    if (!raw.trim()) {
      throw new AiUnavailableError('AI_EMPTY_RESPONSE', 'Gemini returned an empty response');
    }
    try {
      const data = JSON.parse(raw) as T;
      return { data, raw, model, usage: usageFrom(response) };
    } catch (error) {
      throw new AiUnavailableError('AI_INVALID_JSON', 'Gemini returned malformed JSON', error);
    }
  }
}
