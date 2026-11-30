/**
 * Typed API client for AEROLIFE AI.
 *
 * All requests are same-origin with `credentials: 'include'` (httpOnly JWT
 * cookie). Server error bodies are normalised into `ApiError` so pages can
 * show a real message instead of a generic failure.
 */
import type {
  Alert,
  AppMeta,
  AssistantEvent,
  Challenge,
  CommunitySummary,
  EnvironmentBundle,
  HealthStatus,
  ImpactSummary,
  IndoorAssessment,
  KnowledgeArticle,
  Place,
  Persona,
  ProfileResponse,
  RankedRecommendation,
  Routine,
  SavedLocation,
  TravelComparison,
  UserProfile,
} from '@aerolife/shared';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  get isAuth(): boolean {
    return this.status === 401;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const body = payload as { error?: { code?: string; message?: string; details?: unknown; requestId?: string } } | null;
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'UNKNOWN',
      body?.error?.message ?? `Request failed (${res.status}).`,
      body?.error?.details,
      body?.error?.requestId,
    );
  }
  return payload as T;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export interface PlaceQuery {
  latitude: number;
  longitude: number;
  name?: string;
  admin1?: string | null;
  country?: string | null;
  countryCode?: string | null;
  timezone?: string | null;
  standard?: 'cpcb' | 'us-epa';
}

function placeParams(place: PlaceQuery): URLSearchParams {
  const params = new URLSearchParams();
  params.set('latitude', String(place.latitude));
  params.set('longitude', String(place.longitude));
  if (place.name) params.set('name', place.name);
  if (place.admin1) params.set('admin1', place.admin1);
  if (place.country) params.set('country', place.country);
  if (place.countryCode) params.set('countryCode', place.countryCode);
  if (place.timezone) params.set('timezone', place.timezone);
  if (place.standard) params.set('standard', place.standard);
  return params;
}

export const api = {
  meta: () => request<AppMeta>('/api/meta'),
  health: () => request<HealthStatus>('/api/health'),

  auth: {
    register: (body: { email: string; password: string; displayName: string; persona: Persona; timezone?: string; location?: Place }) =>
      request<{ user: { id: string; email: string; displayName: string; persona: Persona } }>('/api/auth/register', {
        method: 'POST',
        ...json(body),
      }),
    login: (body: { email: string; password: string }) =>
      request<{ user: { id: string; email: string; displayName: string; persona: Persona } }>('/api/auth/login', {
        method: 'POST',
        ...json(body),
      }),
    logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
    me: () => request<ProfileResponse>('/api/auth/me'),
    deleteAccount: (password: string) => request<void>('/api/auth/account', { method: 'DELETE', ...json({ password }) }),
  },

  profile: {
    get: () => request<ProfileResponse>('/api/profile'),
    patch: (body: Partial<UserProfile>) => request<ProfileResponse>('/api/profile', { method: 'PATCH', ...json(body) }),
    export: () => request<Record<string, unknown>>('/api/profile/export'),
    deleteConversations: () => request<{ deleted: number }>('/api/profile/conversations', { method: 'DELETE' }),
  },

  locations: {
    list: () => request<{ locations: SavedLocation[] }>('/api/locations'),
    create: (body: { place: Place; label?: string; isPrimary?: boolean }) =>
      request<{ locations: SavedLocation[] }>('/api/locations', { method: 'POST', ...json(body) }),
    setPrimary: (id: string) => request<{ locations: SavedLocation[] }>(`/api/locations/${id}/primary`, { method: 'PATCH' }),
    remove: (id: string) => request<{ locations: SavedLocation[] }>(`/api/locations/${id}`, { method: 'DELETE' }),
  },

  environment: {
    search: (q: string) => request<{ results: Place[]; query: string }>(`/api/environment/search?${new URLSearchParams({ q })}`),
    bundle: (place: PlaceQuery) =>
      request<{ bundle: EnvironmentBundle; stale: boolean; cacheHit: boolean }>(`/api/environment?${placeParams(place)}`),
    brief: (place?: PlaceQuery) =>
      request<{
        brief: {
          headline: string;
          summary: string;
          aqi: number;
          category: string;
          dataMode: string;
          locationName: string;
          bestWindow: { start: string; end: string; meanAqi: number } | null;
          recommendations: RankedRecommendation[];
          dataGaps: string[];
          generatedAt: string;
        };
        alerts: Alert[];
        unreadAlerts: number;
        bundle: EnvironmentBundle;
      }>(`/api/environment/brief${place ? `?${placeParams(place)}` : ''}`),
  },

  assistant: {
    conversations: () => request<{ conversations: Array<{ id: string; title: string; updatedAt: string; messageCount: number }> }>('/api/assistant/conversations'),
    conversation: (id: string) =>
      request<{ conversation: { id: string; title: string; messages: Array<{ id: string; role: string; content: string; createdAt: string; meta?: unknown }> } }>(
        `/api/assistant/conversations/${id}`,
      ),
    deleteConversation: (id: string) => request<void>(`/api/assistant/conversations/${id}`, { method: 'DELETE' }),
    ask: (body: { message: string; location: Place; conversationId?: string }) =>
      request<{ text: string; source: 'gemini' | 'rules' | 'guard'; warnings: string[]; conversationId: string; meta: unknown }>(
        '/api/assistant/ask',
        { method: 'POST', ...json(body) },
      ),
    /**
     * Open an SSE stream. `onEvent` receives each parsed event; the returned
     * function aborts the stream.
     */
    chat(body: { message: string; location: Place; conversationId?: string }, onEvent: (event: AssistantEvent) => void): () => void {
      const controller = new AbortController();
      void (async () => {
        try {
          const res = await fetch('/api/assistant/chat', {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
          if (!res.ok || !res.body) {
            const text = await res.text().catch(() => '');
            let message = `Stream failed (${res.status}).`;
            try {
              const parsed = JSON.parse(text) as { error?: { message?: string } };
              message = parsed.error?.message ?? message;
            } catch {
              /* keep default */
            }
            onEvent({ type: 'error', code: 'STREAM_FAILED', message });
            return;
          }
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let sep: number;
            while ((sep = buffer.indexOf('\n\n')) >= 0) {
              const chunk = buffer.slice(0, sep);
              buffer = buffer.slice(sep + 2);
              for (const line of chunk.split('\n')) {
                if (!line.startsWith('data: ')) continue;
                try {
                  onEvent(JSON.parse(line.slice(6)) as AssistantEvent);
                } catch {
                  /* ignore malformed frame */
                }
              }
            }
          }
        } catch (error) {
          if ((error as Error).name !== 'AbortError') {
            onEvent({ type: 'error', code: 'STREAM_FAILED', message: 'The connection to the assistant was interrupted.' });
          }
        }
      })();
      return () => controller.abort();
    },
  },

  planner: {
    generate: (place?: Place) =>
      request<{ routine: Routine; source: 'gemini' | 'rules'; notice?: string }>('/api/planner/generate', {
        method: 'POST',
        ...(place ? json({ location: place }) : json({})),
      }),
    latest: () => request<{ routine: Routine | null }>('/api/planner/latest'),
    history: () => request<{ routines: Routine[] }>('/api/planner/history'),
    setItemStatus: (routineId: string, itemId: string, status: 'planned' | 'completed' | 'skipped') =>
      request<{ routine: Routine }>(`/api/planner/${routineId}/items/${itemId}`, { method: 'PATCH', ...json({ status }) }),
  },

  indoor: {
    assess: (place?: Place) =>
      request<{ assessment: IndoorAssessment }>('/api/indoor/assess', { method: 'POST', ...(place ? json({ location: place }) : json({})) }),
  },

  travel: {
    factors: () => request<{ factors: Array<{ mode: string; gramsPerKm: number; source: string }>; methodology: { formula: string; notes: string[] } }>('/api/travel/factors'),
    compare: (body: { origin: Place; destination: Place; departAt?: string; occupancy?: number }) =>
      request<{ comparison: TravelComparison }>('/api/travel/compare', { method: 'POST', ...json(body) }),
    log: (body: { mode: string; baselineMode?: string; distanceKm: number; occupancy?: number; label?: string }) =>
      request<{ record: unknown }>('/api/travel/log', { method: 'POST', ...json(body) }),
  },

  impact: {
    summary: (days = 90) => request<{ summary: ImpactSummary }>(`/api/impact/summary?days=${days}`),
    journey: (body: { mode: string; baselineMode?: string; distanceKm: number; label?: string }) =>
      request<{ record: unknown }>('/api/impact/journey', { method: 'POST', ...json(body) }),
    energy: (body: { label: string; kwhSaved: number; note?: string }) =>
      request<{ record: unknown }>('/api/impact/energy', { method: 'POST', ...json(body) }),
    recommendation: (body: { label: string; category?: string }) =>
      request<{ record: unknown }>('/api/impact/recommendation', { method: 'POST', ...json(body) }),
    exportUrl: (days = 90) => `/api/impact/export.csv?days=${days}`,
  },

  alerts: {
    list: () => request<{ alerts: Alert[]; unread: number }>('/api/alerts'),
    evaluate: (place?: Place) =>
      request<{ alerts: Alert[]; unread: number }>('/api/alerts/evaluate', { method: 'POST', ...(place ? json({ location: place }) : json({})) }),
    markAllRead: () => request<{ updated: number }>('/api/alerts/read-all', { method: 'POST' }),
    markRead: (id: string) => request<{ unread: number }>(`/api/alerts/${id}/read`, { method: 'POST' }),
  },

  community: {
    list: () => request<{ communities: CommunitySummary[] }>('/api/community'),
    create: (body: { name: string; city?: string; description?: string }) =>
      request<{ community: CommunitySummary }>('/api/community', { method: 'POST', ...json(body) }),
    detail: (id: string) =>
      request<{ community: CommunitySummary; challenges: Challenge[]; role: string | null }>(`/api/community/${id}`),
    join: (id: string) => request<{ community: CommunitySummary }>(`/api/community/${id}/join`, { method: 'POST' }),
    leave: (id: string) => request<{ community: CommunitySummary | null }>(`/api/community/${id}/leave`, { method: 'POST' }),
    inviteCode: (id: string) => request<{ code: string }>(`/api/community/${id}/invite`),
    createChallenge: (id: string, body: { title: string; description?: string; metric: string; targetValue: number; unit: string; startsOn: string; endsOn: string }) =>
      request<{ challenge: Challenge }>(`/api/community/${id}/challenges`, { method: 'POST', ...json(body) }),
    joinChallenge: (challengeId: string) => request<{ joined: boolean }>(`/api/community/challenges/${challengeId}/join`, { method: 'POST' }),
    contribute: (challengeId: string, body: { amount: number; note?: string }) =>
      request<{ challenge: Challenge; totalContribution: number }>(`/api/community/challenges/${challengeId}/contribute`, {
        method: 'POST',
        ...json(body),
      }),
    joinByCode: (code: string) => request<{ community: CommunitySummary }>('/api/community/join', { method: 'POST', ...json({ code }) }),
  },

  knowledge: {
    list: (q?: string) =>
      request<{ articles: Array<Pick<KnowledgeArticle, 'slug' | 'title' | 'summary' | 'readingMinutes' | 'tags'>> }>(
        `/api/knowledge/articles${q ? `?${new URLSearchParams({ q })}` : ''}`,
      ),
    article: (slug: string) => request<{ article: KnowledgeArticle }>(`/api/knowledge/articles/${slug}`),
    ask: (question: string) =>
      request<{ answer: string; source: 'gemini' | 'library'; articles: Array<{ slug: string; title: string }> }>('/api/knowledge/ask', {
        method: 'POST',
        ...json({ question }),
      }),
  },
};
