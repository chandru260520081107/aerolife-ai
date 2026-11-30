import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AssistantEvent, Place } from '@aerolife/shared';
import { api } from '../lib/api';
import { useApp } from '../state/app';
import { relativeTime } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Notice } from '../components/ui';

interface DisplayMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: 'gemini' | 'rules' | 'guard';
  warnings?: string[];
  streaming?: boolean;
}

const SUGGESTIONS = [
  'I need to travel to college and go for a walk tomorrow — what should I do?',
  'The pollution is high today. When is the best window to exercise outdoors?',
  'My child has asthma and we cook with gas. How should we ventilate today?',
  'Compare my commute options and explain the trade-offs.',
];

function SourceBadge({ source, aiConfigured }: { source?: DisplayMessage['source']; aiConfigured: boolean }) {
  if (!source) return null;
  if (source === 'gemini') return <Badge tone="info">Gemini</Badge>;
  if (source === 'guard') return <Badge tone="warn">Safety guard</Badge>;
  return <Badge tone="neutral">{aiConfigured ? 'Rules fallback' : 'Rules engine (AI not configured)'}</Badge>;
}

export function AssistantPage() {
  const { location, meta, user } = useApp();
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [contextMeta, setContextMeta] = useState<{ locationName: string; aqi: number; category: string; dataMode: string; dataGaps: string[] } | null>(null);
  const abortRef = useRef<(() => void) | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const conversations = useQuery({
    queryKey: ['assistant-conversations'],
    queryFn: api.assistant.conversations,
    staleTime: 30_000,
  });

  // Auto-scroll to newest content while streaming.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const place: Place = useMemo(
    () => ({
      name: location.name,
      admin1: location.admin1,
      country: location.country,
      countryCode: location.countryCode,
      latitude: location.latitude,
      longitude: location.longitude,
      timezone: location.timezone,
    }),
    [location],
  );

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || busy) return;
      setBusy(true);
      setStreamError('');
      setInput('');

      const userMsg: DisplayMessage = { id: `u-${Date.now()}`, role: 'user', content: message };
      const assistantId = `a-${Date.now()}`;
      setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '', streaming: true }]);

      let finalText = '';
      let finished = false;
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (watchdog) clearTimeout(watchdog);
        setBusy(false);
        abortRef.current = null;
      };

      const stop = api.assistant.chat({ message, location: place }, (event: AssistantEvent) => {
        if (event.type === 'meta') {
          setContextMeta({
            locationName: event.context.locationName,
            aqi: event.context.aqi,
            category: event.context.category,
            dataMode: event.context.dataMode,
            dataGaps: event.context.dataGaps,
          });
        } else if (event.type === 'token') {
          finalText += event.text;
          setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: finalText } : m)));
        } else if (event.type === 'done') {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: finalText, streaming: false, source: event.source, warnings: event.warnings } : m)),
          );
          void conversations.refetch();
          finish();
        } else if (event.type === 'error') {
          setStreamError(event.message);
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          finish();
        }
      });
      abortRef.current = stop;

      // Safety net: if the connection dies without a terminal event, unblock the UI.
      watchdog = setTimeout(() => {
        if (finished) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && m.streaming
              ? { ...m, streaming: false, content: m.content || 'The connection ended before a reply arrived. Please try again.' }
              : m,
          ),
        );
        finish();
      }, 60_000);
    },
    [busy, place, conversations],
  );

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }

  const aiConfigured = meta?.ai.configured ?? false;

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-forest-950">AI assistant</h1>
        <p className="mt-1 max-w-3xl text-sm text-forest-700">
          Answers use your selected location, live readings, forecast and your saved profile.{' '}
          {aiConfigured ? (
            <>Reasoning runs on {meta?.ai.model} on the server — never in the browser.</>
          ) : (
            <>
              <strong>Gemini is not configured on this deployment</strong>, so replies come from a deterministic rules engine and are labelled
              “Rules engine” — never as AI.
            </>
          )}
        </p>
      </div>

      {!aiConfigured ? (
        <div className="mb-4">
          <Notice tone="info">
            To enable Gemini: set <code className="font-mono">GEMINI_API_KEY</code> in the server environment (locally in <code className="font-mono">.env</code>, in production
            via Google Secret Manager) and restart. The key never reaches the browser.
          </Notice>
        </div>
      ) : null}

      {contextMeta ? (
        <div className="mb-4">
          <Notice>
            Context used: <strong>{contextMeta.locationName}</strong> · AQI {contextMeta.aqi} ({contextMeta.category}) · data mode{' '}
            <strong>{contextMeta.dataMode}</strong>
            {contextMeta.dataGaps.length > 0 ? ` · gaps: ${contextMeta.dataGaps.join(', ')}` : ''}. The assistant is told to state when data is
            missing rather than guess.
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        {/* Chat */}
        <Card className="flex min-h-[60vh] flex-col p-0 overflow-hidden">
          <div className="border-b border-forest-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-forest-950">Conversation</h2>
            <p className="text-xs text-forest-600">Stored in your account — delete any time from Settings.</p>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite" aria-busy={busy}>
            {messages.length === 0 ? (
              <div className="py-6">
                <EmptyState
                  title="Ask anything about air quality and your day"
                  body="Try one of these, or write your own:"
                />
                <ul className="mt-3 space-y-2">
                  {SUGGESTIONS.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        className="w-full rounded-xl border border-forest-200 bg-white px-3.5 py-2.5 text-left text-sm text-forest-800 hover:border-forest-400 hover:bg-forest-50"
                        onClick={() => void send(s)}
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                      m.role === 'user' ? 'bg-forest-900 text-white' : 'border border-forest-100 bg-forest-50 text-forest-950'
                    }`}
                  >
                    {m.role === 'assistant' ? (
                      <div className="mb-1.5 flex items-center gap-2">
                        <SourceBadge source={m.source} aiConfigured={aiConfigured} />
                        {m.warnings && m.warnings.length > 0 ? <Badge tone="warn">{m.warnings.join(', ')}</Badge> : null}
                      </div>
                    ) : null}
                    <div className="whitespace-pre-wrap leading-relaxed">
                      {m.content || (m.streaming ? <span className="text-forest-500">Thinking…</span> : '')}
                      {m.streaming ? <span aria-hidden className="ml-0.5 inline-block w-1.5 animate-pulse">▍</span> : null}
                    </div>
                  </div>
                </div>
              ))
            )}
            {streamError ? <ErrorState message={streamError} /> : null}
          </div>

          <form onSubmit={onSubmit} className="border-t border-forest-100 p-4">
            <label htmlFor="chat-input" className="sr-only">
              Message the assistant
            </label>
            <div className="flex gap-2">
              <textarea
                id="chat-input"
                ref={textareaRef}
                className="field min-h-12 flex-1 resize-y"
                rows={2}
                maxLength={4000}
                placeholder="Ask about today's air quality, your commute, exercise timing…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                disabled={busy}
              />
              <div className="flex flex-col justify-end gap-2">
                <Button type="submit" disabled={busy || input.trim().length === 0} loading={busy}>
                  Send
                </Button>
                {busy && abortRef.current ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      abortRef.current?.();
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.streaming
                            ? { ...m, streaming: false, content: m.content || 'Stopped before a reply arrived.' }
                            : m,
                        ),
                      );
                      setBusy(false);
                      abortRef.current = null;
                    }}
                  >
                    Stop
                  </Button>
                ) : null}
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-forest-600">
              Enter to send, Shift+Enter for a new line. Limit {meta?.limits.maxMessageChars ?? 4000} chars ·{' '}
              {meta ? `${meta.limits.aiPerMinute}/min` : 'rate-limited'}.
            </p>
          </form>
        </Card>

        {/* Sidebar: history + limits */}
        <div className="space-y-5">
          <Card>
            <CardHeader title="Recent conversations" />
            {conversations.isLoading ? (
              <p className="text-sm text-forest-600">Loading…</p>
            ) : conversations.data && conversations.data.conversations.length > 0 ? (
              <ul className="space-y-1.5">
                {conversations.data.conversations.slice(0, 8).map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="w-full rounded-lg px-2.5 py-2 text-left text-sm hover:bg-forest-50"
                      onClick={() => {
                        void (async () => {
                          try {
                            const detail = await api.assistant.conversation(c.id);
                            setMessages(
                              detail.conversation.messages.map((m) => ({
                                id: m.id,
                                role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
                                content: m.content,
                              })),
                            );
                          } catch {
                            /* conversation may have been deleted */
                          }
                        })();
                      }}
                    >
                      <span className="block truncate font-medium text-forest-900">{c.title}</span>
                      <span className="text-xs text-forest-500">{relativeTime(c.updatedAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-forest-600">No conversations yet.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Honesty rules" />
            <ul className="space-y-2 text-xs leading-relaxed text-forest-700">
              <li>• Never invents AQI values — uses the readings shown in the app.</li>
              <li>• Says “I don't have that data” when a reading is missing.</li>
              <li>• No medical diagnoses; general environmental guidance only.</li>
              <li>• No guaranteed emission or exposure savings.</li>
              <li>• Prompt-injection attempts are blocked by a safety guard.</li>
            </ul>
            <p className="mt-3 text-[11px] text-forest-600">
              {user ? 'Conversations are private to your account.' : null} {meta?.ai.disclosure}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
