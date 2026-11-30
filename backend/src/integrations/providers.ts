import { config } from '../config.js';
import type { AirProvider, WeatherProvider } from './types.js';
import { OpenMeteoAirProvider, OpenMeteoWeatherProvider } from './openMeteo.js';
import { GoogleAirQualityProvider } from './googleAirQuality.js';
import { MockAirProvider, MockWeatherProvider } from './mock.js';
import { logger } from '../lib/logger.js';

export interface Providers {
  air: AirProvider;
  weather: WeatherProvider;
}

export function createProviders(cfg = config): Providers {
  if (cfg.dataMode === 'mock') {
    logger.warn('data.mock_mode_enabled', {
      note: 'Synthetic environmental data will be served and labelled as mock.',
    });
    return { air: new MockAirProvider(), weather: new MockWeatherProvider() };
  }

  const openMeteoAir = new OpenMeteoAirProvider(cfg.externalTimeoutMs);
  const weather = new OpenMeteoWeatherProvider(cfg.externalTimeoutMs);

  if (cfg.airQualityProvider === 'google') {
    if (!cfg.googleAirQualityApiKey) {
      logger.warn('data.google_provider_missing_key', {
        note: 'AIR_QUALITY_PROVIDER=google but no key configured; using Open-Meteo.',
      });
      return { air: openMeteoAir, weather };
    }
    return {
      air: new GoogleAirQualityProvider(
        cfg.googleAirQualityApiKey,
        cfg.externalTimeoutMs,
        openMeteoAir,
      ),
      weather,
    };
  }

  return { air: openMeteoAir, weather };
}
