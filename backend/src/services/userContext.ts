import type { EnvironmentBundle, UserProfile } from '@aerolife/shared';
import type { UserRepository } from '../db/repos/users.js';
import type { EnvironmentService } from './environment.js';
import { buildGuidanceContext, type GuidanceContext } from './context.js';
import { notFound } from '../lib/errors.js';

export interface ContextLocation {
  name: string;
  admin1?: string | null;
  country?: string | null;
  countryCode?: string | null;
  latitude: number;
  longitude: number;
  timezone?: string | null;
}

export interface UserContext {
  bundle: EnvironmentBundle;
  profile: UserProfile;
  ctx: GuidanceContext;
}

export async function loadUserContext(
  deps: { environment: EnvironmentService; users: UserRepository },
  userId: string,
  location: ContextLocation,
): Promise<UserContext> {
  const user = await deps.users.findById(userId);
  if (!user) throw notFound('User not found');
  const profileData = await deps.users.getProfile(userId);
  const profile = await deps.users.toUserProfile(user, profileData);
  const { bundle } = await deps.environment.get({
    latitude: location.latitude,
    longitude: location.longitude,
    name: location.name,
    admin1: location.admin1 ?? null,
    country: location.country ?? null,
    countryCode: location.countryCode ?? null,
    timezone: location.timezone ?? user.timezone,
  });
  return { bundle, profile, ctx: buildGuidanceContext(bundle, profile) };
}
