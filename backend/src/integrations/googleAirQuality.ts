import type { DataSourceInfo, PollutantInput } from '@aerolife/shared';
import type { AirData, AirProvider } from './types.js';
import { fetchJson } from './http.js';
import { OpenMeteoAirProvider } from './openMeteo.js';

/**
 * Optional Google Air Quality API adapter.
 *
 * Requires GOOGLE_AIR_QUALITY_API_KEY and AIR_QUALITY_PROVIDER=google.
 * Google supplies current conditions; the hourly forecast/history series still
 * comes from Open-Meteo, and both sources are reported separately.
 *
 * https://developers.google.com/maps/documentation/air-quality
 */

interface GoogleAirResponse {
  dateTime?: string;
  regionCode?: string;
  pollutants?: Array<{
    code: string;
    concentration?: { value: number; units: string };
  }>;
}

const CODE_MAP: Record<string, keyof PollutantInput> = {
  pm25: 'pm2_5',
  pm10: 'pm10',
  no2: 'nitrogen_dioxide',
  so2: 'sulphur_dioxide',
  co: 'carbon_monoxide',
  o3: 'ozone',
};

// µg/m³ per ppb (or ppm for CO), used when Google returns mixing ratios.
const PPB_FACTOR: Partial<Record<keyof PollutantInput, number>> = {
  ozone: 2.0,
  nitrogen_dioxide: 1.88,
  sulphur_dioxide: 2.62,
  carbon_monoxide: 1145,
};

function toMicrograms(code: keyof PollutantInput, value: number, units: string): number {
  const normalised = units.toUpperCase();
  if (normalised.includes('PPB') || normalised.includes('PARTS_PER_BILLION')) {
    return value * (PPB_FACTOR[code] ?? 1);
  }
  if (normalised.includes('PPM') || normalised.includes('PARTS_PER_MILLION')) {
    return value * (PPB_FACTOR[code] ?? 1000) * 1000;
  }
  return value;
}

export class GoogleAirQualityProvider implements AirProvider {
  readonly id = 'google';
  readonly label = 'Google Air Quality API';

  constructor(
    private readonly apiKey: string,
    private readonly timeoutMs: number,
    private readonly forecastProvider: OpenMeteoAirProvider,
  ) {}

  async fetch(latitude: number, longitude: number): Promise<AirData> {
    const url = `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(this.apiKey)}`;
    const data = await fetchJson<GoogleAirResponse>(url, {
      provider: 'google-air-quality',
      timeoutMs: this.timeoutMs,
      method: 'POST',
      body: {
        location: { latitude, longitude },
        extraComputations: ['POLLUTANT_CONCENTRATION', 'LOCAL_AQI'],
        universalAqi: true,
      },
    });

    const pollutants: PollutantInput = {
      pm2_5: null,
      pm10: null,
      nitrogen_dioxide: null,
      sulphur_dioxide: null,
      carbon_monoxide: null,
      ozone: null,
    };
    for (const item of data.pollutants ?? []) {
      const key = CODE_MAP[item.code];
      const value = item.concentration?.value;
      if (key && typeof value === 'number' && Number.isFinite(value)) {
        pollutants[key] = toMicrograms(key, value, item.concentration?.units ?? 'MICROGRAMS_PER_CUBIC_METER');
      }
    }

    // Forecast/history series (Open-Meteo). A failure here must not discard the
    // valid Google current reading.
    let hourly: AirData['hourly'] = [];
    let timezone = 'UTC';
    let forecastUnavailable: string[] = [];
    let forecastSources: DataSourceInfo[] = [];
    try {
      const forecast = await this.forecastProvider.fetch(latitude, longitude);
      hourly = forecast.hourly;
      timezone = forecast.timezone;
      forecastUnavailable = forecast.unavailable;
      forecastSources = forecast.sources;
    } catch {
      forecastUnavailable = ['forecast'];
    }

    const fetchedAt = new Date().toISOString();
    return {
      pollutants,
      observedAt: data.dateTime ?? fetchedAt,
      timezone,
      boundaryLayerHeightM: null,
      hourly,
      sources: [
        {
          provider: 'Google Air Quality API',
          providerUrl: 'https://developers.google.com/maps/documentation/air-quality',
          licence: 'Google Maps Platform terms — requires a billed API key',
          model: 'mixed',
          fetchedAt,
          ageSeconds: 0,
          mode: 'live',
          note: 'Current conditions from Google; hourly series from Open-Meteo CAMS.',
        },
        ...forecastSources,
      ],
      unavailable: forecastUnavailable,
    };
  }
}
