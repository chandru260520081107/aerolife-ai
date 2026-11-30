/**
 * Global app state: session (auth), selected location, app meta.
 *
 * Session and meta are React Query caches; the selected location also persists
 * to localStorage so a refresh lands on the same place.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AppMeta, Place, SavedLocation, UserProfile } from '@aerolife/shared';
import { ApiError, api } from '../lib/api';

const LOCATION_KEY = 'aerolife.selectedLocation';

/** Default location used before the user picks one (Delhi, clearly labelled). */
const DEFAULT_LOCATION: Place = {
  name: 'Delhi',
  admin1: 'Delhi',
  country: 'India',
  countryCode: 'IN',
  latitude: 28.6139,
  longitude: 77.209,
  timezone: 'Asia/Kolkata',
};

interface AppState {
  meta: AppMeta | null;
  metaLoading: boolean;
  user: { id: string; email: string; displayName: string; persona: string } | null;
  profile: UserProfile | null;
  locations: SavedLocation[];
  authLoading: boolean;
  location: Place;
  setLocation: (place: Place) => void;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppState | null>(null);

function readStoredLocation(): Place {
  try {
    const raw = localStorage.getItem(LOCATION_KEY);
    if (!raw) return DEFAULT_LOCATION;
    const parsed = JSON.parse(raw) as Place;
    if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') return parsed;
  } catch {
    /* corrupted storage → default */
  }
  return DEFAULT_LOCATION;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [location, setLocationState] = useState<Place>(readStoredLocation);

  const setLocation = useCallback((place: Place) => {
    setLocationState(place);
    try {
      localStorage.setItem(LOCATION_KEY, JSON.stringify(place));
    } catch {
      /* storage unavailable — keep in memory */
    }
    // Environmental data is place-specific: drop cached bundles so the next
    // page fetches for the new location.
    void queryClient.invalidateQueries({ queryKey: ['environment'] });
    void queryClient.invalidateQueries({ queryKey: ['brief'] });
  }, [queryClient]);

  const metaQuery = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: 10 * 60_000 });

  const sessionQuery = useQuery({
    queryKey: ['session'],
    queryFn: async () => {
      try {
        return await api.auth.me();
      } catch (error) {
        if (error instanceof ApiError && error.isAuth) return null;
        throw error;
      }
    },
    staleTime: 60_000,
    retry: false,
  });

  // Once signed in, adopt the account's primary location automatically.
  const primary = sessionQuery.data?.primaryLocation;
  useEffect(() => {
    if (!primary) return;
    const stored = readStoredLocation();
    const isDefault = stored.latitude === DEFAULT_LOCATION.latitude && stored.longitude === DEFAULT_LOCATION.longitude;
    if (isDefault) {
      setLocation({
        name: primary.name,
        admin1: primary.admin1,
        country: primary.country,
        countryCode: primary.countryCode,
        latitude: primary.latitude,
        longitude: primary.longitude,
        timezone: primary.timezone,
      });
    }
  }, [primary, setLocation]);

  const refreshSession = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['session'] });
  }, [queryClient]);

  const logout = useCallback(async () => {
    await api.auth.logout();
    queryClient.setQueryData(['session'], null);
    await queryClient.invalidateQueries();
  }, [queryClient]);

  const value = useMemo<AppState>(
    () => ({
      meta: metaQuery.data ?? null,
      metaLoading: metaQuery.isLoading,
      user: sessionQuery.data?.user ?? null,
      profile: sessionQuery.data?.profile ?? null,
      locations: sessionQuery.data?.locations ?? [],
      authLoading: sessionQuery.isLoading,
      location,
      setLocation,
      refreshSession,
      logout,
    }),
    [metaQuery.data, metaQuery.isLoading, sessionQuery.data, sessionQuery.isLoading, location, setLocation, refreshSession, logout],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

/** Signed-in user or null. Redirects are handled by <RequireAuth>. */
export function useSession() {
  const { user, profile, authLoading } = useApp();
  return { user, profile, loading: authLoading };
}
