import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useApp } from '../state/app';
import { aqiColor, formatAqi, formatTime, greeting, relativeTime } from '../lib/format';
import { Badge, Card, CardHeader, DataBadge, EmptyState, ErrorState, LinkButton, Notice, SkeletonCard } from '../components/ui';
import { AqiGauge, ForecastChart } from '../components/viz';

export function OverviewPage() {
  const { user, location, meta } = useApp();

  const brief = useQuery({
    queryKey: ['brief', location.latitude, location.longitude],
    queryFn: () => api.environment.brief(),
    staleTime: 60_000,
  });

  const env = useQuery({
    queryKey: ['environment', location.latitude, location.longitude],
    queryFn: () => api.environment.bundle({
      latitude: location.latitude,
      longitude: location.longitude,
      name: location.name,
      admin1: location.admin1,
      country: location.country,
      countryCode: location.countryCode,
      timezone: location.timezone,
    }),
    staleTime: 60_000,
  });

  const routine = useQuery({ queryKey: ['planner-latest'], queryFn: api.planner.latest, staleTime: 5 * 60_000 });
  const impact = useQuery({ queryKey: ['impact-summary'], queryFn: () => api.impact.summary(30), staleTime: 5 * 60_000 });
  const communities = useQuery({ queryKey: ['communities'], queryFn: api.community.list, enabled: !!user, staleTime: 5 * 60_000 });

  const bundle = env.data?.bundle;
  const aqi = bundle?.current.aqi;

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      {/* Top section: greeting, AQI, weather, notifications */}
      <section className="mb-6" aria-labelledby="greeting">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 id="greeting" className="text-2xl font-bold tracking-tight text-forest-950 sm:text-3xl">
              {greeting()}, {user?.displayName?.split(' ')[0] ?? 'there'}
            </h1>
            <p className="mt-1 text-sm text-forest-700">
              {location.name}
              {location.admin1 && location.admin1 !== location.name ? `, ${location.admin1}` : ''} · updated{' '}
              {bundle ? relativeTime(bundle.current.observedAt ?? bundle.sources[0]?.fetchedAt ?? null) : '…'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {bundle ? <DataBadge mode={bundle.sources.some((s) => s.mode === 'mock') ? 'mock' : bundle.sources.some((s) => s.mode === 'stale') ? 'stale' : 'live'} /> : null}
            <LinkButton to="/air">Open live dashboard</LinkButton>
          </div>
        </div>
      </section>

      {env.isError ? (
        <div className="mb-6">
          <ErrorState
            message="Environmental data could not be loaded. No readings are shown because none were received."
            onRetry={() => void env.refetch()}
          />
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* AQI gauge + weather */}
        <Card className="lg:col-span-1" aria-busy={env.isLoading}>
          <CardHeader title="Air quality now" subtitle={bundle ? `${bundle.current.aqi.standardLabel} · ${bundle.current.aqi.dominantPollutant ? `dominated by ${bundle.current.aqi.dominantPollutant.replace('_', '.')}` : 'dominant pollutant unknown'}` : 'Loading…'} />
          {env.isLoading || !aqi ? (
            <div className="grid place-items-center py-6">
              <div className="size-40 animate-[skeleton_1.6s_ease-in-out_infinite] rounded-full bg-forest-100" />
            </div>
          ) : (
            <>
              <div className="flex justify-center">
                <AqiGauge value={aqi.index} category={aqi.category} color={aqiColor(aqi.index).hex} standardLabel={aqi.standardLabel} advice={aqi.advice} />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-forest-100 pt-4 text-center">
                <div>
                  <dt className="text-xs text-forest-600">Temperature</dt>
                  <dd className="text-sm font-semibold text-forest-950">
                    {bundle.current.weather.temperatureC != null ? `${bundle.current.weather.temperatureC.toFixed(1)}°C` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-forest-600">Humidity</dt>
                  <dd className="text-sm font-semibold text-forest-950">{bundle.current.weather.humidityPct != null ? `${Math.round(bundle.current.weather.humidityPct)}%` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-forest-600">Wind</dt>
                  <dd className="text-sm font-semibold text-forest-950">
                    {bundle.current.weather.windSpeedKmh != null ? `${Math.round(bundle.current.weather.windSpeedKmh)} km/h` : '—'}
                    {bundle.current.weather.windDirectionLabel ? ` ${bundle.current.weather.windDirectionLabel}` : ''}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-forest-600">{bundle.current.weather.weatherLabel}</p>
            </>
          )}
        </Card>

        {/* Today's recommendation */}
        <Card className="lg:col-span-2" aria-busy={brief.isLoading}>
          <CardHeader
            title={brief.data?.brief.headline ?? "Today's guidance"}
            subtitle={brief.data ? `Generated ${relativeTime(brief.data.brief.generatedAt)} · ${brief.data.brief.dataMode === 'mock' ? 'from mock data' : brief.data.brief.dataMode}` : 'Loading…'}
            action={<LinkButton to="/planner" variant="ghost">Full plan</LinkButton>}
          />
          {brief.isLoading ? (
            <div className="space-y-3">
              <div className="h-4 w-3/4 animate-[skeleton_1.6s_ease-in-out_infinite] rounded bg-forest-100" />
              <div className="h-4 w-2/3 animate-[skeleton_1.6s_ease-in-out_infinite] rounded bg-forest-100" />
            </div>
          ) : brief.isError ? (
            <ErrorState message="Guidance is unavailable right now." onRetry={() => void brief.refetch()} />
          ) : brief.data ? (
            <>
              <p className="text-sm text-forest-800">{brief.data.brief.summary}</p>
              {brief.data.brief.recommendations.length > 0 ? (
                <ol className="mt-4 space-y-3">
                  {brief.data.brief.recommendations.slice(0, 3).map((rec, i) => (
                    <li key={rec.id} className="rounded-xl border border-forest-100 bg-forest-50/60 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-forest-950">
                          <span className="mr-1.5 text-forest-500">{i + 1}.</span>
                          {rec.title}
                        </p>
                        <Badge tone={rec.cost.level === 'free' ? 'good' : rec.cost.level === 'low' ? 'info' : 'warn'}>{rec.cost.level}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-forest-700">{rec.action}</p>
                      <p className="mt-1.5 text-xs text-forest-600">
                        <strong>Why:</strong> {rec.why} <strong>When:</strong> {rec.when}
                      </p>
                      <p className="mt-1 text-xs text-forest-600">
                        <strong>Impact:</strong> {rec.impact.summary} <span className="text-forest-500">(confidence: {rec.impact.confidence})</span>
                      </p>
                      <p className="mt-1 text-[11px] text-forest-500">
                        Ranked #{i + 1} — {rec.rankExplanation}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <Notice>No specific actions are recommended for current conditions — normal routine is reasonable.</Notice>
              )}
              {brief.data.brief.dataGaps.length > 0 ? (
                <p className="mt-3 text-xs text-forest-600">Data gaps: {brief.data.brief.dataGaps.join('; ')}.</p>
              ) : null}
            </>
          ) : null}
        </Card>
      </div>

      {/* Main section: chart + routine */}
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2" aria-busy={env.isLoading}>
          <CardHeader
            title="Pollution trend — next 24 hours"
            subtitle="Hourly forecast from the provider; gaps mean no data, not zero"
            action={<LinkButton to="/air" variant="ghost">Details</LinkButton>}
          />
          {env.isLoading ? (
            <div className="h-56 animate-[skeleton_1.6s_ease-in-out_infinite] rounded-xl bg-forest-100" />
          ) : bundle ? (
            <ForecastChart points={bundle.forecast} timezone={bundle.location.timezone} height={224} />
          ) : (
            <EmptyState title="No forecast" body="The provider did not return forecast data for this location." />
          )}
        </Card>

        <Card aria-busy={routine.isLoading}>
          <CardHeader title="Today's routine" subtitle={routine.data?.routine ? `${routine.data.routine.items.filter((i) => i.status === 'completed').length}/${routine.data.routine.items.length} completed` : 'Loading…'} action={<LinkButton to="/planner" variant="ghost">Planner</LinkButton>} />
          {routine.isLoading ? (
            <SkeletonCard lines={3} />
          ) : routine.data?.routine ? (
            <ol className="space-y-2.5">
              {routine.data.routine.items.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 text-sm">
                  <span className="w-14 shrink-0 text-xs font-semibold tabular-nums text-forest-600">{formatTime(item.startTime, location.timezone ?? undefined)}</span>
                  <span className={`min-w-0 ${item.status === 'completed' ? 'text-forest-500 line-through' : 'text-forest-900'}`}>
                    {item.activity}
                    {item.aqiAtTime != null ? <span className="ml-1 text-xs text-forest-600">(AQI ≈ {formatAqi(item.aqiAtTime)})</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState title="No routine yet" body="Generate a pollution-aware plan for today." action={<LinkButton to="/planner" variant="primary">Generate plan</LinkButton>} />
          )}
        </Card>
      </div>

      {/* Lower section: indoor, travel, impact, community */}
      <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader title="Indoor air" />
          <p className="text-sm text-forest-700">Ventilation and filtration advice based on outdoor levels and your home profile.</p>
          <LinkButton to="/indoor" className="mt-3">Check indoor air</LinkButton>
        </Card>

        <Card>
          <CardHeader title="Travel smarter" />
          <p className="text-sm text-forest-700">Compare walking, transit and car options with documented emission factors.</p>
          <LinkButton to="/travel" className="mt-3">Compare a trip</LinkButton>
        </Card>

        <Card aria-busy={impact.isLoading}>
          <CardHeader title="Your impact (30 days)" />
          {impact.isLoading ? (
            <div className="h-8 w-24 animate-[skeleton_1.6s_ease-in-out_infinite] rounded bg-forest-100" />
          ) : impact.data ? (
            <>
              <p className="text-2xl font-bold text-forest-950">{impact.data.summary.totalCo2eSavedKg.toFixed(1)} kg</p>
              <p className="text-xs text-forest-600">estimated CO₂e avoided · {impact.data.summary.totalJourneys} journeys logged</p>
              <p className="mt-2 text-[11px] text-forest-500">{impact.data.summary.confidenceNote}</p>
            </>
          ) : (
            <p className="text-sm text-forest-600">No activity recorded yet.</p>
          )}
          <LinkButton to="/impact" className="mt-3">Open dashboard</LinkButton>
        </Card>

        <Card aria-busy={communities.isLoading}>
          <CardHeader title="Community" />
          {communities.isLoading ? (
            <div className="h-8 w-28 animate-[skeleton_1.6s_ease-in-out_infinite] rounded bg-forest-100" />
          ) : communities.data && communities.data.communities.length > 0 ? (
            <ul className="space-y-1.5 text-sm text-forest-700">
              {communities.data.communities.slice(0, 2).map((c) => (
                <li key={c.id}>
                  {c.name} · {c.memberCount} members
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-forest-600">Join or create a neighbourhood challenge.</p>
          )}
          <LinkButton to="/community" className="mt-3">Community hub</LinkButton>
        </Card>
      </div>

      {/* Data provenance footer */}
      {bundle ? (
        <Card className="mt-5">
          <CardHeader title="Where these numbers come from" />
          <ul className="space-y-2">
            {bundle.sources.map((source) => (
              <li key={source.provider} className="flex flex-wrap items-center gap-2 text-sm text-forest-700">
                <DataBadge mode={source.mode} />
                <a href={source.providerUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-forest-800 underline">
                  {source.provider}
                </a>
                <span className="text-forest-600">· {source.model} · {source.licence}</span>
                <span className="text-xs text-forest-500">fetched {relativeTime(source.fetchedAt)}</span>
                {source.note ? <span className="text-xs text-forest-500">— {source.note}</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-forest-600">
            AQI standard: {aqi?.standardLabel ?? '—'}. {aqi?.basis} {meta ? `Provider configuration: ${meta.data.airProvider}.` : null}
          </p>
        </Card>
      ) : null}
    </div>
  );
}
