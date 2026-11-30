import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERSONAS, type Persona, type TravelMode, type UserProfile } from '@aerolife/shared';
import { ApiError, api } from '../lib/api';
import { useApp } from '../state/app';
import { Badge, Button, Card, CardHeader, ErrorState, Field, Notice, Select, SkeletonCard, TextInput } from '../components/ui';

const TRAVEL_MODES: TravelMode[] = ['walk', 'cycle', 'bus', 'metro', 'car_petrol', 'car_diesel', 'car_ev', 'carpool', 'motorcycle'];

type Draft = Pick<UserProfile, 'displayName' | 'persona' | 'household' | 'budget' | 'activities' | 'transport' | 'notifications' | 'consent'>;

/** Local edit buffer so each form section can save independently. */
function useDraft() {
  const { profile } = useApp();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!profile) return;
    setDraft({
      displayName: profile.displayName,
      persona: profile.persona,
      household: { ...profile.household },
      budget: profile.budget,
      activities: { ...profile.activities },
      transport: { ...profile.transport, modes: [...profile.transport.modes] },
      notifications: { ...profile.notifications, quietHours: { ...profile.notifications.quietHours } },
      consent: { ...profile.consent },
    });
  }, [profile]);

  const save = useMutation({
    mutationFn: (patch: Partial<Draft>) => api.profile.patch(patch),
    onSuccess: async () => {
      setSaved('Saved.');
      setError('');
      await queryClient.invalidateQueries({ queryKey: ['session'] });
    },
    onError: (e) => {
      setSaved('');
      setError(e instanceof ApiError ? e.message : 'Could not save changes.');
    },
  });

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(''), 3000);
    return () => clearTimeout(t);
  }, [saved]);

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  return { draft, update, save, saved, error };
}

function SaveBar({ save, saved, error }: { save: ReturnType<typeof useDraft>['save']; saved: string; error: string }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button type="submit" loading={save.isPending}>
        Save changes
      </Button>
      {saved ? (
        <p className="text-sm font-medium text-green-800" role="status">
          ✓ {saved}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm font-medium text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SettingsPage() {
  const { profile, meta, user } = useApp();
  const { draft, update, save, saved, error } = useDraft();
  const queryClient = useQueryClient();

  const [exporting, setExporting] = useState(false);
  const [dataMsg, setDataMsg] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const locationList = useQuery({ queryKey: ['locations'], queryFn: api.locations.list, staleTime: 60_000 });

  async function downloadExport() {
    setExporting(true);
    setDataMsg('');
    try {
      const res = await fetch('/api/profile/export', { credentials: 'include' });
      if (!res.ok) throw new Error(`Export failed (${res.status}).`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aerolife-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setDataMsg('Export downloaded. It contains only your data — no password hashes or tokens.');
    } catch (e) {
      setDataMsg(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  }

  const deleteAccount = useMutation({
    mutationFn: () => api.auth.deleteAccount(deletePassword),
    onSuccess: () => {
      queryClient.clear();
      window.location.href = '/login';
    },
    onError: (e) => setDeleteError(e instanceof ApiError ? e.message : 'Could not delete the account.'),
  });

  if (!profile || !draft) return <SkeletonCard lines={8} />;

  const household = draft.household;
  const activities = draft.activities;
  const transport = draft.transport;
  const notifications = draft.notifications;

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-forest-950">Settings</h1>
        <p className="mt-1 max-w-3xl text-sm text-forest-700">
          Your profile drives every recommendation in the app. Nothing here is shown to other users, and you can export or delete everything at any
          time.
        </p>
      </div>

      <div className="mb-5">
        <Notice tone={meta?.ai.configured ? 'info' : 'warn'}>
          <strong>AI & data mode:</strong>{' '}
          {meta
            ? meta.ai.configured
              ? `Gemini (${meta.ai.model}) runs on the server with your live context; the key never reaches the browser. ${meta.ai.disclosure}`
              : meta.ai.disclosure
            : 'Loading…'}{' '}
          Data mode: <strong>{meta?.data.mode ?? '…'}</strong> via {meta?.data.airProvider ?? '…'}.
          {meta?.data.mode === 'mock' ? ' Readings are synthetic and labelled as mock everywhere they appear.' : ''}
        </Notice>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Account */}
        <Card>
          <CardHeader title="Account" subtitle={user?.email} />
          <form
            className="space-y-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate({ displayName: draft.displayName, persona: draft.persona });
            }}
          >
            <Field label="Display name" id="s-name">
              <TextInput id="s-name" value={draft.displayName} onChange={(v) => update('displayName', v)} />
            </Field>
            <Field label="Profile type" id="s-persona" hint="Changes how guidance is framed.">
              <Select
                id="s-persona"
                value={draft.persona}
                onChange={(v) => update('persona', v as Persona)}
                options={PERSONAS.map((p) => ({ value: p.id, label: p.label }))}
              />
            </Field>
            <p className="text-xs text-forest-600">
              Time zone: {profile.timezone} · member since {new Date(profile.createdAt).toLocaleDateString()}
            </p>
            <SaveBar save={save} saved={saved} error={error} />
          </form>
        </Card>

        {/* Household & budget */}
        <Card>
          <CardHeader title="Household & budget" subtitle="Weights advice for sensitive members and costs" />
          <form
            className="space-y-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate({ household, budget: draft.budget });
            }}
          >
            <div className="grid grid-cols-3 gap-3">
              {(['adults', 'children', 'seniors'] as const).map((key) => (
                <Field key={key} label={key} id={`h-${key}`}>
                  <TextInput
                    id={`h-${key}`}
                    type="number"
                    value={String(household[key])}
                    onChange={(v) => update('household', { ...household, [key]: Math.max(0, Number(v) || 0) })}
                  />
                </Field>
              ))}
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-forest-200 px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={household.sensitiveMembers}
                onChange={(e) => update('household', { ...household, sensitiveMembers: e.target.checked })}
                className="size-4 accent-forest-700"
              />
              Household includes a sensitive member (asthma, elderly, pregnancy, young children)
            </label>
            <Field label="Household notes (optional)" id="h-notes">
              <TextInput id="h-notes" value={household.notes} onChange={(v) => update('household', { ...household, notes: v })} />
            </Field>
            <Field label="Budget level" id="s-budget">
              <Select
                id="s-budget"
                value={draft.budget}
                onChange={(v) => update('budget', v as UserProfile['budget'])}
                options={[
                  { value: 'free', label: 'Free only' },
                  { value: 'low', label: 'Low cost' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'flexible', label: 'Flexible' },
                ]}
              />
            </Field>
            <SaveBar save={save} saved={saved} error={error} />
          </form>
        </Card>

        {/* Activities */}
        <Card>
          <CardHeader title="Daily activities" subtitle="Drives the planner's timing" />
          <form
            className="space-y-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate({ activities });
            }}
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Wake time" id="a-wake">
                <TextInput id="a-wake" type="time" value={activities.wakeTime} onChange={(v) => update('activities', { ...activities, wakeTime: v })} />
              </Field>
              <Field label="Work/school start" id="a-start">
                <TextInput id="a-start" type="time" value={activities.workStart} onChange={(v) => update('activities', { ...activities, workStart: v })} />
              </Field>
              <Field label="Work/school end" id="a-end">
                <TextInput id="a-end" type="time" value={activities.workEnd} onChange={(v) => update('activities', { ...activities, workEnd: v })} />
              </Field>
              <Field label="Exercise" id="a-exercise">
                <Select
                  id="a-exercise"
                  value={activities.exercise}
                  onChange={(v) => update('activities', { ...activities, exercise: v as UserProfile['activities']['exercise'] })}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'morning', label: 'Morning' },
                    { value: 'evening', label: 'Evening' },
                    { value: 'flexible', label: 'Flexible' },
                  ]}
                />
              </Field>
              <Field label="Outdoor minutes/day" id="a-outdoor">
                <TextInput
                  id="a-outdoor"
                  type="number"
                  value={String(activities.outdoorMinutes)}
                  onChange={(v) => update('activities', { ...activities, outdoorMinutes: Math.max(0, Number(v) || 0) })}
                />
              </Field>
              <Field label="Commute mode" id="a-commute">
                <Select
                  id="a-commute"
                  value={activities.commuteMode}
                  onChange={(v) => update('activities', { ...activities, commuteMode: v as TravelMode })}
                  options={TRAVEL_MODES.map((m) => ({ value: m, label: m.replace('_', ' ') }))}
                />
              </Field>
              <Field label="Commute minutes" id="a-mins">
                <TextInput
                  id="a-mins"
                  type="number"
                  value={String(activities.commuteMinutes)}
                  onChange={(v) => update('activities', { ...activities, commuteMinutes: Math.max(1, Number(v) || 1) })}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-forest-200 px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={activities.outdoorChores}
                onChange={(e) => update('activities', { ...activities, outdoorChores: e.target.checked })}
                className="size-4 accent-forest-700"
              />
              I do outdoor chores (drying, cleaning, gardening)
            </label>
            <SaveBar save={save} saved={saved} error={error} />
          </form>
        </Card>

        {/* Transport */}
        <Card>
          <CardHeader title="Transport" subtitle="Baselines for travel comparisons" />
          <form
            className="space-y-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate({ transport });
            }}
          >
            <fieldset>
              <legend className="label">Modes you use</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {TRAVEL_MODES.map((mode) => (
                  <label key={mode} className="flex items-center gap-2 rounded-lg border border-forest-200 px-2.5 py-2 text-xs">
                    <input
                      type="checkbox"
                      checked={transport.modes.includes(mode)}
                      onChange={(e) =>
                        update('transport', {
                          ...transport,
                          modes: e.target.checked ? [...transport.modes, mode] : transport.modes.filter((m) => m !== mode),
                        })
                      }
                      className="size-4 accent-forest-700"
                    />
                    {mode.replace('_', ' ')}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Car occupancy" id="t-occ">
                <TextInput
                  id="t-occ"
                  type="number"
                  value={String(transport.carOccupancy)}
                  onChange={(v) => update('transport', { ...transport, carOccupancy: Math.max(1, Number(v) || 1) })}
                />
              </Field>
              <Field label="Max walk (min)" id="t-walk">
                <TextInput
                  id="t-walk"
                  type="number"
                  value={String(transport.maxWalkMinutes)}
                  onChange={(v) => update('transport', { ...transport, maxWalkMinutes: Math.max(1, Number(v) || 1) })}
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={transport.hasVehicle}
                  onChange={(e) => update('transport', { ...transport, hasVehicle: e.target.checked })}
                  className="size-4 accent-forest-700"
                />
                Household owns a vehicle
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={transport.licence}
                  onChange={(e) => update('transport', { ...transport, licence: e.target.checked })}
                  className="size-4 accent-forest-700"
                />
                I hold a driving licence
              </label>
            </div>
            <SaveBar save={save} saved={saved} error={error} />
          </form>
        </Card>

        {/* Notifications */}
        <Card>
          <CardHeader title="Notifications" subtitle="In-app alerts; thresholds are predictions, not certainties" />
          <form
            className="space-y-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate({ notifications });
            }}
          >
            <label className="flex items-center gap-2 rounded-xl border border-forest-200 px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={notifications.enabled}
                onChange={(e) => update('notifications', { ...notifications, enabled: e.target.checked })}
                className="size-4 accent-forest-700"
              />
              Enable alerts
            </label>
            <Field label="AQI alert threshold" id="n-threshold" hint="You are notified when forecast AQI crosses this value.">
              <TextInput
                id="n-threshold"
                type="number"
                value={String(notifications.aqiThreshold)}
                onChange={(v) => update('notifications', { ...notifications, aqiThreshold: Math.max(0, Number(v) || 0) })}
                hint="You are notified when forecast AQI crosses this value."
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quiet hours start" id="n-qs">
                <TextInput
                  id="n-qs"
                  type="time"
                  value={notifications.quietHours.start}
                  onChange={(v) => update('notifications', { ...notifications, quietHours: { ...notifications.quietHours, start: v } })}
                />
              </Field>
              <Field label="Quiet hours end" id="n-qe">
                <TextInput
                  id="n-qe"
                  type="time"
                  value={notifications.quietHours.end}
                  onChange={(v) => update('notifications', { ...notifications, quietHours: { ...notifications.quietHours, end: v } })}
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={notifications.forecastAlerts}
                  onChange={(e) => update('notifications', { ...notifications, forecastAlerts: e.target.checked })}
                  className="size-4 accent-forest-700"
                />
                Forecast deterioration alerts
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={notifications.betterWindowAlerts}
                  onChange={(e) => update('notifications', { ...notifications, betterWindowAlerts: e.target.checked })}
                  className="size-4 accent-forest-700"
                />
                Better-window alerts
              </label>
            </div>
            <SaveBar save={save} saved={saved} error={error} />
          </form>
        </Card>

        {/* Consent */}
        <Card>
          <CardHeader title="Privacy choices" />
          <form
            className="space-y-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate({ consent: draft.consent });
            }}
          >
            <label className="flex items-start gap-2 rounded-xl border border-forest-200 px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={draft.consent.storeConversations}
                onChange={(e) => update('consent', { ...draft.consent, storeConversations: e.target.checked })}
                className="mt-0.5 size-4 accent-forest-700"
              />
              <span>
                Store assistant conversations in my account
                <span className="block text-xs text-forest-600">When off, chats are not persisted beyond the session.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 rounded-xl border border-forest-200 px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={draft.consent.shareAggregateCommunity}
                onChange={(e) => update('consent', { ...draft.consent, shareAggregateCommunity: e.target.checked })}
                className="mt-0.5 size-4 accent-forest-700"
              />
              <span>
                Share anonymous aggregates with community challenges
                <span className="block text-xs text-forest-600">Only totals you contribute explicitly — never raw locations or conversations.</span>
              </span>
            </label>
            <SaveBar save={save} saved={saved} error={error} />
          </form>
        </Card>
      </div>

      {/* Saved locations */}
      <Card className="mt-5">
        <CardHeader title="Saved locations" subtitle="Up to 20; the primary one is used on sign-in" />
        {locationList.isLoading ? (
          <p className="text-sm text-forest-600">Loading…</p>
        ) : locationList.data && locationList.data.locations.length > 0 ? (
          <ul className="divide-y divide-forest-100">
            {locationList.data.locations.map((loc) => (
              <li key={loc.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-forest-950">
                    {loc.label ?? loc.name} {loc.isPrimary ? <Badge tone="good">primary</Badge> : null}
                  </p>
                  <p className="text-xs text-forest-600">
                    {loc.name} · {loc.latitude.toFixed(3)}, {loc.longitude.toFixed(3)} · {loc.timezone}
                  </p>
                </div>
                <div className="flex gap-2">
                  {!loc.isPrimary ? (
                    <Button
                      variant="secondary"
                      className="!text-xs"
                      onClick={async () => {
                        try {
                          await api.locations.setPrimary(loc.id);
                          await locationList.refetch();
                          await queryClient.invalidateQueries({ queryKey: ['session'] });
                        } catch (e) {
                          setDataMsg(e instanceof Error ? e.message : 'Could not change the primary location.');
                        }
                      }}
                    >
                      Make primary
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    className="!text-xs"
                    onClick={async () => {
                      try {
                        await api.locations.remove(loc.id);
                        await locationList.refetch();
                        await queryClient.invalidateQueries({ queryKey: ['session'] });
                      } catch (e) {
                        setDataMsg(e instanceof Error ? e.message : 'Could not remove the location.');
                      }
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-forest-600">No saved locations. Search for a place from the top bar — it is used immediately, and you can save it from any dashboard.</p>
        )}
        {dataMsg && dataMsg.includes('location') ? (
          <p className="mt-2 text-sm text-red-700" role="alert">
            {dataMsg}
          </p>
        ) : null}
      </Card>

      {/* Data export & deletion */}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Your data" subtitle="Export or clear it — no questions asked" />
          <div className="space-y-4">
            <div>
              <Button variant="secondary" loading={exporting} onClick={() => void downloadExport()}>
                Download my data (JSON)
              </Button>
              <p className="mt-2 text-xs text-forest-600">
                Includes profile, locations, conversations, routines, impact records, communities and alerts. Password hashes, session tokens and
                API keys are never included.
              </p>
            </div>
            <div className="border-t border-forest-100 pt-4">
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    const r = await api.profile.deleteConversations();
                    await queryClient.invalidateQueries({ queryKey: ['assistant-conversations'] });
                    setDataMsg(`Deleted ${r.deleted} conversation(s).`);
                  } catch (e) {
                    setDataMsg(e instanceof Error ? e.message : 'Could not delete conversations.');
                  }
                }}
              >
                Delete all conversations
              </Button>
              <p className="mt-2 text-xs text-forest-600">Removes every stored assistant conversation for this account.</p>
            </div>
            {dataMsg ? (
              <p className="text-sm text-forest-700" role="status">
                {dataMsg}
              </p>
            ) : null}
          </div>
        </Card>

        <Card className="border-red-200">
          <CardHeader title="Delete account" subtitle="Permanently removes your account and all data" />
          {!confirmDelete ? (
            <Button variant="secondary" onClick={() => setConfirmDelete(true)}>
              Continue to deletion
            </Button>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                setDeleteError('');
                deleteAccount.mutate();
              }}
            >
              <Notice tone="warn">
                This cannot be undone. Your profile, locations, conversations, routines, impact records and community contributions belonging to you
                will be deleted.
              </Notice>
              <Field label="Confirm with your password" id="del-password" error={deleteError}>
                <TextInput
                  id="del-password"
                  type="password"
                  value={deletePassword}
                  onChange={setDeletePassword}
                  autoComplete="current-password"
                  required
                />
              </Field>
              <div className="flex gap-2">
                <Button
                  type="submit"
                  loading={deleteAccount.isPending}
                  disabled={deletePassword.length === 0}
                  className="!bg-red-700 hover:!bg-red-800"
                >
                  Delete my account permanently
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setConfirmDelete(false);
                    setDeleteError('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      {error ? (
        <div className="mt-5">
          <ErrorState message={error} />
        </div>
      ) : null}
    </div>
  );
}
