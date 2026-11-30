import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { Place, TravelMode } from '@aerolife/shared';
import { ApiError, api } from '../lib/api';
import { useApp } from '../state/app';
import { formatNumber } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Notice, TextInput } from '../components/ui';
import { EmissionsBars } from '../components/viz';

const MODE_LABEL: Record<TravelMode, string> = {
  walk: 'Walking',
  cycle: 'Cycling',
  bus: 'City bus',
  metro: 'Metro / rail',
  car_petrol: 'Petrol car',
  car_diesel: 'Diesel car',
  car_ev: 'Electric car',
  carpool: 'Carpool',
  motorcycle: 'Motorcycle',
};

const MODE_ICON: Partial<Record<TravelMode, string>> = {
  walk: '🚶',
  cycle: '🚲',
  bus: '🚌',
  metro: '🚇',
  car_petrol: '🚗',
  car_diesel: '🚙',
  car_ev: '🔌',
  carpool: '👥',
  motorcycle: '🏍',
};

interface PlaceField {
  name: string;
  lat: string;
  lon: string;
}

function parsePlace(field: PlaceField, fallbackTz?: string): Place | null {
  const lat = Number(field.lat);
  const lon = Number(field.lon);
  if (!field.name.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { name: field.name.trim(), latitude: lat, longitude: lon, timezone: fallbackTz ?? undefined };
}

export function TravelPage() {
  const { location, profile } = useApp();
  const [origin, setOrigin] = useState<PlaceField>({ name: location.name, lat: String(location.latitude), lon: String(location.longitude) });
  const [destination, setDestination] = useState<PlaceField>({ name: '', lat: '', lon: '' });
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState<'origin' | 'destination' | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [logged, setLogged] = useState('');

  const factors = useQuery({ queryKey: ['travel-factors'], queryFn: api.travel.factors, staleTime: 60 * 60_000 });

  const search = useQuery({
    queryKey: ['place-search', searchTerm],
    queryFn: () => api.environment.search(searchTerm),
    enabled: query !== null && searchTerm.trim().length >= 2,
    staleTime: 60_000,
    retry: false,
  });

  const comparison = useQuery({
    queryKey: ['travel-compare', origin, destination],
    queryFn: () => {
      const o = parsePlace(origin, location.timezone ?? undefined);
      const d = parsePlace(destination, location.timezone ?? undefined);
      if (!o || !d) throw new Error('Both places need a name and valid coordinates.');
      return api.travel.compare({ origin: o, destination: d });
    },
    enabled: false,
    retry: false,
  });

  const logJourney = useMutation({
    mutationFn: (input: { mode: TravelMode; distanceKm: number; label: string }) =>
      api.travel.log({ mode: input.mode, distanceKm: input.distanceKm, label: input.label }),
    onSuccess: () => setLogged('Journey logged — it will appear in your impact dashboard.'),
    onError: (error) => setLogged(error instanceof ApiError ? error.message : 'Could not log the journey.'),
  });

  function runComparison(e?: FormEvent) {
    e?.preventDefault();
    setFormError('');
    setLogged('');
    const o = parsePlace(origin, location.timezone ?? undefined);
    const d = parsePlace(destination, location.timezone ?? undefined);
    if (!o || !d) {
      setFormError('Both origin and destination need a name and valid coordinates (use the search button).');
      return;
    }
    void comparison.refetch();
  }

  const data = comparison.data?.comparison;
  const bars = useMemo(
    () =>
      data
        ? data.options
            .map((o) => ({ label: MODE_LABEL[o.mode] ?? o.mode, grams: o.co2eGrams, highlight: o.mode === data.recommendedMode }))
            .sort((a, b) => a.grams - b.grams)
        : [],
    [data],
  );

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-forest-950">Smart travel</h1>
        <p className="mt-1 max-w-3xl text-sm text-forest-700">
          Compare walking, cycling, transit and car options with documented emission factors and route distances. Emissions are estimates with
          stated assumptions — and the lowest-emission option is not automatically the cleanest-air or safest route.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        {/* Form */}
        <Card>
          <CardHeader title="Plan a journey" />
          <form onSubmit={runComparison} className="space-y-4">
            {(['origin', 'destination'] as const).map((which) => (
              <fieldset key={which} className="space-y-2">
                <legend className="label">{which === 'origin' ? 'From' : 'To'}</legend>
                <TextInput
                  id={`${which}-name`}
                  value={which === 'origin' ? origin.name : destination.name}
                  onChange={(v) => (which === 'origin' ? setOrigin((p) => ({ ...p, name: v })) : setDestination((p) => ({ ...p, name: v })))}
                  placeholder="Place name"
                />
                <div className="flex gap-2">
                  <TextInput
                    id={`${which}-lat`}
                    value={which === 'origin' ? origin.lat : destination.lat}
                    onChange={(v) => (which === 'origin' ? setOrigin((p) => ({ ...p, lat: v })) : setDestination((p) => ({ ...p, lat: v })))}
                    placeholder="Latitude"
                  />
                  <TextInput
                    id={`${which}-lon`}
                    value={which === 'origin' ? origin.lon : destination.lon}
                    onChange={(v) => (which === 'origin' ? setOrigin((p) => ({ ...p, lon: v })) : setDestination((p) => ({ ...p, lon: v })))}
                    placeholder="Longitude"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    className="!px-3"
                    aria-label={`Search for ${which}`}
                    onClick={() => {
                      setQuery(which);
                      setSearchTerm('');
                    }}
                  >
                    🔍
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="!px-2 !text-xs"
                  onClick={() => (which === 'origin' ? setOrigin({ name: location.name, lat: String(location.latitude), lon: String(location.longitude) }) : setDestination({ name: '', lat: '', lon: '' }))}
                >
                  {which === 'origin' ? 'Reset to selected location' : 'Clear'}
                </Button>
              </fieldset>
            ))}

            {formError ? (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900">
                {formError}
              </p>
            ) : null}

            <Button type="submit" className="w-full" loading={comparison.isFetching}>
              Compare options
            </Button>
          </form>

          {profile ? (
            <p className="mt-4 border-t border-forest-100 pt-3 text-xs text-forest-600">
              Your usual modes: {profile.transport.modes.map((m) => MODE_LABEL[m]).join(', ')} · car occupancy {profile.transport.carOccupancy}.
            </p>
          ) : null}
        </Card>

        {/* Results */}
        <div className="space-y-5">
          {comparison.isError ? (
            <ErrorState title="Comparison failed" message={comparison.error instanceof Error ? comparison.error.message : 'Could not compare this journey.'} />
          ) : comparison.isFetching ? (
            <Card aria-busy="true">
              <div className="space-y-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-10 animate-[skeleton_1.6s_ease-in-out_infinite] rounded-lg bg-forest-100" />
                ))}
              </div>
            </Card>
          ) : data ? (
            <>
              <Card>
                <CardHeader
                  title={`${data.origin.name} → ${data.destination.name}`}
                  subtitle={`${formatNumber(data.options[0]?.distanceKm ?? 0, 1)} km · departed ${new Date(data.departAt).toLocaleString()}`}
                />
                <div className="mb-4 rounded-xl border border-forest-100 bg-forest-50 p-3.5">
                  <p className="text-sm font-semibold text-forest-950">
                    Recommended: {MODE_LABEL[data.recommendedMode]} {MODE_ICON[data.recommendedMode] ?? ''}
                  </p>
                  <p className="mt-1 text-sm text-forest-700">{data.recommendationWhy}</p>
                </div>
                <EmissionsBars rows={bars} />
                <p className="mt-3 text-xs text-forest-600">Bars show estimated CO₂e for the whole journey; lower is better.</p>
              </Card>

              <div className="grid gap-5 md:grid-cols-2">
                {data.options.map((opt) => (
                  <Card key={opt.mode} className={opt.mode === data.recommendedMode ? 'ring-1 ring-forest-700' : ''}>
                    <CardHeader
                      title={
                        <span>
                          {MODE_ICON[opt.mode] ?? ''} {MODE_LABEL[opt.mode] ?? opt.mode}
                          {opt.mode === data.recommendedMode ? <Badge tone="good" className="ml-2">recommended</Badge> : null}
                        </span>
                      }
                      subtitle={`${formatNumber(opt.distanceKm, 1)} km · ~${Math.round(opt.durationMinutes)} min · ${opt.confidence} confidence`}
                    />
                    <dl className="grid grid-cols-2 gap-2 text-sm">
                      <div className="rounded-lg bg-forest-50 p-2.5">
                        <dt className="text-xs text-forest-600">Estimated CO₂e</dt>
                        <dd className="font-bold text-forest-950">{opt.co2eGrams >= 1000 ? `${(opt.co2eGrams / 1000).toFixed(2)} kg` : `${Math.round(opt.co2eGrams)} g`}</dd>
                      </div>
                      <div className="rounded-lg bg-forest-50 p-2.5">
                        <dt className="text-xs text-forest-600">vs. worst option</dt>
                        <dd className="font-bold text-forest-950">{opt.savingsPct > 0 ? `${Math.round(opt.savingsPct)}% less` : 'baseline'}</dd>
                      </div>
                    </dl>
                    <p className="mt-2.5 text-xs text-forest-700">
                      <strong>Exposure:</strong> {opt.exposure.note}
                    </p>
                    <ul className="mt-2 space-y-0.5 text-[11px] text-forest-600">
                      {opt.assumptions.map((a) => (
                        <li key={a}>• {a}</li>
                      ))}
                    </ul>
                    {opt.mode !== 'walk' && opt.mode !== 'cycle' ? (
                      <Button
                        variant="secondary"
                        className="mt-3 w-full !text-xs"
                        loading={logJourney.isPending}
                        onClick={() => logJourney.mutate({ mode: opt.mode, distanceKm: opt.distanceKm, label: `${data.origin.name} → ${data.destination.name}` })}
                      >
                        Log this journey
                      </Button>
                    ) : null}
                  </Card>
                ))}
              </div>

              {logged ? (
                <Notice tone={logged.includes('logged') ? 'good' : 'warn'}>{logged}</Notice>
              ) : null}

              <Card>
                <CardHeader title="Methodology" subtitle="How these numbers are calculated" />
                <p className="rounded-lg bg-forest-50 px-3 py-2 font-mono text-xs text-forest-800">{data.methodology.formula}</p>
                <p className="mt-2 text-sm text-forest-700">
                  Routing: {data.methodology.routingProvider}. Factors per km: {data.methodology.factors.map((f) => `${MODE_LABEL[f.mode as TravelMode] ?? f.mode} ${f.gramsPerKm} g`).join(' · ')}.
                </p>
                <ul className="mt-2 space-y-1 text-xs text-forest-600">
                  {data.methodology.notes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
                <div className="mt-3">
                  <Notice tone="warn">
                    <strong>Exposure ≠ emissions:</strong> {data.safetyNote}
                  </Notice>
                </div>
              </Card>
            </>
          ) : (
            <EmptyState
              title="Compare a journey"
              body="Enter an origin and destination (search for coordinates if you like), then compare the options side by side."
            />
          )}
        </div>
      </div>

      {/* Emission factors reference */}
      <Card className="mt-5">
        <CardHeader title="Emission factors used" subtitle="Overridable via EMISSION_FACTORS_JSON on the server" />
        {factors.isLoading ? (
          <p className="text-sm text-forest-600">Loading…</p>
        ) : factors.data ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Emission factors by travel mode</caption>
                <thead>
                  <tr className="border-b border-forest-200 text-left text-xs uppercase tracking-wide text-forest-600">
                    <th scope="col" className="py-2 pr-4">Mode</th>
                    <th scope="col" className="py-2 pr-4">g CO₂e / km</th>
                    <th scope="col" className="py-2">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {factors.data.factors.map((f) => (
                    <tr key={f.mode} className="border-b border-forest-100">
                      <td className="py-2 pr-4 font-medium text-forest-900">{MODE_LABEL[f.mode as TravelMode] ?? f.mode}</td>
                      <td className="py-2 pr-4 tabular-nums text-forest-800">{f.gramsPerKm}</td>
                      <td className="py-2 text-xs text-forest-600">{f.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-forest-600">
              {factors.data.methodology.notes.map((n) => (
                <li key={n}>• {n}</li>
              ))}
            </ul>
          </>
        ) : (
          <ErrorState message="Could not load emission factors." onRetry={() => void factors.refetch()} />
        )}
      </Card>

      {/* Search dialog */}
      {query ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-forest-950/50 p-4" role="dialog" aria-modal="true" aria-label={`Search place for ${query}`}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-raised">
            <h2 className="text-sm font-semibold text-forest-950">Search for a place ({query})</h2>
            <Field label="City or place" id="travel-search" hint="Results come from the geocoding provider.">
              <TextInput id="travel-search" value={searchTerm} onChange={setSearchTerm} placeholder="e.g. Connaught Place" hint="Results come from the geocoding provider." />
            </Field>
            <div className="mt-3 max-h-60 overflow-y-auto">
              {search.isFetching ? (
                <p className="text-sm text-forest-600">Searching…</p>
              ) : search.data?.results.length ? (
                <ul className="divide-y divide-forest-100">
                  {search.data.results.map((place) => (
                    <li key={`${place.latitude},${place.longitude}`}>
                      <button
                        type="button"
                        className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-forest-50"
                        onClick={() => {
                          const next = { name: place.name, lat: String(place.latitude), lon: String(place.longitude) };
                          if (query === 'origin') setOrigin(next);
                          else setDestination(next);
                          setQuery(null);
                        }}
                      >
                        <span className="font-semibold text-forest-950">{place.name}</span>
                        <span className="block text-xs text-forest-600">{[place.admin1, place.country].filter(Boolean).join(', ')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : searchTerm.trim().length >= 2 ? (
                <p className="text-sm text-forest-600">No matches.</p>
              ) : (
                <p className="text-sm text-forest-600">Type at least two characters.</p>
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setQuery(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
