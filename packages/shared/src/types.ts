/**
 * Shared domain contracts for AEROLIFE AI.
 *
 * These types are the single source of truth for the HTTP contract between the
 * backend and the web client. They intentionally contain no runtime secrets or
 * provider-specific fields: provider payloads are normalised in the backend.
 */

export type Persona = 'family' | 'student' | 'senior' | 'organizer' | 'organization';

export const PERSONAS: ReadonlyArray<{ id: Persona; label: string; description: string }> = [
  {
    id: 'family',
    label: 'Family household',
    description: 'Parents and children with different daily schedules.',
  },
  {
    id: 'student',
    label: 'Student / professional',
    description: 'Daily commutes, study or work, outdoor exercise.',
  },
  {
    id: 'senior',
    label: 'Senior / sensitive',
    description: 'Clear warnings and simple, low-effort actions.',
  },
  {
    id: 'organizer',
    label: 'Community organizer',
    description: 'Neighbourhood insight and collective challenges.',
  },
  {
    id: 'organization',
    label: 'School / organization',
    description: 'Group scheduling, outdoor activity decisions, awareness.',
  },
];

export type AqiStandard = 'cpcb' | 'us-epa';

export type PollutantKey =
  | 'pm2_5'
  | 'pm10'
  | 'nitrogen_dioxide'
  | 'sulphur_dioxide'
  | 'carbon_monoxide'
  | 'ozone';

export const POLLUTANTS: ReadonlyArray<{
  key: PollutantKey;
  label: string;
  shortLabel: string;
  unit: string;
  description: string;
}> = [
  {
    key: 'pm2_5',
    label: 'Fine particles (PM2.5)',
    shortLabel: 'PM2.5',
    unit: 'µg/m³',
    description: 'Particles under 2.5 µm that penetrate deep into the respiratory tract.',
  },
  {
    key: 'pm10',
    label: 'Coarse particles (PM10)',
    shortLabel: 'PM10',
    unit: 'µg/m³',
    description: 'Particles under 10 µm including dust, pollen and smoke.',
  },
  {
    key: 'nitrogen_dioxide',
    label: 'Nitrogen dioxide',
    shortLabel: 'NO₂',
    unit: 'µg/m³',
    description: 'Mainly from traffic and combustion; an irritant gas.',
  },
  {
    key: 'sulphur_dioxide',
    label: 'Sulphur dioxide',
    shortLabel: 'SO₂',
    unit: 'µg/m³',
    description: 'From burning sulphur-containing fuels and some industrial processes.',
  },
  {
    key: 'carbon_monoxide',
    label: 'Carbon monoxide',
    shortLabel: 'CO',
    unit: 'µg/m³',
    description: 'Colourless gas from incomplete combustion; indoor sources matter too.',
  },
  {
    key: 'ozone',
    label: 'Ozone',
    shortLabel: 'O₃',
    unit: 'µg/m³',
    description: 'Formed in sunlight from traffic and industrial precursor gases.',
  },
];

export interface AqiCategoryInfo {
  /** Inclusive lower bound of the index range. */
  min: number;
  /** Inclusive upper bound of the index range. */
  max: number;
  label: string;
  /** Short, non-medical guidance. */
  advice: string;
  /** Fill colour for charts/badges (WCAG-checked pair with `onColor`). */
  color: string;
  onColor: string;
}

export interface SubIndex {
  pollutant: PollutantKey;
  value: number;
  unit: string;
  index: number;
  category: string;
}

export interface AqiResult {
  standard: AqiStandard;
  standardLabel: string;
  index: number;
  category: string;
  categoryColor: string;
  onColor: string;
  advice: string;
  dominantPollutant: PollutantKey | null;
  subIndices: SubIndex[];
  /** Methodology caveat shown in the UI. */
  basis: string;
}

export interface WeatherSnapshot {
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  windDirectionLabel: string | null;
  weatherCode: number | null;
  weatherLabel: string;
  precipitationMm: number | null;
  boundaryLayerHeightM: number | null;
  observedAt: string | null;
}

export interface PollutantReading {
  key: PollutantKey;
  label: string;
  shortLabel: string;
  unit: string;
  value: number | null;
  subIndex: number | null;
  category: string | null;
}

export interface ForecastPoint {
  time: string;
  pm2_5: number | null;
  pm10: number | null;
  aqi: number | null;
  temperatureC: number | null;
  windSpeedKmh: number | null;
  boundaryLayerHeightM: number | null;
  precipitationMm: number | null;
  isForecast: boolean;
}

export type DataMode = 'live' | 'mock' | 'stale';

export interface DataSourceInfo {
  provider: string;
  providerUrl: string;
  licence: string;
  model: 'observation' | 'modelled-estimate' | 'forecast' | 'mixed';
  fetchedAt: string;
  /** Age of the data in seconds, when known. */
  ageSeconds: number | null;
  mode: DataMode;
  note?: string;
}

export interface EnvironmentBundle {
  location: {
    name: string;
    admin1: string | null;
    country: string | null;
    countryCode: string | null;
    latitude: number;
    longitude: number;
    timezone: string;
  };
  current: {
    aqi: AqiResult;
    pollutants: PollutantReading[];
    weather: WeatherSnapshot;
    observedAt: string | null;
    isForecast: boolean;
  };
  forecast: ForecastPoint[];
  history: ForecastPoint[];
  sources: DataSourceInfo[];
  unavailable: string[];
  alerts: Alert[];
  stagnationRisk: StagnationRisk;
}

export interface StagnationRisk {
  score: number;
  level: 'low' | 'moderate' | 'high';
  factors: string[];
  explanation: string;
}

export interface Alert {
  id: string;
  kind: 'forecast-deterioration' | 'threshold-exceeded' | 'better-window' | 'system';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  payload?: Record<string, unknown>;
}

export interface Recommendation {
  id: string;
  title: string;
  action: string;
  why: string;
  when: string;
  category: 'outdoor' | 'indoor' | 'travel' | 'energy' | 'community' | 'health';
  cost: { level: 'free' | 'low' | 'medium' | 'long-term'; estimate: string };
  impact: {
    summary: string;
    co2eSavedKg?: number;
    exposureReductionPct?: number;
    confidence: 'low' | 'medium' | 'high';
  };
  feasibility: number;
  preferenceFit: number;
  benefit: number;
  source: 'gemini' | 'rules';
  assumptions: string[];
}

export interface RankedRecommendation extends Recommendation {
  score: number;
  rankExplanation: string;
}

export interface UserProfile {
  userId: string;
  email: string;
  displayName: string;
  persona: Persona;
  timezone: string;
  home: HomeProfile | null;
  household: HouseholdProfile;
  budget: BudgetLevel;
  transport: TransportPreferences;
  activities: ActivityPreferences;
  notifications: NotificationPreferences;
  consent: { storeConversations: boolean; shareAggregateCommunity: boolean };
  createdAt: string;
}

export type BudgetLevel = 'free' | 'low' | 'medium' | 'flexible';

export interface HomeProfile {
  dwelling: 'apartment' | 'house' | 'shared' | 'other';
  rooms: number;
  areaM2: number | null;
  ceilingHeightM: number | null;
  ventilation: 'windows' | 'mechanical' | 'both' | 'none';
  purifier: 'none' | 'one-room' | 'multiple';
  cookingFuel: 'lpg' | 'natural-gas' | 'electric' | 'biomass' | 'mixed';
  smokingIndoors: boolean;
  incenseOrCandles: 'never' | 'sometimes' | 'daily';
  dampOrMould: boolean;
}

export interface HouseholdProfile {
  adults: number;
  children: number;
  seniors: number;
  sensitiveMembers: boolean;
  notes: string;
}

export interface TransportPreferences {
  modes: TravelMode[];
  carOccupancy: number;
  hasVehicle: boolean;
  licence: boolean;
  maxWalkMinutes: number;
}

export interface ActivityPreferences {
  wakeTime: string;
  workStart: string;
  workEnd: string;
  exercise: 'none' | 'morning' | 'evening' | 'flexible';
  outdoorMinutes: number;
  commuteMode: TravelMode;
  commuteMinutes: number;
  outdoorChores: boolean;
}

export interface NotificationPreferences {
  enabled: boolean;
  aqiThreshold: number;
  forecastAlerts: boolean;
  betterWindowAlerts: boolean;
  quietHours: { start: string; end: string };
}

export type TravelMode =
  | 'walk'
  | 'cycle'
  | 'bus'
  | 'metro'
  | 'car_petrol'
  | 'car_diesel'
  | 'car_ev'
  | 'carpool'
  | 'motorcycle';

export interface JourneyOption {
  mode: TravelMode;
  label: string;
  distanceKm: number;
  durationMinutes: number;
  co2eGrams: number;
  co2ePerKm: number;
  co2eSavedGrams: number;
  savingsPct: number;
  exposure: {
    index: number;
    relative: number;
    note: string;
  };
  confidence: 'low' | 'medium' | 'high';
  assumptions: string[];
}

export interface TravelComparison {
  origin: Place;
  destination: Place;
  departAt: string;
  options: JourneyOption[];
  recommendedMode: TravelMode;
  recommendationWhy: string;
  methodology: {
    formula: string;
    factors: Array<{ mode: TravelMode; gramsPerKm: number; source: string }>;
    routingProvider: string;
    notes: string[];
  };
  safetyNote: string;
}

export interface Place {
  name: string;
  admin1?: string | null;
  country?: string | null;
  countryCode?: string | null;
  latitude: number;
  longitude: number;
  /** IANA time zone when the provider supplies it (geocoding, saved locations). */
  timezone?: string | null;
}

export interface PlannerItem {
  id: string;
  startTime: string;
  endTime: string;
  activity: string;
  recommendation: string;
  rationale: string;
  category: Recommendation['category'];
  exposureRisk: 'low' | 'moderate' | 'high';
  aqiAtTime: number | null;
  status: 'planned' | 'completed' | 'skipped';
  completedAt: string | null;
}

export interface Routine {
  id: string;
  date: string;
  source: 'gemini' | 'rules';
  createdAt: string;
  locationName: string;
  items: PlannerItem[];
  summary: string;
  adherence: { completed: number; skipped: number; planned: number; pct: number };
}

export interface IndoorRecommendation {
  id: string;
  tier: 'free' | 'low' | 'medium' | 'long-term';
  title: string;
  action: string;
  why: string;
  costEstimate: string;
  effort: 'low' | 'medium' | 'high';
  evidence: string;
  priority: number;
  assumptions: string[];
}

export interface IndoorAssessment {
  source: 'gemini' | 'rules';
  summary: string;
  estimatedCadrM3h: number | null;
  recommendedCadrM3h: number | null;
  ventilation: {
    bestWindow: { start: string; end: string; outdoorPm25: number } | null;
    advice: string;
  };
  recommendations: IndoorRecommendation[];
  limitations: string[];
}

export interface ImpactRecord {
  id: string;
  kind: 'journey' | 'energy' | 'recommendation' | 'community';
  label: string;
  occurredOn: string;
  co2eSavedGrams: number;
  confidence: 'low' | 'medium' | 'high';
  baseline: Record<string, unknown>;
  recommended: Record<string, unknown>;
  formula: string;
  source: 'user-logged' | 'estimated';
  createdAt: string;
}

export interface ImpactSummary {
  range: { from: string; to: string };
  totalCo2eSavedKg: number;
  totalJourneys: number;
  sustainableDistanceKm: number;
  recommendationsCompleted: number;
  energyActions: number;
  byKind: Record<string, number>;
  byWeek: Array<{ week: string; co2eSavedKg: number }>;
  milestones: Array<{ id: string; label: string; achieved: boolean; progress: number }>;
  confidenceNote: string;
  records: ImpactRecord[];
}

export interface CommunitySummary {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  description: string;
  memberCount: number;
  totalCo2eSavedKg: number;
  activeChallenges: number;
  joined: boolean;
  role: 'member' | 'organizer' | null;
}

export interface Challenge {
  id: string;
  communityId: string;
  title: string;
  description: string;
  metric: 'co2e_kg' | 'trips' | 'distance_km' | 'energy_kwh';
  targetValue: number;
  unit: string;
  startsOn: string;
  endsOn: string;
  participantCount: number;
  totalContribution: number;
  joined: boolean;
  myContribution: number;
  progressPct: number;
  createdByMe: boolean;
}

export interface KnowledgeArticle {
  slug: string;
  title: string;
  summary: string;
  readingMinutes: number;
  tags: string[];
  sections: Array<{ heading: string; body: string }>;
  sources: Array<{ title: string; url: string }>;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  persona: Persona;
}

/** Saved location as returned by /api/locations. */
export interface SavedLocation extends Place {
  id: string;
  label: string | null;
  isPrimary: boolean;
  timezone: string;
}

/**
 * Response of /api/auth/me, /api/profile and PATCH /api/profile.
 * `user` and `primaryLocation` are only present on /api/auth/me.
 */
export interface ProfileResponse {
  profile: UserProfile;
  locations: SavedLocation[];
  user?: AuthUser;
  primaryLocation?: SavedLocation | null;
}

export interface AppMeta {
  name: string;
  version: string;
  description: string;
  ai: {
    configured: boolean;
    model: string;
    /** Human-readable disclosure shown wherever guidance is generated. */
    disclosure: string;
  };
  data: {
    mode: DataMode;
    airProvider: string;
    weatherProvider: string;
    routingProvider: string;
    aqiStandards: Array<{ id: AqiStandard; label: string }>;
  };
  limits: {
    aiPerMinute: number;
    aiPerDay: number;
    maxMessageChars: number;
  };
  features: string[];
}

export interface HealthStatus {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptimeSeconds: number;
  version: string;
  database: { driver: 'postgres' | 'pglite'; ok: boolean };
  ai: { configured: boolean; model: string };
  dataMode: DataMode;
}

export type AssistantSource = 'gemini' | 'rules' | 'guard';

export interface AssistantContextMeta {
  locationName: string;
  aqi: number;
  category: string;
  standard: string;
  observedAt: string | null;
  dataMode: DataMode;
  providers: string[];
  bestWindow: { start: string; end: string; meanAqi: number } | null;
  dataGaps: string[];
}

export type AssistantEvent =
  | {
      type: 'meta';
      conversationId: string;
      userMessageId: string;
      source: AssistantSource;
      model: string | null;
      aiAvailable: boolean;
      context: AssistantContextMeta;
    }
  | { type: 'token'; text: string }
  | {
      type: 'done';
      messageId: string;
      source: AssistantSource;
      warnings: string[];
      usage?: { inputTokens: number; outputTokens: number };
    }
  | { type: 'error'; code: string; message: string };
