import { z } from 'zod';

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    // The error handler maps ZodError to a 400 with field-level details.
    throw result.error;
  }
  return result.data;
}

export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const personaSchema = z.enum(['family', 'student', 'senior', 'organizer', 'organization']);
export const aqiStandardSchema = z.enum(['cpcb', 'us-epa']).optional();
export const travelModeSchema = z.enum([
  'walk',
  'cycle',
  'bus',
  'metro',
  'car_petrol',
  'car_diesel',
  'car_ev',
  'carpool',
  'motorcycle',
]);

export const placeSchema = z.object({
  name: z.string().min(1).max(160),
  admin1: z.string().max(160).nullish(),
  country: z.string().max(160).nullish(),
  countryCode: z.string().max(8).nullish(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().max(64).nullish(),
});

export const locationQuerySchema = placeSchema.extend({
  standard: aqiStandardSchema,
});

export const locationCreateSchema = z.object({
  place: placeSchema,
  label: z.string().trim().min(1).max(60).optional(),
  isPrimary: z.boolean().optional(),
});

export const environmentQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  name: z.string().trim().max(160).optional(),
  admin1: z.string().trim().max(160).optional(),
  country: z.string().trim().max(160).optional(),
  countryCode: z.string().trim().max(8).optional(),
  timezone: z.string().trim().max(64).optional(),
  standard: aqiStandardSchema,
});

export const optionalPlaceQuerySchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    name: z.string().trim().max(160).optional(),
    admin1: z.string().trim().max(160).optional(),
    country: z.string().trim().max(160).optional(),
    countryCode: z.string().trim().max(8).optional(),
    timezone: z.string().trim().max(64).optional(),
    standard: aqiStandardSchema,
  })
  .refine((value) => (value.latitude == null) === (value.longitude == null), {
    message: 'Provide both latitude and longitude, or neither.',
    path: ['latitude'],
  });

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2, 'Enter at least two characters').max(120),
  limit: z.coerce.number().int().min(1).max(10).optional(),
});

export const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(200),
  displayName: z.string().trim().min(2).max(60),
  persona: personaSchema,
  timezone: z.string().max(64).optional(),
  location: placeSchema.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});

export const homeSchema = z.object({
  dwelling: z.enum(['apartment', 'house', 'shared', 'other']),
  rooms: z.number().int().min(1).max(30),
  areaM2: z.number().min(5).max(2000).nullable(),
  ceilingHeightM: z.number().min(2).max(6).nullable(),
  ventilation: z.enum(['windows', 'mechanical', 'both', 'none']),
  purifier: z.enum(['none', 'one-room', 'multiple']),
  cookingFuel: z.enum(['lpg', 'natural-gas', 'electric', 'biomass', 'mixed']),
  smokingIndoors: z.boolean(),
  incenseOrCandles: z.enum(['never', 'sometimes', 'daily']),
  dampOrMould: z.boolean(),
});

export const householdSchema = z.object({
  adults: z.number().int().min(0).max(20),
  children: z.number().int().min(0).max(20),
  seniors: z.number().int().min(0).max(20),
  sensitiveMembers: z.boolean(),
  notes: z.string().max(500),
});

export const transportSchema = z.object({
  modes: z.array(travelModeSchema).min(1).max(9),
  carOccupancy: z.number().int().min(1).max(8),
  hasVehicle: z.boolean(),
  licence: z.boolean(),
  maxWalkMinutes: z.number().int().min(1).max(240),
});

export const activitiesSchema = z.object({
  wakeTime: timeSchema,
  workStart: timeSchema,
  workEnd: timeSchema,
  exercise: z.enum(['none', 'morning', 'evening', 'flexible']),
  outdoorMinutes: z.number().int().min(0).max(600),
  commuteMode: travelModeSchema,
  commuteMinutes: z.number().int().min(1).max(300),
  outdoorChores: z.boolean(),
});

export const notificationsSchema = z.object({
  enabled: z.boolean(),
  aqiThreshold: z.number().int().min(0).max(500),
  forecastAlerts: z.boolean(),
  betterWindowAlerts: z.boolean(),
  quietHours: z.object({ start: timeSchema, end: timeSchema }),
});

export const consentSchema = z.object({
  storeConversations: z.boolean(),
  shareAggregateCommunity: z.boolean(),
});

export const profilePatchSchema = z
  .object({
    displayName: z.string().trim().min(2).max(60),
    persona: personaSchema,
    timezone: z.string().max(64),
    home: homeSchema.nullable(),
    household: householdSchema,
    budget: z.enum(['free', 'low', 'medium', 'flexible']),
    transport: transportSchema,
    activities: activitiesSchema,
    notifications: notificationsSchema,
    consent: consentSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export const assistantMessageSchema = z.object({
  message: z.string().min(2).max(4000),
  conversationId: z.string().min(10).max(64).optional(),
  location: placeSchema,
});

export const conversationCreateSchema = z.object({
  title: z.string().max(120).optional(),
});

export const travelCompareSchema = z.object({
  origin: placeSchema,
  destination: placeSchema,
  departAt: z.string().datetime().optional(),
  occupancy: z.number().int().min(1).max(8).optional(),
});

export const journeyLogSchema = z.object({
  mode: travelModeSchema,
  baselineMode: travelModeSchema.optional(),
  distanceKm: z.number().min(0.05).max(2000),
  occupancy: z.number().int().min(1).max(8).optional(),
  occurredOn: dateSchema.optional(),
  label: z.string().max(200).optional(),
});

export const energyLogSchema = z.object({
  label: z.string().min(2).max(200),
  kwhSaved: z.number().min(0.01).max(10000),
  occurredOn: dateSchema.optional(),
  note: z.string().max(300).optional(),
});

export const impactSummaryQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export const alertQuerySchema = z.object({
  unread: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((value) => value === 'true' || value === '1'),
});

export const recommendationLogSchema = z.object({
  label: z.string().min(2).max(200),
  occurredOn: dateSchema.optional(),
  category: z.string().max(40).optional(),
});

export const communityCreateSchema = z.object({
  name: z.string().trim().min(3).max(80),
  city: z.string().trim().max(120).optional(),
  description: z.string().trim().max(600).optional(),
});

export const challengeCreateSchema = z.object({
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().max(800).optional(),
  metric: z.enum(['co2e_kg', 'trips', 'distance_km', 'energy_kwh']),
  targetValue: z.number().min(0.1).max(1_000_000),
  unit: z.string().trim().min(1).max(24),
  startsOn: dateSchema,
  endsOn: dateSchema,
});

export const contributionSchema = z.object({
  amount: z.number().min(0.01).max(100_000),
  note: z.string().max(300).optional(),
});

export const knowledgeAskSchema = z.object({
  question: z.string().min(3).max(1000),
});

export const knowledgeQuerySchema = z.object({
  q: z.string().trim().max(160).optional(),
});

export const locationBodySchema = z.object({
  location: placeSchema.optional(),
});

export const plannerStatusSchema = z.object({
  status: z.enum(['planned', 'completed', 'skipped']),
});

export const plannerLatestQuerySchema = z.object({
  date: dateSchema.optional(),
});

export const plannerHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(60).optional(),
});

export const communityJoinSchema = z.object({
  code: z.string().trim().min(4).max(32),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(200),
});

export const idParamSchema = z.object({ id: z.string().min(10).max(64) });
