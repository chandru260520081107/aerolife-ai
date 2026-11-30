import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { categoriesFor, POLLUTANTS, type AqiStandard } from '@aerolife/shared';
import { api } from '../lib/api';
import { useApp } from '../state/app';
import { aqiColor, formatAqi, formatTime, relativeTime } from '../lib/format';
import { Badge, Card, CardHeader, DataBadge, EmptyState, ErrorState, Notice, Select } from '../components/ui';
import { CategoryLegend, ForecastChart, HistoryChart, PollutantGrid } from '../components/viz';

/* ------------------------------- Map panel ------------------------------- */

function LocationMap({ lat, lon, label, aqi }: { lat: number; lon: number; label: string; aqi: number | null }) {
  // Static map tile (OpenStreetMap raster, no API key) with a marker.
  // Kept as an <img> so no map SDK or key is required; it degrades gracefully.
  const zoom = 11;
  const n = 2 ** zoom;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="grid h-64 place-items-center rounded-xl border border-dashed border-forest-200 bg-forest-50 text-center text-sm text-forest-600">
        <div>
          <p className="font-semibold text-forest-800">{label}</p>
          <p className="mt-1 tabular-nums">{lat.toFixed(4)}, {lon.toFixed(4)}</p>
          <p className="mt-1 text-xs">Map tiles unavailable offline — coordinates shown instead.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-64 overflow-hidden rounded-xl border border-forest-100">
      <img
        src={`https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`}
        alt={`Map centre: ${label}`}
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
        loading="lazy"
      />
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full" aria-hidden>
        <div
          className="grid size-9 place-items-center rounded-full border-2 border-white text-xs font-bold text-white shadow-raised"
          style={{ background: aqi != null ? aqiColor(aqi).hex : '#255a4a' }}
        >
          {aqi != null ? formatAqi(aqi) : '?'}
        </div>
      </div>
      <p className="absolute bottom-2 left-2 rounded-md bg-white/90 px-2 py-1 text-[11px] text-forest-700">
        © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors
      </p>
    </div>
  );
}

/* -------------------------------- Page ---------------------------------- */

export function AirQualityPage() {
  const { location } = useApp();
  const [standard, setStandard] = useState<'cpcb' | 'us-epa'>('cpcb');
  const [tab, setTab] = useState<'forecast' | 'history'>('forecast');

  const env = useQuery({
    queryKey: ['environment', location.latitude, location.longitude, standard],
    queryFn: () =>
      api.environment.bundle({
        latitude: location.latitude,
        longitude: location.longitude,
        name: location.name,
        admin1: location.admin1,
        country: location.country,
        countryCode: location.countryCode,
        timezone: location.timezone,
        standard,
      }),
    staleTime: 60_000,
  });

  const bundle = env.data?.bundle;
  const aqi = bundle?.current.aqi;
  const bands = useMemo(() => categoriesFor(standard as AqiStandard), [standard]);

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-forest-950">Live air quality</h1>
          <p className="mt-1 text-sm text-forest-700">
            {location.name} · {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)} · standard{' '}
            <Select
              id="aqi-standard"
              value={standard}
              onChange={(v) => setStandard(v as 'cpcb' | 'us-epa')}
              options={[
                { value: 'cpcb', label: 'CPCB National AQI (India)' },
                { value: 'us-epa', label: 'US EPA AQI' },
              ]}
            />
          </p>
        </div>
        <div className="flex items-center gap-2">
          {bundle ? (
            <DataBadge mode={bundle.sources.some((s) => s.mode === 'mock') ? 'mock' : bundle.sources.some((s) => s.mode === 'stale') ? 'stale' : 'live'} />
          ) : null}
          <button type="button" className="btn-secondary" onClick={() => void env.refetch()} disabled={env.isFetching}>
            {env.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {env.isError ? (
        <div className="mb-5">
          <ErrorState
            title="Readings unavailable"
            message="The environmental provider did not respond. Nothing is displayed because no reading was received — check the last successful update below or try again."
            onRetry={() => void env.refetch()}
          />
        </div>
      ) : null}

      {env.isLoading ? (
        <div className="grid gap-5 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card h-64 animate-[skeleton_1.6s_ease-in-out_infinite] p-5" aria-busy="true">
              <div className="h-5 w-1/3 rounded bg-forest-100" />
              <div className="mt-4 h-32 rounded-xl bg-forest-100" />
            </div>
          ))}
        </div>
      ) : bundle && aqi ? (
        <>
          {bundle.sources.some((s) => s.mode === 'mock') ? (
            <div className="mb-5">
              <Notice tone="warn">
                <strong>Synthetic data.</strong> This deployment runs in mock mode: readings below are generated for development and are not real
                measurements. Set <code className="font-mono">DATA_MODE=live</code> with provider access for genuine readings.
              </Notice>
            </div>
          ) : null}
          {bundle.sources.some((s) => s.mode === 'stale') ? (
            <div className="mb-5">
              <Notice tone="warn">
                <strong>Stale data.</strong> The most recent successful update is older than expected — values below may no longer reflect current
                conditions.
              </Notice>
            </div>
          ) : null}
          {bundle.unavailable.length > 0 ? (
            <div className="mb-5">
              <Notice>
                <strong>Not available from the provider:</strong> {bundle.unavailable.join(', ')}. These fields are left blank rather than estimated.
              </Notice>
            </div>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-3">
            {/* Big AQI + advice */}
            <Card>
              <CardHeader
                title="Current index"
                subtitle={`${aqi.standardLabel}${bundle.current.isForecast ? ' · modelled estimate for this hour' : ' · observed/modelled'}`}
              />
              <div className="flex items-baseline gap-3">
                <span className="text-6xl font-bold tabular-nums" style={{ color: aqiColor(aqi.index).hex }}>
                  {formatAqi(aqi.index)}
                </span>
                <span className="text-lg font-semibold text-forest-800">{aqi.category}</span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-forest-100" role="img" aria-label={`AQI ${aqi.index} on a 0–500 scale`}>
                <div className="h-full rounded-full" style={{ width: `${Math.min(100, (aqi.index / 500) * 100)}%`, background: aqiColor(aqi.index).hex }} />
              </div>
              <p className="mt-3 text-sm text-forest-800">{aqi.advice}</p>
              <dl className="mt-4 space-y-1.5 border-t border-forest-100 pt-3 text-xs text-forest-700">
                <div className="flex justify-between gap-2">
                  <dt>Dominant pollutant</dt>
                  <dd className="font-semibold">{aqi.dominantPollutant ? aqi.dominantPollutant.replace('_', '.').toUpperCase() : 'unknown'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Observed at</dt>
                  <dd className="font-semibold">{formatTime(bundle.current.observedAt, bundle.location.timezone)} {bundle.current.observedAt ? `(${relativeTime(bundle.current.observedAt)})` : ''}</dd>
                </div>
              </dl>
              <p className="mt-3 text-[11px] leading-relaxed text-forest-600">{aqi.basis}</p>
              <CategoryLegend bands={bands} />
            </Card>

            {/* Map */}
            <Card>
              <CardHeader title="Location" subtitle={bundle.location.timezone} />
              <LocationMap lat={bundle.location.latitude} lon={bundle.location.longitude} label={bundle.location.name} aqi={aqi.index} />
              <p className="mt-3 text-xs text-forest-600">
                Stagnation risk: <strong className="capitalize">{bundle.stagnationRisk.level}</strong> — {bundle.stagnationRisk.explanation}
              </p>
            </Card>

            {/* Pollutants */}
            <Card>
              <CardHeader title="Pollutants" subtitle="Concentrations as reported; blanks mean not reported" />
              <PollutantGrid pollutants={bundle.current.pollutants} />
              <ul className="mt-3 space-y-1 text-[11px] text-forest-600">
                {POLLUTANTS.map((p) => (
                  <li key={p.key}>
                    <strong>{p.shortLabel}</strong> — {p.description}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* Forecast / history */}
          <Card className="mt-5">
            <CardHeader
              title={tab === 'forecast' ? 'Forecast — next 48 hours' : 'Recent history'}
              subtitle={tab === 'forecast' ? 'Modelled hourly AQI; predictions are not certainties' : 'Past readings where the provider supplies them'}
              action={
                <div role="tablist" aria-label="Chart view" className="inline-flex rounded-lg border border-forest-200 p-0.5">
                  {(['forecast', 'history'] as const).map((t) => (
                    <button
                      key={t}
                      role="tab"
                      type="button"
                      aria-selected={tab === t}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === t ? 'bg-forest-900 text-white' : 'text-forest-700 hover:bg-forest-50'}`}
                      onClick={() => setTab(t)}
                    >
                      {t === 'forecast' ? 'Forecast' : 'History'}
                    </button>
                  ))}
                </div>
              }
            />
            {tab === 'forecast' ? (
              bundle.forecast.length > 0 ? (
                <>
                  <ForecastChart points={bundle.forecast} timezone={bundle.location.timezone} height={280} />
                  <p className="mt-2 text-xs text-forest-600">
                    Forecast means from {formatTime(bundle.forecast[0]?.time, bundle.location.timezone)} onward. Forecasts can change — re-check
                    before acting.
                  </p>
                </>
              ) : (
                <EmptyState title="No forecast available" body="The provider returned no forecast points for this location." />
              )
            ) : bundle.history.length > 0 ? (
              <HistoryChart points={bundle.history} timezone={bundle.location.timezone} />
            ) : (
              <EmptyState title="No history available" body="This provider does not supply historical readings for the selected window." />
            )}
          </Card>

          {/* Alerts */}
          {bundle.alerts.length > 0 ? (
            <Card className="mt-5">
              <CardHeader title="Active alerts" subtitle="Generated from thresholds and forecast deterioration" />
              <ul className="space-y-2.5">
                {bundle.alerts.map((alert) => (
                  <li key={alert.id} className="rounded-xl border border-forest-100 p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={alert.severity === 'critical' ? 'bad' : alert.severity === 'warning' ? 'warn' : 'info'}>{alert.severity}</Badge>
                      <span className="text-sm font-semibold text-forest-950">{alert.title}</span>
                      <span className="ml-auto text-xs text-forest-500">{relativeTime(alert.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-sm text-forest-700">{alert.body}</p>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
