import type { AuthUser, Place, UserProfile } from '@aerolife/shared';
import { randomUUID } from 'node:crypto';
import type { UserRow } from '../db/repos/users.js';
import type { LocationRow } from '../db/repos/locations.js';
import type { ContextLocation } from '../services/userContext.js';
import type { AppDependencies } from '../wiring.js';
import { badRequest, notFound } from '../lib/errors.js';

export function publicUser(user: UserRow): AuthUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    persona: user.persona,
  };
}

export async function loadProfile(deps: AppDependencies, userId: string): Promise<UserProfile> {
  const user = await deps.repos.users.findById(userId);
  if (!user) throw notFound('User not found');
  const profile = await deps.repos.users.getProfile(userId);
  return deps.repos.users.toUserProfile(user, profile);
}

export function locationToPlace(location: LocationRow): Place {
  return {
    name: location.name,
    admin1: location.admin1,
    country: location.country,
    countryCode: location.countryCode,
    latitude: location.latitude,
    longitude: location.longitude,
  };
}

export function locationToContext(location: LocationRow): ContextLocation {
  return {
    name: location.name,
    admin1: location.admin1,
    country: location.country,
    countryCode: location.countryCode,
    latitude: location.latitude,
    longitude: location.longitude,
    timezone: location.timezone,
  };
}

export interface PlaceInput {
  name: string;
  admin1?: string | null;
  country?: string | null;
  countryCode?: string | null;
  latitude: number;
  longitude: number;
  timezone?: string | null;
}

/**
 * Resolve a location from an explicit place, or fall back to the user's saved
 * primary location. Never invents coordinates.
 */
export async function resolveLocation(
  deps: AppDependencies,
  userId: string,
  place?: PlaceInput | null,
): Promise<ContextLocation> {
  if (place && Number.isFinite(place.latitude) && Number.isFinite(place.longitude)) {
    return {
      name: place.name,
      admin1: place.admin1 ?? null,
      country: place.country ?? null,
      countryCode: place.countryCode ?? null,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: place.timezone ?? null,
    };
  }
  const primary = await deps.repos.locations.getPrimary(userId);
  if (!primary) {
    throw badRequest('Choose a location first, or save a primary location in your profile.');
  }
  return locationToContext(primary);
}

export function assertTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
  } catch {
    throw badRequest('Unknown timezone. Use an IANA name such as Asia/Kolkata.');
  }
}

export async function recordAudit(
  deps: AppDependencies,
  userId: string | null,
  action: string,
  meta: Record<string, unknown> = {},
): Promise<void> {
  try {
    await deps.db.query(
      'INSERT INTO audit_events (id, user_id, action, meta) VALUES ($1, $2, $3, $4)',
      [randomUUID(), userId, action, JSON.stringify(meta)],
    );
  } catch {
    // Auditing must never break the user-facing request.
  }
}
