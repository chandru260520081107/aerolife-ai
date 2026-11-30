/**
 * Location picker: geocoding search, browser geolocation, saved locations.
 * Never fabricates coordinates — every selection comes from the user, the
 * browser's geolocation API, or a saved location.
 */
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Place } from '@aerolife/shared';
import { ApiError, api } from '../lib/api';
import { useApp } from '../state/app';
import { Badge, Button, Spinner } from './ui';

export function LocationPicker() {
  const { location, setLocation, locations, user } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [geoState, setGeoState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [geoError, setGeoError] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Debounce search input.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const search = useQuery({
    queryKey: ['place-search', debounced],
    queryFn: () => api.environment.search(debounced),
    enabled: open && debounced.length >= 2,
    staleTime: 60_000,
    retry: false,
  });

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node) && !triggerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function choose(place: Place) {
    setLocation({ ...place, timezone: place.timezone ?? location.timezone ?? undefined });
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  }

  function useGeolocation() {
    if (!('geolocation' in navigator)) {
      setGeoState('error');
      setGeoError('This browser does not support geolocation.');
      return;
    }
    setGeoState('loading');
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoState('idle');
        choose({
          name: 'My current location',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
      },
      (err) => {
        setGeoState('error');
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Search for a place instead.'
            : 'Could not determine your location. Search for a place instead.',
        );
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  const saved = locations.map((loc) => ({
    name: loc.label ?? loc.name,
    admin1: loc.admin1,
    country: loc.country,
    countryCode: loc.countryCode,
    latitude: loc.latitude,
    longitude: loc.longitude,
    timezone: loc.timezone,
  }));

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        className="btn-secondary max-w-[260px]"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden>📍</span>
        <span className="truncate">{location.name}</span>
        <span aria-hidden className="text-forest-400">
          ▾
        </span>
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Choose a location"
          className="absolute right-0 z-40 mt-2 w-[min(92vw,380px)] rounded-2xl border border-forest-200 bg-white p-4 shadow-raised animate-[fade-in_180ms_ease-out]"
        >
          <label htmlFor="place-search" className="label">
            Search for a city or place
          </label>
          <input
            id="place-search"
            className="field"
            type="search"
            placeholder="e.g. Delhi, Pune, London…"
            value={query}
            autoComplete="off"
            onChange={(e) => setQuery(e.target.value)}
          />

          <div className="mt-3 flex items-center gap-2">
            <Button variant="secondary" onClick={useGeolocation} loading={geoState === 'loading'}>
              Use my location
            </Button>
            {geoState === 'loading' ? <Spinner label="Locating" /> : null}
          </div>
          {geoError ? (
            <p className="mt-2 text-xs font-semibold text-red-700" role="alert">
              {geoError}
            </p>
          ) : null}

          <div className="mt-3 max-h-64 overflow-y-auto">
            {search.isFetching ? (
              <p className="py-3 text-sm text-forest-600">Searching…</p>
            ) : search.isError ? (
              <p className="py-3 text-sm text-red-700" role="alert">
                {search.error instanceof ApiError ? search.error.message : 'Search unavailable. No results were invented.'}
              </p>
            ) : search.data && search.data.results.length > 0 ? (
              <ul className="divide-y divide-forest-100">
                {search.data.results.map((place) => (
                  <li key={`${place.latitude},${place.longitude}`}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-forest-50"
                      onClick={() => choose(place)}
                    >
                      <span>
                        <span className="font-semibold text-forest-950">{place.name}</span>
                        <span className="block text-xs text-forest-600">
                          {[place.admin1, place.country].filter(Boolean).join(', ')}
                        </span>
                      </span>
                      <span className="text-xs tabular-nums text-forest-500">
                        {place.latitude.toFixed(2)}, {place.longitude.toFixed(2)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : debounced.length >= 2 ? (
              <p className="py-3 text-sm text-forest-600">No matches. Try a different spelling.</p>
            ) : null}

            {saved.length > 0 && !query ? (
              <>
                <p className="mt-2 px-2 text-xs font-semibold uppercase tracking-wide text-forest-600">Saved locations</p>
                <ul className="divide-y divide-forest-100">
                  {saved.map((place) => (
                    <li key={`${place.latitude},${place.longitude}`}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-forest-50"
                        onClick={() => choose(place)}
                      >
                        <span className="font-medium text-forest-900">{place.name}</span>
                        {user ? <Badge tone="good">saved</Badge> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>

          <p className="mt-3 border-t border-forest-100 pt-2 text-[11px] leading-relaxed text-forest-600">
            Coordinates come from the search provider or your browser's geolocation — never guessed.
          </p>
        </div>
      ) : null}
    </div>
  );
}
