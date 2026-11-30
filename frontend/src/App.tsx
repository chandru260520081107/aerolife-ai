import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AppLayout } from './layouts/AppLayout';
import { useApp } from './state/app';
import { Spinner } from './components/ui';

import { OverviewPage } from './pages/Overview';
import { AirQualityPage } from './pages/AirQuality';
import { AssistantPage } from './pages/Assistant';
import { PlannerPage } from './pages/Planner';
import { IndoorPage } from './pages/Indoor';
import { TravelPage } from './pages/Travel';
import { CommunityPage } from './pages/Community';
import { ImpactPage } from './pages/Impact';
import { KnowledgePage } from './pages/Knowledge';
import { SettingsPage } from './pages/Settings';
import { LoginPage } from './pages/Login';

function FullScreenSpinner({ label }: { label: string }) {
  return (
    <div className="grid min-h-dvh place-items-center gap-3" role="status" aria-live="polite">
      <Spinner label={label} />
      <p className="text-sm text-forest-700">{label}…</p>
    </div>
  );
}

/** Redirects to /login preserving the intended destination. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, authLoading } = useApp();
  const location = useLocation();
  if (authLoading) return <FullScreenSpinner label="Checking your session" />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return <>{children}</>;
}

function RequireGuest({ children }: { children: ReactNode }) {
  const { user, authLoading } = useApp();
  if (authLoading) return <FullScreenSpinner label="Checking your session" />;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <RequireGuest>
            <LoginPage />
          </RequireGuest>
        }
      />
      <Route element={<AppLayout />}>
        <Route
          index
          element={
            <RequireAuth>
              <OverviewPage />
            </RequireAuth>
          }
        />
        <Route
          path="air"
          element={
            <RequireAuth>
              <AirQualityPage />
            </RequireAuth>
          }
        />
        <Route
          path="assistant"
          element={
            <RequireAuth>
              <AssistantPage />
            </RequireAuth>
          }
        />
        <Route
          path="planner"
          element={
            <RequireAuth>
              <PlannerPage />
            </RequireAuth>
          }
        />
        <Route
          path="indoor"
          element={
            <RequireAuth>
              <IndoorPage />
            </RequireAuth>
          }
        />
        <Route
          path="travel"
          element={
            <RequireAuth>
              <TravelPage />
            </RequireAuth>
          }
        />
        <Route
          path="community"
          element={
            <RequireAuth>
              <CommunityPage />
            </RequireAuth>
          }
        />
        <Route
          path="impact"
          element={
            <RequireAuth>
              <ImpactPage />
            </RequireAuth>
          }
        />
        <Route
          path="knowledge"
          element={
            <RequireAuth>
              <KnowledgePage />
            </RequireAuth>
          }
        />
        <Route
          path="settings"
          element={
            <RequireAuth>
              <SettingsPage />
            </RequireAuth>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
