import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PERSONAS, type Persona } from '@aerolife/shared';
import { ApiError, api } from '../lib/api';
import { useApp } from '../state/app';
import { Button, Field, TextInput } from '../components/ui';

type Mode = 'login' | 'register';

export function LoginPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [persona, setPersona] = useState<Persona>('student');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { refreshSession, meta } = useApp();

  const from = (location.state as { from?: string } | null)?.from ?? '/';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setBusy(true);
    try {
      if (mode === 'login') {
        await api.auth.login({ email, password });
      } else {
        await api.auth.register({
          email,
          password,
          displayName,
          persona,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
      }
      await refreshSession();
      await queryClient.invalidateQueries();
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (Array.isArray(err.details)) {
          const map: Record<string, string> = {};
          for (const d of err.details as Array<{ path?: string; message?: string }>) {
            if (d.path) map[d.path] = d.message ?? 'Invalid value';
          }
          setFieldErrors(map);
        }
      } else {
        setError('Could not reach the server. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-forest-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute inset-0 opacity-30" style={{ background: 'radial-gradient(700px 400px at 20% 20%, #2d705a, transparent), radial-gradient(600px 500px at 90% 80%, #1f493d, transparent)' }} />
        <div className="relative">
          <p className="text-2xl font-bold tracking-tight">
            AERO<span className="text-forest-300">LIFE</span> AI
          </p>
          <p className="mt-1 text-sm text-forest-300">Environmental intelligence for real decisions</p>
        </div>
        <div className="relative max-w-md space-y-5">
          <h1 className="text-3xl font-bold leading-tight">
            Breathe better with live air quality and personalised, evidence-based actions.
          </h1>
          <ul className="space-y-2.5 text-sm text-forest-100">
            <li>✓ Live and forecast readings with the data source always visible</li>
            <li>✓ Pollution-aware daily routines, indoor advice and travel comparisons</li>
            <li>✓ Transparent impact formulas — estimates labelled as estimates</li>
            <li>✓ Server-side Gemini reasoning with a deterministic fallback</li>
          </ul>
        </div>
        <p className="relative text-xs text-forest-400">
          General environmental information, not medical advice. Mock data is always labelled.
        </p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <p className="text-lg font-bold text-forest-950 lg:hidden">
            AERO<span className="text-forest-600">LIFE</span> AI
          </p>

          <div role="tablist" aria-label="Sign in or create account" className="mt-6 mb-6 inline-flex rounded-xl border border-forest-200 bg-white p-1">
            {(['login', 'register'] as Mode[]).map((m) => (
              <button
                key={m}
                role="tab"
                type="button"
                aria-selected={mode === m}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${mode === m ? 'bg-forest-900 text-white' : 'text-forest-700 hover:bg-forest-50'}`}
                onClick={() => {
                  setMode(m);
                  setError('');
                  setFieldErrors({});
                }}
              >
                {m === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          <h2 className="text-xl font-bold text-forest-950">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="mt-1 text-sm text-forest-700">
            {mode === 'login'
              ? 'Sign in to see your locations, routines and impact.'
              : 'Pick the profile that fits — you can change it any time in Settings.'}
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            {mode === 'register' ? (
              <Field label="Your name" id="displayName" error={fieldErrors.displayName}>
                <TextInput id="displayName" value={displayName} onChange={setDisplayName} autoComplete="name" required placeholder="e.g. Asha Sharma" />
              </Field>
            ) : null}

            <Field label="Email" id="email" error={fieldErrors.email}>
              <TextInput id="email" type="email" value={email} onChange={setEmail} autoComplete="email" required placeholder="you@example.com" />
            </Field>

            <Field
              label="Password"
              id="password"
              error={fieldErrors.password}
              hint={mode === 'register' ? 'At least 10 characters with a mix of letters and numbers.' : undefined}
            >
              <TextInput
                id="password"
                type="password"
                value={password}
                onChange={setPassword}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                hint={mode === 'register' ? 'At least 10 characters with a mix of letters and numbers.' : undefined}
              />
            </Field>

            {mode === 'register' ? (
              <fieldset>
                <legend className="label">I am a…</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PERSONAS.map((p) => (
                    <label
                      key={p.id}
                      className={`cursor-pointer rounded-xl border p-3 text-sm transition-colors ${
                        persona === p.id ? 'border-forest-700 bg-forest-50 ring-1 ring-forest-700' : 'border-forest-200 bg-white hover:bg-forest-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="persona"
                        value={p.id}
                        checked={persona === p.id}
                        onChange={() => setPersona(p.id)}
                        className="sr-only"
                      />
                      <span className="block font-semibold text-forest-950">{p.label}</span>
                      <span className="mt-0.5 block text-xs text-forest-600">{p.description}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            {error ? (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
                {error}
              </p>
            ) : null}

            <Button type="submit" className="w-full" loading={busy}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <p className="mt-5 text-xs leading-relaxed text-forest-600">
            Sessions use an httpOnly cookie. Your profile, conversations and impact records stay in your account, and Settings lets you export or
            delete everything. {meta?.ai.configured ? null : 'This deployment runs deterministic guidance (labelled “rules”), not Gemini.'}
          </p>
        </div>
      </div>
    </div>
  );
}
