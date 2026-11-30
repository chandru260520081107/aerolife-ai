import { Router } from 'express';
import { journeyLogSchema, parse, travelCompareSchema } from '../api/schemas.js';
import { currentUserId, requireAuth } from '../middleware/auth.js';
import { loadEmissionFactors } from '../services/travel.js';
import type { AppDependencies } from '../wiring.js';
import { loadProfile } from './shared.js';

export function createTravelRouter(deps: AppDependencies): Router {
  const router = Router();
  const { config, repos, services } = deps;

  router.use(requireAuth(repos.users));

  router.get('/factors', (_req, res) => {
    const factors = loadEmissionFactors(config.emissionFactorsJson);
    res.json({
      factors: Object.values(factors),
      methodology: {
        formula:
          'CO₂e (g) = distance (km) × factor (g CO₂e/km) ÷ occupancy for private vehicles.',
        notes: [
          'Factors are indicative lifecycle averages and can be overridden with EMISSION_FACTORS_JSON.',
          'Walking and cycling are zero direct-combustion at the tailpipe; manufacturing and food effects are excluded.',
          'Exposure is a screening estimate using ambient PM2.5, breathing rate and an assumed protection factor — not personal dosimetry.',
        ],
      },
    });
  });

  router.post('/compare', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(travelCompareSchema, req.body);
    const profile = await loadProfile(deps, userId);
    const comparison = await services.travel.compare(
      {
        origin: input.origin,
        destination: input.destination,
        departAt: input.departAt,
        occupancy: input.occupancy,
      },
      {
        modes: profile.transport.modes,
        carOccupancy: profile.transport.carOccupancy,
        hasVehicle: profile.transport.hasVehicle,
        licence: profile.transport.licence,
      },
    );
    res.json({ comparison });
  });

  router.post('/log', async (req, res) => {
    const userId = currentUserId(req);
    const input = parse(journeyLogSchema, req.body);
    const record = await services.impact.logJourney(userId, input);
    res.status(201).json({ record });
  });

  return router;
}
