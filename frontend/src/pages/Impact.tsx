import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatDate, formatNumber } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Notice, SkeletonCard, TextInput } from '../components/ui';
import { WeeklyBars } from '../components/viz';

const MILESTONE_TONE = { reached: 'good', upcoming: 'info' } as const;

export function ImpactPage() {
  const queryClient = useQueryClient();
  const [days, setDays] = useState(90);
  const [energyLabel, setEnergyLabel] = useState('');
  const [kwh, setKwh] = useState('');
  const [energyNote, setEnergyNote] = useState('');
  const [msg, setMsg] = useState('');

  const summary = useQuery({ queryKey: ['impact-summary', days], queryFn: () => api.impact.summary(days), staleTime: 60_000 });

  const logEnergy = useMutation({
    mutationFn: () =>
      api.impact.energy({ label: energyLabel.trim(), kwhSaved: Number(kwh) || 0, note: energyNote.trim() || undefined }),
    onSuccess: async () => {
      setMsg('Energy action logged with its formula and confidence.');
      setEnergyLabel('');
      setKwh('');
      setEnergyNote('');
      await queryClient.invalidateQueries({ queryKey: ['impact-summary'] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : 'Could not log the action.'),
  });

  const data = summary.data?.summary;

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-forest-950">My environmental impact</h1>
          <p className="mt-1 max-w-3xl text-sm text-forest-700">
            Estimated CO₂e avoided from journeys, energy actions and completed recommendations. Every figure carries its formula and confidence —
            these are documented estimates, not measurements.
          </p>
        </div>
        <div className="flex gap-2">
          {[30, 90, 365].map((d) => (
            <Button key={d} variant={days === d ? 'primary' : 'secondary'} onClick={() => setDays(d)}>
              {d} days
            </Button>
          ))}
          <a className="btn-secondary" href={api.impact.exportUrl(days)} download>
            Export CSV
          </a>
        </div>
      </div>

      {summary.isLoading ? (
        <div className="grid gap-5 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <SkeletonCard key={i} lines={4} />
          ))}
        </div>
      ) : summary.isError ? (
        <ErrorState message="Could not load your impact summary." onRetry={() => void summary.refetch()} />
      ) : data ? (
        <>
          {/* Totals */}
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-forest-600">CO₂e avoided</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-forest-950">{formatNumber(data.totalCo2eSavedKg, 2)} kg</p>
              <p className="mt-1 text-xs text-forest-600">estimated over {days} days</p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-forest-600">Journeys logged</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-forest-950">{data.totalJourneys}</p>
              <p className="mt-1 text-xs text-forest-600">compared against a baseline mode</p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-forest-600">Energy actions</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-forest-950">{data.energyActions}</p>
              <p className="mt-1 text-xs text-forest-600">
                {formatNumber(data.byKind.energy ?? 0, 1)} kg CO₂e from energy (self-reported)
              </p>
            </Card>
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-forest-600">Recommendations done</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-forest-950">{data.recommendationsCompleted}</p>
              <p className="mt-1 text-xs text-forest-600">from planner, indoor and travel</p>
            </Card>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            {/* Weekly chart */}
            <Card className="lg:col-span-2">
              <CardHeader title="By week" subtitle="Estimated kg CO₂e avoided per week" />
              <WeeklyBars rows={data.byWeek} />
            </Card>

            {/* Milestones */}
            <Card>
              <CardHeader title="Milestones" />
              {data.milestones.length > 0 ? (
                <ul className="space-y-2.5">
                  {data.milestones.map((m) => (
                    <li key={m.id} className="rounded-xl border border-forest-100 px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm text-forest-800">{m.label}</span>
                        <Badge tone={m.achieved ? MILESTONE_TONE.reached : MILESTONE_TONE.upcoming}>
                          {m.achieved ? 'reached' : `${Math.round(m.progress * 100)}%`}
                        </Badge>
                      </div>
                      {!m.achieved ? (
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-forest-100" aria-hidden>
                          <div className="h-full rounded-full bg-forest-500" style={{ width: `${Math.min(100, m.progress * 100)}%` }} />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-forest-600">No milestones defined yet — log a journey to start.</p>
              )}
            </Card>
          </div>

          {/* Confidence note */}
          <div className="mt-5">
            <Notice tone="warn">
              <strong>How to read these numbers:</strong> {data.confidenceNote} Emission factors are indicative averages (see Smart Travel →
              methodology), journeys rely on the distance and mode you logged, and energy savings are self-reported.
            </Notice>
          </div>

          {/* Records table */}
          <Card className="mt-5">
            <CardHeader title="Records" subtitle="Every logged action with its formula" />
            {data.records.length === 0 ? (
              <EmptyState title="No records yet" body="Log a journey from Smart Travel or an energy action below." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Impact records with formulas and confidence</caption>
                  <thead>
                    <tr className="border-b border-forest-200 text-left text-xs uppercase tracking-wide text-forest-600">
                      <th scope="col" className="py-2 pr-4">Date</th>
                      <th scope="col" className="py-2 pr-4">Type</th>
                      <th scope="col" className="py-2 pr-4">Action</th>
                      <th scope="col" className="py-2 pr-4">kg CO₂e</th>
                      <th scope="col" className="py-2 pr-4">Confidence</th>
                      <th scope="col" className="py-2">Formula</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.records.map((rec) => (
                      <tr key={rec.id} className="border-b border-forest-100 align-top">
                        <td className="py-2.5 pr-4 whitespace-nowrap text-forest-700">{formatDate(rec.occurredOn)}</td>
                        <td className="py-2.5 pr-4">
                          <Badge tone="neutral">{rec.kind}</Badge>
                        </td>
                        <td className="py-2.5 pr-4 text-forest-900">{rec.label}</td>
                        <td className="py-2.5 pr-4 tabular-nums font-semibold text-forest-950">{formatNumber(rec.co2eSavedGrams / 1000, 3)}</td>
                        <td className="py-2.5 pr-4 text-forest-700">{rec.confidence}</td>
                        <td className="py-2.5 font-mono text-[11px] leading-relaxed text-forest-600">{rec.formula}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Log energy action */}
          <Card className="mt-5">
            <CardHeader title="Log an energy action" subtitle="e.g. switched to LEDs, serviced the AC" />
            <form
              className="grid gap-3 sm:grid-cols-[1fr_140px_1fr_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                setMsg('');
                logEnergy.mutate();
              }}
            >
              <Field label="What changed" id="e-label">
                <TextInput id="e-label" value={energyLabel} onChange={setEnergyLabel} required placeholder="Switched to LED bulbs" />
              </Field>
              <Field label="kWh saved" id="e-kwh">
                <TextInput id="e-kwh" type="number" value={kwh} onChange={setKwh} required placeholder="14.5" />
              </Field>
              <Field label="Basis (optional)" id="e-note">
                <TextInput id="e-note" value={energyNote} onChange={setEnergyNote} placeholder="Two 18W replaced by 9W" />
              </Field>
              <div className="flex items-end">
                <Button type="submit" loading={logEnergy.isPending}>
                  Log
                </Button>
              </div>
            </form>
            {msg ? (
              <p className="mt-3 text-sm text-forest-700" role="status">
                {msg}
              </p>
            ) : null}
            <p className="mt-3 text-xs text-forest-600">
              kWh → kg CO₂e uses the grid emission factor shown in the record's formula; it varies by region and year.
            </p>
          </Card>
        </>
      ) : null}
    </div>
  );
}
