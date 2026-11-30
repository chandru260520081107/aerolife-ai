import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Notice, SkeletonCard, TextInput } from '../components/ui';

function ArticleView({ slug, onBack }: { slug: string; onBack: () => void }) {
  const article = useQuery({ queryKey: ['knowledge-article', slug], queryFn: () => api.knowledge.article(slug), staleTime: 10 * 60_000 });

  return (
    <div>
      <Button variant="ghost" className="mb-4" onClick={onBack}>
        ← All articles
      </Button>
      {article.isLoading ? (
        <SkeletonCard lines={8} />
      ) : article.isError ? (
        <ErrorState message="Could not load this article." onRetry={() => void article.refetch()} />
      ) : article.data ? (
        <article className="mx-auto max-w-3xl">
          <Card>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {article.data.article.tags.map((tag) => (
                <Badge key={tag} tone="neutral">
                  {tag}
                </Badge>
              ))}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-forest-950">{article.data.article.title}</h1>
            <p className="mt-1 text-sm text-forest-600">
              {article.data.article.readingMinutes} min read · reviewed editorial content
            </p>
            <p className="mt-4 text-base leading-relaxed text-forest-800">{article.data.article.summary}</p>

            <div className="mt-6 space-y-5">
              {article.data.article.sections.map((section) => (
                <section key={section.heading}>
                  <h2 className="text-base font-semibold text-forest-950">{section.heading}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-forest-700">{section.body}</p>
                </section>
              ))}
            </div>

            {article.data.article.sources.length > 0 ? (
              <div className="mt-7 border-t border-forest-100 pt-4">
                <h2 className="text-sm font-semibold text-forest-950">Sources</h2>
                <ul className="mt-2 space-y-1.5">
                  {article.data.article.sources.map((source) => (
                    <li key={source.url} className="text-sm">
                      <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-forest-700 underline hover:text-forest-900">
                        {source.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="mt-6 text-xs text-forest-600">
              General environmental information, not medical or safety advice. Follow local authorities during severe episodes.
            </p>
          </Card>
        </article>
      ) : null}
    </div>
  );
}

export function KnowledgePage() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{ text: string; source: string; articles: Array<{ slug: string; title: string }> } | null>(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');

  const articles = useQuery({
    queryKey: ['knowledge', query],
    queryFn: () => api.knowledge.list(query || undefined),
    staleTime: 5 * 60_000,
  });

  if (selected) return <ArticleView slug={selected} onBack={() => setSelected(null)} />;

  async function ask(e: FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    setAskError('');
    setAnswer(null);
    try {
      const r = await api.knowledge.ask(question.trim());
      setAnswer({ text: r.answer, source: r.source, articles: r.articles });
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Could not answer that question.');
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-forest-950">Knowledge center</h1>
        <p className="mt-1 max-w-3xl text-sm text-forest-700">
          Plain-language articles on AQI, pollutants, indoor sources, masks, ventilation and what forecasts can and cannot tell you — each with
          cited sources. Ask a question and the answer cites the articles it drew from.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div>
          <form
            className="mb-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(search.trim());
            }}
          >
            <Field label="Search articles" id="k-search">
              <TextInput id="k-search" type="search" value={search} onChange={setSearch} placeholder="e.g. winter smog, masks, AQI bands…" />
            </Field>
            <div className="flex items-end">
              <Button type="submit">Search</Button>
            </div>
          </form>

          {articles.isLoading ? (
            <SkeletonCard lines={6} />
          ) : articles.isError ? (
            <ErrorState message="Could not load articles." onRetry={() => void articles.refetch()} />
          ) : articles.data && articles.data.articles.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2">
              {articles.data.articles.map((a) => (
                <li key={a.slug}>
                  <button
                    type="button"
                    className="card h-full w-full p-5 text-left transition-shadow hover:shadow-raised"
                    onClick={() => setSelected(a.slug)}
                  >
                    <div className="flex flex-wrap gap-1.5">
                      {a.tags.map((tag) => (
                        <Badge key={tag} tone="neutral">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                    <h2 className="mt-2 text-sm font-semibold text-forest-950">{a.title}</h2>
                    <p className="mt-1.5 line-clamp-3 text-sm text-forest-700">{a.summary}</p>
                    <p className="mt-3 text-xs text-forest-600">{a.readingMinutes} min read</p>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No articles match" body="Try a different search term — nothing is shown because no article matched." />
          )}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Ask the knowledge base" subtitle="Answers cite the articles they come from" />
            <form onSubmit={ask} className="space-y-3">
              <Field label="Your question" id="k-question">
                <TextInput
                  id="k-question"
                  value={question}
                  onChange={setQuestion}
                  placeholder="Why does winter smog get worse at night?"
                  required
                />
              </Field>
              <Button type="submit" loading={asking} className="w-full">
                Ask
              </Button>
            </form>

            {askError ? <p className="mt-3 text-sm text-red-700" role="alert">{askError}</p> : null}

            {answer ? (
              <div className="mt-4 border-t border-forest-100 pt-4">
                <div className="mb-2 flex items-center gap-2">
                  <Badge tone={answer.source === 'gemini' ? 'info' : 'neutral'}>
                    {answer.source === 'gemini' ? 'Gemini' : 'Article library'}
                  </Badge>
                </div>
                <p className="text-sm leading-relaxed text-forest-800">{answer.text}</p>
                {answer.articles.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-forest-600">Based on</p>
                    <ul className="mt-1 space-y-1">
                      {answer.articles.map((a) => (
                        <li key={a.slug}>
                          <button type="button" className="text-left text-sm text-forest-700 underline hover:text-forest-900" onClick={() => setSelected(a.slug)}>
                            {a.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4">
              <Notice>
                Answers are general environmental information grounded in the article library — not medical advice, and never a guarantee about
                exposure or emissions.
              </Notice>
            </div>
          </Card>

          <Card>
            <CardHeader title="What the forecasts can't tell you" />
            <ul className="space-y-2 text-xs leading-relaxed text-forest-700">
              <li>• Forecasts are modelled estimates — they change as new data arrives.</li>
              <li>• AQI bands are communication tools, not individual risk predictions.</li>
              <li>• Hyperlocal pollution (next to a road) can differ sharply from the city average.</li>
              <li>• Health decisions belong with a clinician, not an app.</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
