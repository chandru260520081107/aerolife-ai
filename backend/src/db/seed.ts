/**
 * Idempotent demo seed.
 *
 * Creates a single demo account with a saved location, a community, a challenge
 * and a few *user-logged* impact entries. Nothing here is presented as live
 * environmental data: the UI labels the account as a demo and the impact ledger
 * states that figures are estimates.
 *
 * Run with: npm run seed
 */
import { createDatabase } from './index.js';
import { runMigrations } from './migrate.js';
import { createUserRepository } from './repos/users.js';
import { createLocationRepository } from './repos/locations.js';
import { createCommunityRepository } from './repos/communities.js';
import { createImpactRepository } from './repos/impacts.js';
import { hashPassword } from '../security/password.js';
import { logger } from '../lib/logger.js';

const DEMO_EMAIL = 'demo@aerolife.ai';
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'AeroLife!2026';

function isoDay(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  const db = await createDatabase();
  await runMigrations(db);

  const users = createUserRepository(db);
  const locations = createLocationRepository(db);
  const communities = createCommunityRepository(db);
  const impacts = createImpactRepository(db);

  const existing = await users.findByEmail(DEMO_EMAIL);
  if (existing) {
    logger.info('seed.already_present', { email: DEMO_EMAIL });
    process.stdout.write(
      `\nDemo account already exists.\n  Email: ${DEMO_EMAIL}\n  Password: ${DEMO_PASSWORD}\n\n`,
    );
    await db.close();
    return;
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const user = await users.create({
    email: DEMO_EMAIL,
    passwordHash,
    displayName: 'Demo Resident',
    persona: 'family',
    timezone: 'Asia/Kolkata',
    profile: {
      home: {
        dwelling: 'apartment',
        rooms: 3,
        areaM2: 78,
        ceilingHeightM: 2.7,
        ventilation: 'both',
        purifier: 'one-room',
        cookingFuel: 'lpg',
        smokingIndoors: false,
        incenseOrCandles: 'sometimes',
        dampOrMould: false,
      },
      household: {
        adults: 2,
        children: 1,
        seniors: 0,
        sensitiveMembers: true,
        notes: 'One child with seasonal allergies. General demo data only.',
      },
      budget: 'low',
      transport: {
        modes: ['walk', 'cycle', 'bus', 'metro', 'carpool'],
        carOccupancy: 2,
        hasVehicle: true,
        licence: true,
        maxWalkMinutes: 25,
      },
      activities: {
        wakeTime: '06:30',
        workStart: '09:30',
        workEnd: '18:00',
        exercise: 'morning',
        outdoorMinutes: 40,
        commuteMode: 'metro',
        commuteMinutes: 35,
        outdoorChores: true,
      },
      notifications: {
        enabled: true,
        aqiThreshold: 100,
        forecastAlerts: true,
        betterWindowAlerts: true,
        quietHours: { start: '22:00', end: '06:00' },
      },
      consent: { storeConversations: true, shareAggregateCommunity: true },
    },
  });

  await locations.create(user.id, {
    label: 'Home',
    name: 'Bengaluru',
    admin1: 'Karnataka',
    country: 'India',
    countryCode: 'IN',
    latitude: 12.9716,
    longitude: 77.5946,
    timezone: 'Asia/Kolkata',
    isPrimary: true,
  });
  await locations.create(user.id, {
    label: 'Family home',
    name: 'New Delhi',
    admin1: 'Delhi',
    country: 'India',
    countryCode: 'IN',
    latitude: 28.6139,
    longitude: 77.209,
    timezone: 'Asia/Kolkata',
  });

  const community = await communities.create(user.id, {
    name: 'Indiranagar Clean Air Circle',
    city: 'Bengaluru',
    description:
      'A demonstration neighbourhood group. Challenges aggregate self-reported contributions only — no individual locations are shown.',
  });

  await communities.createChallenge(user.id, community.id, {
    title: 'Car-free commutes this fortnight',
    description:
      'Replace solo car trips with metro, bus, cycling or carpooling. Log only trips you actually made.',
    metric: 'trips',
    targetValue: 40,
    unit: 'trips',
    startsOn: isoDay(0),
    endsOn: isoDay(14),
  });
  await communities.createChallenge(user.id, community.id, {
    title: 'Cut 25 kg CO₂e together',
    description:
      'A demonstration CO₂e challenge. Contributions are estimates based on documented factors, not measured reductions.',
    metric: 'co2e_kg',
    targetValue: 25,
    unit: 'kg CO₂e',
    startsOn: isoDay(0),
    endsOn: isoDay(30),
  });

  await impacts.insert(user.id, {
    kind: 'journey',
    label: 'Metro instead of petrol car',
    occurredOn: isoDay(-1),
    co2eSavedGrams: 1548,
    confidence: 'medium',
    baseline: { mode: 'car_petrol', distanceKm: 12, occupancy: 1, co2eGrams: 2040 },
    recommended: { mode: 'metro', distanceKm: 12, occupancy: 1, co2eGrams: 492 },
    formula: '12.00 km × 170 g CO₂e/km ÷ 1 occupant − 12.00 km × 41 g CO₂e/passenger-km = 1,548 g avoided (estimate).',
    source: 'user-logged',
  });
  await impacts.insert(user.id, {
    kind: 'journey',
    label: 'Cycled to the market',
    occurredOn: isoDay(-3),
    co2eSavedGrams: 850,
    confidence: 'medium',
    baseline: { mode: 'car_petrol', distanceKm: 5, occupancy: 1, co2eGrams: 850 },
    recommended: { mode: 'cycle', distanceKm: 5, occupancy: 1, co2eGrams: 0 },
    formula: '5.00 km × 170 g CO₂e/km ÷ 1 occupant − 0 g = 850 g avoided (estimate).',
    source: 'user-logged',
  });
  await impacts.insert(user.id, {
    kind: 'energy',
    label: 'Switched two rooms to LED',
    occurredOn: isoDay(-7),
    co2eSavedGrams: 8520,
    confidence: 'medium',
    baseline: { kwh: 12, note: 'Estimated monthly saving for two rooms' },
    recommended: { kwhSaved: 12 },
    formula: '12 kWh × 0.71 kg CO₂e/kWh = 8.52 kg CO₂e avoided (grid-average estimate).',
    source: 'user-logged',
  });

  process.stdout.write(
    [
      '',
      'AEROLIFE AI demo seed complete.',
      `  Email:    ${DEMO_EMAIL}`,
      `  Password: ${DEMO_PASSWORD}`,
      '  Data:     demo account, saved locations, one community, two challenges, three impact entries.',
      '  Note:     impact entries are user-logged estimates; environmental readings are always fetched live (or labelled mock).',
      '',
    ].join('\n'),
  );

  await db.close();
}

main().catch((error) => {
  logger.error('seed.failed', {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  process.exit(1);
});
