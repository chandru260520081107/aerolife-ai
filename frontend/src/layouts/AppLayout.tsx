/**
 * App shell: responsive sidebar (desktop) / bottom-nav (mobile) + top bar
 * with location picker and notification centre.
 */
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useApp } from '../state/app';
import { initials } from '../lib/format';
import { LocationPicker } from '../components/LocationPicker';
import { Badge, Button } from '../components/ui';

const NAV = [
  { to: '/', label: 'Overview', icon: '◧', end: true },
  { to: '/air', label: 'Live Air Quality', icon: '≋' },
  { to: '/assistant', label: 'AI Assistant', icon: '✦' },
  { to: '/planner', label: 'Daily Planner', icon: '🕗' },
  { to: '/indoor', label: 'Indoor Air', icon: '⌂' },
  { to: '/travel', label: 'Smart Travel', icon: '⇢' },
  { to: '/community', label: 'Community', icon: '❋' },
  { to: '/impact', label: 'My Impact', icon: '↗' },
  { to: '/knowledge', label: 'Knowledge', icon: '📖' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
] as const;

function NotificationCenter() {
  const { user } = useApp();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const alerts = useQuery({
    queryKey: ['alerts'],
    queryFn: api.alerts.list,
    enabled: !!user,
    staleTime: 60_000,
  });

  const unread = alerts.data?.unread ?? 0;

  async function markAll() {
    await api.alerts.markAllRead();
    await queryClient.invalidateQueries({ queryKey: ['alerts'] });
  }

  if (!user) return null;

  return (
    <div className="relative">
      <button
        type="button"
        className="btn-ghost relative px-2.5"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden className="text-lg">
          🔔
        </span>
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-40 mt-2 w-[min(92vw,380px)] rounded-2xl border border-forest-200 bg-white p-4 shadow-raised"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-forest-950">Notifications</h2>
            {unread > 0 ? (
              <button type="button" className="text-xs font-semibold text-forest-700 underline" onClick={markAll}>
                Mark all read
              </button>
            ) : null}
          </div>
          {alerts.isLoading ? (
            <p className="py-4 text-sm text-forest-600">Loading alerts…</p>
          ) : alerts.data && alerts.data.alerts.length > 0 ? (
            <ul className="max-h-80 divide-y divide-forest-100 overflow-y-auto">
              {alerts.data.alerts.slice(0, 12).map((alert) => (
                <li key={alert.id} className="py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-sm font-semibold ${alert.readAt ? 'text-forest-600' : 'text-forest-950'}`}>{alert.title}</p>
                    <Badge tone={alert.severity === 'critical' ? 'bad' : alert.severity === 'warning' ? 'warn' : 'info'}>
                      {alert.severity}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-forest-700">{alert.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-sm text-forest-600">No alerts right now. Forecasts are checked whenever you open the app.</p>
          )}
          <p className="mt-2 border-t border-forest-100 pt-2 text-[11px] text-forest-600">
            Alerts are predictions, not certainties — check live readings before acting.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function AINotice() {
  const { meta } = useApp();
  if (!meta) return null;
  return (
    <p className="hidden text-[11px] text-forest-600 lg:block" title={meta.ai.disclosure}>
      {meta.ai.configured ? `Gemini: ${meta.ai.model}` : 'Guidance engine: rules (AI not configured)'}
      {meta.data.mode === 'mock' ? ' · MOCK DATA MODE' : ''}
    </p>
  );
}

export function AppLayout() {
  const { user, profile, logout, meta } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  async function onLogout() {
    await logout();
    queryClient.clear();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-dvh lg:flex">
      {/* Skip link (WCAG 2.4.1) */}
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-forest-900 focus:px-4 focus:py-2 focus:text-white">
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-forest-100 bg-forest-950 text-forest-100 lg:flex">
        <div className="px-5 py-5">
          <p className="text-lg font-bold tracking-tight text-white">
            AERO<span className="text-forest-300">LIFE</span> <span className="text-xs font-semibold align-super text-forest-400">AI</span>
          </p>
          <p className="mt-0.5 text-[11px] text-forest-300">Environmental intelligence</p>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-2.5 pb-4">
          <ul className="space-y-0.5">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={'end' in item ? item.end : false}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      isActive ? 'bg-forest-800 text-white' : 'text-forest-200 hover:bg-forest-900 hover:text-white'
                    }`
                  }
                >
                  <span aria-hidden className="w-4 text-center opacity-80">
                    {item.icon}
                  </span>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="border-t border-forest-900 px-4 py-4 text-[11px] leading-relaxed text-forest-300">
          {meta ? (
            <>
              <p>Data: {meta.data.mode === 'mock' ? <strong className="text-yellow-300">MOCK</strong> : meta.data.mode}</p>
              <p className="mt-0.5">{meta.data.airProvider}</p>
            </>
          ) : null}
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-forest-950/50" onClick={() => setMobileOpen(false)} />
          <nav aria-label="Main" className="absolute left-0 top-0 h-dvh w-64 overflow-y-auto bg-forest-950 p-4 text-forest-100 shadow-raised">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-lg font-bold text-white">
                AERO<span className="text-forest-300">LIFE</span> AI
              </p>
              <button type="button" className="btn-ghost text-forest-200" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                ✕
              </button>
            </div>
            <ul className="space-y-0.5">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={'end' in item ? item.end : false}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium ${isActive ? 'bg-forest-800 text-white' : 'text-forest-200'}`
                    }
                  >
                    <span aria-hidden className="w-4 text-center opacity-80">
                      {item.icon}
                    </span>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            {user ? (
              <Button variant="secondary" className="mt-4 w-full" onClick={onLogout}>
                Sign out
              </Button>
            ) : null}
          </nav>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-forest-100 bg-white/85 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              className="btn-ghost px-2 lg:hidden"
              aria-label="Open menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <span aria-hidden className="text-xl">
                ☰
              </span>
            </button>
            <AINotice />
            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <LocationPicker />
              <NotificationCenter />
              {user ? (
                <div className="flex items-center gap-2">
                  <NavLink
                    to="/settings"
                    className="grid size-9 place-items-center rounded-full bg-forest-800 text-xs font-bold text-white"
                    aria-label={`Account settings for ${user.displayName}`}
                    title={user.displayName}
                  >
                    {initials(user.displayName)}
                  </NavLink>
                </div>
              ) : (
                <NavLink to="/login" className="btn-primary">
                  Sign in
                </NavLink>
              )}
            </div>
          </div>
          {meta?.data.mode === 'mock' ? (
            <p className="bg-yellow-200 px-4 py-1.5 text-center text-xs font-semibold text-yellow-950 sm:px-6" role="status">
              Mock data mode: readings on this deployment are synthetic and clearly labelled. Set DATA_MODE=live with provider access for real
              readings.
            </p>
          ) : null}
        </header>

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>

        <footer className="border-t border-forest-100 px-4 py-5 text-center text-xs text-forest-600 sm:px-6">
          AEROLIFE AI — general environmental information, not medical advice. Impact figures are documented estimates, not measurements.{' '}
          {profile ? `Signed in as ${profile.email}.` : null}
        </footer>
      </div>
    </div>
  );
}
