import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HomeProfile } from '@aerolife/shared';
import { ApiError, api } from '../lib/api';
import { useApp } from '../state/app';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Notice, Select, SkeletonCard, TextInput } from '../components/ui';

const TIER_TONE = { free: 'good', low: 'info', medium: 'warn', 'long-term': 'neutral' } as const;
const TIER_ORDER = ['free', 'low', 'medium', 'long-term'] as const;

function HomeForm({ initial, onSaved, saving, error }: { initial: HomeProfile | null; onSaved: (home: HomeProfile) => void; saving: boolean; error: string }) {
  const [dwelling, setDwelling] = useState<HomeProfile['dwelling']>(initial?.dwelling ?? 'apartment');
  const [rooms, setRooms] = useState(String(initial?.rooms ?? 2));
  const [areaM2, setAreaM2] = useState(initial?.areaM2 != null ? String(initial.areaM2) : '');
  const [ventilation, setVentilation] = useState<HomeProfile['ventilation']>(initial?.ventilation ?? 'windows');
  const [purifier, setPurifier] = useState<HomeProfile['purifier']>(initial?.purifier ?? 'none');
  const [cookingFuel, setCookingFuel] = useState<HomeProfile['cookingFuel']>(initial?.cookingFuel ?? 'lpg');
  const [smokingIndoors, setSmokingIndoors] = useState(initial?.smokingIndoors ?? false);
  const [incense, setIncense] = useState<HomeProfile['incenseOrCandles']>(initial?.incenseOrCandles ?? 'sometimes');
  const [damp, setDamp] = useState(initial?.dampOrMould ?? false);

  function submit(e: FormEvent) {
    e.preventDefault();
    onSaved({
      dwelling,
      rooms: Math.max(1, Math.min(30, Number(rooms) || 1)),
      areaM2: areaM2 ? Math.max(5, Number(areaM2)) : null,
      ceilingHeightM: initial?.ceilingHeightM ?? null,
      ventilation,
      purifier,
      cookingFuel,
      smokingIndoors,
      incenseOrCandles: incense,
      dampOrMould: damp,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Home type" id="dwelling">
          <Select
            id="dwelling"
            value={dwelling}
            onChange={(v) => setDwelling(v as HomeProfile['dwelling'])}
            options={[
              { value: 'apartment', label: 'Apartment' },
              { value: 'house', label: 'House' },
              { value: 'shared', label: 'Shared accommodation' },
              { value: 'other', label: 'Other' },
            ]}
          />
        </Field>
        <Field label="Number of rooms" id="rooms">
          <TextInput id="rooms" type="number" value={rooms} onChange={setRooms} />
        </Field>
        <Field label="Approx. area (m²)" id="area" hint="Optional — improves purifier sizing">
          <TextInput id="area" type="number" value={areaM2} onChange={setAreaM2} placeholder="e.g. 55" hint="Optional — improves purifier sizing" />
        </Field>
        <Field label="Ventilation" id="ventilation">
          <Select
            id="ventilation"
            value={ventilation}
            onChange={(v) => setVentilation(v as HomeProfile['ventilation'])}
            options={[
              { value: 'windows', label: 'Openable windows' },
              { value: 'mechanical', label: 'Mechanical only' },
              { value: 'both', label: 'Both' },
              { value: 'none', label: 'Very limited' },
            ]}
          />
        </Field>
        <Field label="Air purifier" id="purifier">
          <Select
            id="purifier"
            value={purifier}
            onChange={(v) => setPurifier(v as HomeProfile['purifier'])}
            options={[
              { value: 'none', label: 'None' },
              { value: 'one-room', label: 'One room' },
              { value: 'multiple', label: 'Multiple rooms' },
            ]}
          />
        </Field>
        <Field label="Cooking fuel" id="fuel">
          <Select
            id="fuel"
            value={cookingFuel}
            onChange={(v) => setCookingFuel(v as HomeProfile['cookingFuel'])}
            options={[
              { value: 'lpg', label: 'LPG' },
              { value: 'natural-gas', label: 'Natural gas' },
              { value: 'electric', label: 'Electric' },
              { value: 'biomass', label: 'Biomass / wood' },
              { value: 'mixed', label: 'Mixed' },
            ]}
          />
        </Field>
      </div>

      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="label">Indoor combustion & damp</legend>
        <label className="flex items-center gap-2 rounded-xl border border-forest-200 px-3 py-2.5 text-sm">
          <input type="checkbox" checked={smokingIndoors} onChange={(e) => setSmokingIndoors(e.target.checked)} className="size-4 accent-forest-700" />
          Someone smokes indoors
        </label>
        <Field label="Incense / candles" id="incense">
          <Select
            id="incense"
            value={incense}
            onChange={(v) => setIncense(v as HomeProfile['incenseOrCandles'])}
            options={[
              { value: 'never', label: 'Never' },
              { value: 'sometimes', label: 'Sometimes' },
              { value: 'daily', label: 'Daily' },
            ]}
          />
        </Field>
        <label className="flex items-center gap-2 rounded-xl border border-forest-200 px-3 py-2.5 text-sm">
          <input type="checkbox" checked={damp} onChange={(e) => setDamp(e.target.checked)} className="size-4 accent-forest-700" />
          Damp or mould present
        </label>
      </fieldset>

      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </p>
      ) : null}

      <Button type="submit" loading={saving}>
        Save home profile
      </Button>
    </form>
  );
}

export function IndoorPage() {
  const { profile, location } = useApp();
  const queryClient = useQueryClient();
  const [saveError, setSaveError] = useState('');

  const assessment = useQuery({
    queryKey: ['indoor', location.latitude, location.longitude],
    queryFn: () => api.indoor.assess(),
    staleTime: 5 * 60_000,
  });

  const saveHome = useMutation({
    mutationFn: (home: HomeProfile) => api.profile.patch({ home }),
    onSuccess: async () => {
      setSaveError('');
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      await queryClient.invalidateQueries({ queryKey: ['indoor'] });
      await assessment.refetch();
    },
    onError: (error) => setSaveError(error instanceof ApiError ? error.message : 'Could not save your home profile.'),
  });

  const data = assessment.data?.assessment;

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-forest-950">Indoor air</h1>
        <p className="mt-1 max-w-3xl text-sm text-forest-700">
          Ventilation timing and filtration advice built from your home profile and the current outdoor forecast. Recommendations are grouped by
          cost so you can act on what fits your budget.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        {/* Home profile */}
        <div className="space-y-5">
          <Card>
            <CardHeader title="Your home" subtitle="Used to size filtration and time ventilation" />
            <HomeForm
              initial={profile?.home ?? null}
              saving={saveHome.isPending}
              error={saveError}
              onSaved={(home) => saveHome.mutate(home)}
            />
          </Card>
          <Card>
            <CardHeader title="Household context" />
            <p className="text-sm text-forest-700">
              {profile ? (
                <>
                  {profile.household.adults} adult(s), {profile.household.children} child(ren), {profile.household.seniors} senior(s)
                  {profile.household.sensitiveMembers ? ' · sensitive member present' : ''} · budget: <strong>{profile.budget}</strong>
                </>
              ) : (
                'Loading…'
              )}
            </p>
            <p className="mt-2 text-xs text-forest-600">Edit household details in Settings.</p>
          </Card>
        </div>

        {/* Assessment */}
        <div className="space-y-5">
          {assessment.isLoading ? (
            <SkeletonCard lines={6} />
          ) : assessment.isError ? (
            <ErrorState title="Assessment unavailable" message="Indoor advice could not be generated. Nothing is shown because no assessment was returned." onRetry={() => void assessment.refetch()} />
          ) : data ? (
            <>
              <Card>
                <CardHeader
                  title="Assessment"
                  action={<Badge tone={data.source === 'gemini' ? 'info' : 'neutral'}>{data.source === 'gemini' ? 'Gemini' : 'Rules engine'}</Badge>}
                />
                <p className="text-sm text-forest-800">{data.summary}</p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-forest-100 p-3.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-forest-600">Ventilation</p>
                    <p className="mt-1 text-sm text-forest-800">{data.ventilation.advice}</p>
                    {data.ventilation.bestWindow ? (
                      <p className="mt-1 text-xs text-forest-600">
                        Best window: outdoor PM2.5 ≈ {data.ventilation.bestWindow.outdoorPm25.toFixed(1)} µg/m³ at this time.
                      </p>
                    ) : null}
                  </div>
                  <div className="rounded-xl border border-forest-100 p-3.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-forest-600">Filtration sizing</p>
                    <p className="mt-1 text-sm text-forest-800">
                      Recommended clean-air delivery: <strong>{data.recommendedCadrM3h ?? '—'} m³/h</strong>
                      {data.estimatedCadrM3h != null ? ` · your setup provides ≈ ${data.estimatedCadrM3h} m³/h` : ''}
                    </p>
                    <p className="mt-1 text-xs text-forest-600">CADR ≈ room volume × 5 air changes per hour (rule of thumb).</p>
                  </div>
                </div>
              </Card>

              {/* Budget-tiered recommendations */}
              {TIER_ORDER.map((tier) => {
                const items = data.recommendations.filter((r) => r.tier === tier);
                if (items.length === 0) return null;
                return (
                  <Card key={tier}>
                    <CardHeader
                      title={
                        { free: 'Free improvements', low: 'Low-cost improvements', medium: 'Medium investment', 'long-term': 'Long-term upgrades' }[tier]
                      }
                      subtitle={`${items.length} recommendation${items.length > 1 ? 's' : ''}`}
                    />
                    <ul className="space-y-3">
                      {items.map((rec) => (
                        <li key={rec.id} className="rounded-xl border border-forest-100 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-forest-950">{rec.title}</h3>
                            <div className="flex gap-1.5">
                              <Badge tone={TIER_TONE[tier]}>{rec.costEstimate}</Badge>
                              <Badge tone="neutral">effort: {rec.effort}</Badge>
                            </div>
                          </div>
                          <p className="mt-1.5 text-sm text-forest-700">{rec.action}</p>
                          <p className="mt-1.5 text-sm text-forest-700">
                            <strong className="text-forest-800">Why:</strong> {rec.why}
                          </p>
                          <p className="mt-1.5 rounded-lg bg-forest-50 px-3 py-2 text-xs text-forest-700">
                            <strong>Evidence:</strong> {rec.evidence}
                          </p>
                          {rec.assumptions.length > 0 ? (
                            <p className="mt-1.5 text-[11px] text-forest-500">Assumptions: {rec.assumptions.join('; ')}.</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </Card>
                );
              })}

              <Card>
                <CardHeader title="Limitations" />
                <ul className="space-y-1.5 text-sm text-forest-700">
                  {data.limitations.map((line) => (
                    <li key={line}>• {line}</li>
                  ))}
                </ul>
                <div className="mt-3">
                  <Notice tone="warn">
                    Houseplants do not replace ventilation or filtration, and no purifier or mask eliminates all risk. These are general
                    environmental suggestions, not health advice.
                  </Notice>
                </div>
              </Card>
            </>
          ) : (
            <EmptyState title="No assessment yet" body="Save your home profile, then the assessment will run automatically." />
          )}
        </div>
      </div>
    </div>
  );
}
