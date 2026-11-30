import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatDate, formatNumber } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Notice, Select, SkeletonCard, TextInput } from '../components/ui';

const METRIC_OPTIONS = [
  { value: 'trips', label: 'Individual vehicle trips avoided' },
  { value: 'distance_km', label: 'Active km walked / cycled' },
  { value: 'co2e_kg', label: 'kg CO₂e avoided' },
  { value: 'energy_kwh', label: 'kWh saved' },
];

const UNIT_OPTIONS = [
  { value: 'percent', label: '%' },
  { value: 'trips', label: 'trips' },
  { value: 'km', label: 'km' },
  { value: 'kg', label: 'kg CO₂e' },
  { value: 'kWh', label: 'kWh' },
];

function CreateCommunityForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const create = useMutation({
    mutationFn: () => api.community.create({ name: name.trim(), city: city.trim() || undefined, description: description.trim() || undefined }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['communities'] });
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create the community.'),
  });

  return (
    <form
      className="space-y-3"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        setError('');
        create.mutate();
      }}
    >
      <Field label="Community name" id="c-name" error={error}>
        <TextInput id="c-name" value={name} onChange={setName} required placeholder="e.g. Green Block Residents" />
      </Field>
      <Field label="City (optional)" id="c-city">
        <TextInput id="c-city" value={city} onChange={setCity} placeholder="e.g. Delhi" />
      </Field>
      <Field label="Description (optional)" id="c-desc">
        <TextInput id="c-desc" value={description} onChange={setDescription} placeholder="What is this group about?" />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={create.isPending}>
          Create
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function CreateChallengeForm({ communityId, onDone }: { communityId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [metric, setMetric] = useState('trips');
  const [target, setTarget] = useState('15');
  const [unit, setUnit] = useState('percent');
  const [error, setError] = useState('');

  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const [startsOn, setStartsOn] = useState(iso(today));
  const [endsOn, setEndsOn] = useState(iso(new Date(today.getTime() + 30 * 86400_000)));

  const create = useMutation({
    mutationFn: () =>
      api.community.createChallenge(communityId, {
        title: title.trim(),
        metric,
        targetValue: Number(target) || 0,
        unit,
        startsOn,
        endsOn,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['community', communityId] });
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not create the challenge.'),
  });

  return (
    <form
      className="space-y-3"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        setError('');
        create.mutate();
      }}
    >
      <Field label="Challenge title" id="ch-title" error={error}>
        <TextInput id="ch-title" value={title} onChange={setTitle} required placeholder="e.g. Reduce vehicle trips by 15%" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Metric" id="ch-metric">
          <Select id="ch-metric" value={metric} onChange={setMetric} options={METRIC_OPTIONS} />
        </Field>
        <Field label="Unit" id="ch-unit">
          <Select id="ch-unit" value={unit} onChange={setUnit} options={UNIT_OPTIONS} />
        </Field>
        <Field label="Target" id="ch-target">
          <TextInput id="ch-target" type="number" value={target} onChange={setTarget} />
        </Field>
        <div />
        <Field label="Starts" id="ch-start">
          <TextInput id="ch-start" type="date" value={startsOn} onChange={setStartsOn} />
        </Field>
        <Field label="Ends" id="ch-end">
          <TextInput id="ch-end" type="date" value={endsOn} onChange={setEndsOn} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" loading={create.isPending}>
          Create challenge
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ChallengeCard({ challenge, communityId }: { challenge: { id: string; title: string; metric: string; targetValue: number; unit: string; startsOn: string; endsOn: string; totalContribution: number; participantCount: number; joined: boolean; progressPct: number }; communityId: string }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState('1');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  const pct = Math.max(0, Math.min(100, challenge.progressPct));

  const join = useMutation({
    mutationFn: () => api.community.joinChallenge(challenge.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['community', communityId] });
      setMsg('Joined the challenge.');
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : 'Could not join.'),
  });

  const contribute = useMutation({
    mutationFn: () => api.community.contribute(challenge.id, { amount: Number(amount) || 0, note: note.trim() || undefined }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['community', communityId] });
      setMsg('Contribution recorded.');
      setNote('');
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : 'Could not record the contribution.'),
  });

  return (
    <li className="rounded-xl border border-forest-100 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-forest-950">{challenge.title}</h3>
        <Badge tone="neutral">
          {formatDate(challenge.startsOn)} → {formatDate(challenge.endsOn)}
        </Badge>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between text-xs text-forest-700">
          <span>
            {formatNumber(challenge.totalContribution, 1)} / {formatNumber(challenge.targetValue, 1)} {challenge.unit}
          </span>
          <span>{Math.round(pct)}%</span>
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-forest-100" role="img" aria-label={`${Math.round(pct)} percent of target`}>
          <div className="h-full rounded-full bg-forest-600" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-forest-600">{challenge.participantCount} participant(s) · metric: {challenge.metric}</p>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        {!challenge.joined ? (
          <Button variant="secondary" loading={join.isPending} onClick={() => join.mutate()}>
            Join
          </Button>
        ) : (
          <>
            <Field label="Your contribution" id={`contrib-${challenge.id}`}>
              <TextInput id={`contrib-${challenge.id}`} type="number" value={amount} onChange={setAmount} />
            </Field>
            <Field label="Note (optional)" id={`note-${challenge.id}`}>
              <TextInput id={`note-${challenge.id}`} value={note} onChange={setNote} placeholder="e.g. 3 carpool trips" />
            </Field>
            <Button loading={contribute.isPending} onClick={() => contribute.mutate()}>
              Record
            </Button>
          </>
        )}
      </div>
      {msg ? (
        <p className="mt-2 text-xs text-forest-700" role="status">
          {msg}
        </p>
      ) : null}
    </li>
  );
}

function CommunityDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const detail = useQuery({ queryKey: ['community', id], queryFn: () => api.community.detail(id), staleTime: 30_000 });
  const [showChallenge, setShowChallenge] = useState(false);
  const [invite, setInvite] = useState('');

  const community = detail.data?.community;
  const role = detail.data?.role;

  return (
    <div>
      <Button variant="ghost" className="mb-4" onClick={onBack}>
        ← All communities
      </Button>

      {detail.isLoading ? (
        <SkeletonCard lines={5} />
      ) : detail.isError ? (
        <ErrorState message="Could not load this community." onRetry={() => void detail.refetch()} />
      ) : community ? (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title={community.name}
              subtitle={[community.city, `${community.memberCount} members`].filter(Boolean).join(' · ')}
              action={role ? <Badge tone="good">your role: {role}</Badge> : null}
            />
            {community.description ? <p className="text-sm text-forest-700">{community.description}</p> : null}
            <p className="mt-2 text-xs text-forest-600">
              {community.activeChallenges} active challenge(s) · {formatNumber(community.totalCo2eSavedKg, 1)} kg CO₂e reported by members
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    const r = await api.community.inviteCode(id);
                    setInvite(r.code);
                  } catch {
                    setInvite('Could not fetch an invite code.');
                  }
                }}
              >
                Get invite code
              </Button>
              {invite ? (
                <code className="rounded-lg bg-forest-100 px-3 py-2 font-mono text-sm text-forest-900" aria-label="Invite code">
                  {invite}
                </code>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Challenges"
              action={
                role === 'organizer' || role === 'admin' ? (
                  <Button variant="secondary" onClick={() => setShowChallenge((v) => !v)}>
                    {showChallenge ? 'Close' : 'New challenge'}
                  </Button>
                ) : null
              }
            />
            {showChallenge ? (
              <div className="mb-4">
                <CreateChallengeForm communityId={id} onDone={() => setShowChallenge(false)} />
              </div>
            ) : null}
            {detail.data?.challenges.length ? (
              <ul className="space-y-3">
                {detail.data.challenges.map((ch) => (
                  <ChallengeCard key={ch.id} challenge={ch} communityId={id} />
                ))}
              </ul>
            ) : (
              <EmptyState title="No challenges yet" body="Challenges are collective, opt-in goals — contributions are recorded with notes and never auto-counted." />
            )}
            <div className="mt-3">
              <Notice>
                Contribution totals are self-reported by members and shown as reported — AEROLIFE does not verify them or convert them into
                guaranteed savings.
              </Notice>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

export function CommunityPage() {
  const [selected, setSelected] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinMsg, setJoinMsg] = useState('');

  const list = useQuery({ queryKey: ['communities'], queryFn: api.community.list, staleTime: 30_000 });

  if (selected) return <CommunityDetail id={selected} onBack={() => setSelected(null)} />;

  return (
    <div className="animate-[fade-in_240ms_ease-out]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-forest-950">Community</h1>
          <p className="mt-1 max-w-2xl text-sm text-forest-700">
            Neighbourhood groups and opt-in challenges. Collective progress is shown as members report it — contributions are transparent,
            self-reported and never presented as verified reductions.
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>{showCreate ? 'Close' : 'Create community'}</Button>
      </div>

      {showCreate ? (
        <div className="mb-5">
          <Card>
            <CardHeader title="Create a community" subtitle="You become the organizer" />
            <CreateCommunityForm onDone={() => setShowCreate(false)} />
          </Card>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div>
          {list.isLoading ? (
            <SkeletonCard lines={5} />
          ) : list.isError ? (
            <ErrorState message="Could not load communities." onRetry={() => void list.refetch()} />
          ) : list.data && list.data.communities.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2">
              {list.data.communities.map((c) => (
                <li key={c.id}>
                  <button type="button" className="card h-full w-full p-5 text-left transition-shadow hover:shadow-raised" onClick={() => setSelected(c.id)}>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-semibold text-forest-950">{c.name}</h2>
                      <Badge tone="neutral">{c.memberCount} members</Badge>
                    </div>
                    {c.city ? <p className="mt-1 text-xs text-forest-600">{c.city}</p> : null}
                    <p className="mt-2 line-clamp-3 text-sm text-forest-700">{c.description ?? 'No description provided.'}</p>
                    <p className="mt-3 text-xs font-semibold text-forest-700">Open →</p>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No communities yet"
              body="Create one for your neighbourhood, building or school — or join with an invite code from a friend."
            />
          )}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Join with a code" />
            <Field label="Invite code" id="join-code">
              <TextInput id="join-code" value={joinCode} onChange={setJoinCode} placeholder="e.g. GRNBLOCK42" />
            </Field>
            <Button
              className="mt-3 w-full"
              loading={false}
              onClick={async () => {
                try {
                  await api.community.joinByCode(joinCode.trim());
                  setJoinMsg('Joined!');
                  await list.refetch();
                } catch (e) {
                  setJoinMsg(e instanceof Error ? e.message : 'Could not join.');
                }
              }}
            >
              Join community
            </Button>
            {joinMsg ? (
              <p className="mt-2 text-xs text-forest-700" role="status">
                {joinMsg}
              </p>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="How this stays honest" />
            <ul className="space-y-2 text-xs leading-relaxed text-forest-700">
              <li>• Challenges are opt-in; leaving or skipping is always allowed.</li>
              <li>• Contributions are self-reported and shown as reported.</li>
              <li>• No leaderboard shaming — progress bars, not rankings of people.</li>
              <li>• Personal details stay private; only your display name is shown.</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
