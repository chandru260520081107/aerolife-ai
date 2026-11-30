import type { DataSourceInfo, PollutantInput } from '@aerolife/shared';
import type { AirData, AirProvider, WeatherData, WeatherProvider } from './types.js';

/**
 * Deterministic synthetic provider for local development and automated tests.
 * Every payload is labelled mode: 'mock' and the UI shows a persistent banner.
 * It is never used when DATA_MODE=live.
 */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFor(latitude: number, longitude: number): number {
  return Math.floor((Math.abs(latitude) * 73856093) ^ (Math.abs(longitude) * 19349663));
}

function mockSource(fetchedAt: string): DataSourceInfo {
  return {
    provider: 'AEROLIFE synthetic generator',
    providerUrl: 'https://github.com/aerolife-ai',
    licence: 'Synthetic data — not a real measurement',
    model: 'modelled-estimate',
    fetchedAt,
    ageSeconds: 0,
    mode: 'mock',
    note: 'DEMONSTRATION DATA. Values are generated deterministically and must not be presented as live air quality.',
  };
}

function hourlyTimes(hoursBack: number, hoursForward: number): Date[] {
  const now = new Date();
  now.setUTCMinutes(0, 0, 0);
  const times: Date[] = [];
  for (let h = -hoursBack; h <= hoursForward; h += 1) {
    times.push(new Date(now.getTime() + h * 3_600_000));
  }
  return times;
}

export class MockAirProvider implements AirProvider {
  readonly id = 'mock';
  readonly label = 'Synthetic demonstration air quality';

  async fetch(latitude: number, longitude: number): Promise<AirData> {
    const random = mulberry32(seedFor(latitude, longitude));
    const base = 45 + random() * 190;
    const fetchedAt = new Date().toISOString();
    const times = hourlyTimes(48, 72);

    const hourly = times.map((time) => {
      const hour = time.getUTCHours();
      const diurnal = 1 + 0.32 * Math.cos(((hour - 4) / 24) * 2 * Math.PI);
      const noise = 0.85 + random() * 0.3;
      const pm25 = Math.max(5, Math.round(base * diurnal * noise * 10) / 10);
      return {
        time: time.toISOString(),
        pm2_5: pm25,
        pm10: Math.round(pm25 * (1.25 + random() * 0.4) * 10) / 10,
        boundaryLayerHeightM: Math.round(150 + random() * 900),
      };
    });

    const current = hourly.find((point) => new Date(point.time).getTime() >= Date.now() - 1_800_000);
    const pm25 = current?.pm2_5 ?? Math.round(base * 10) / 10;
    const pollutants: PollutantInput = {
      pm2_5: pm25,
      pm10: Math.round(pm25 * 1.4 * 10) / 10,
      nitrogen_dioxide: Math.round(pm25 * 0.55 * 10) / 10,
      sulphur_dioxide: Math.round(pm25 * 0.22 * 10) / 10,
      carbon_monoxide: Math.round(pm25 * 11 + 300),
      ozone: Math.round(20 + random() * 70),
    };

    return {
      pollutants,
      observedAt: current?.time ?? fetchedAt,
      timezone: 'UTC',
      boundaryLayerHeightM: current?.boundaryLayerHeightM ?? null,
      hourly,
      sources: [mockSource(fetchedAt)],
      unavailable: [],
    };
  }
}

export class MockWeatherProvider implements WeatherProvider {
  readonly id = 'mock';

  async fetch(latitude: number, longitude: number): Promise<WeatherData> {
    const random = mulberry32(seedFor(latitude, longitude) + 7);
    const fetchedAt = new Date().toISOString();
    const times = hourlyTimes(12, 72);
    const temperature = 16 + random() * 12;
    const hourly = times.map((time) => {
      const hour = time.getUTCHours();
      return {
        time: time.toISOString(),
        temperatureC: Math.round((temperature - 5 + 5 * Math.sin(((hour - 9) / 24) * 2 * Math.PI)) * 10) / 10,
        windSpeedKmh: Math.round((2 + random() * 12) * 10) / 10,
        precipitationMm: random() > 0.9 ? Math.round(random() * 20) / 10 : 0,
      };
    });
    const current = hourly.find((p) => new Date(p.time).getTime() >= Date.now() - 1_800_000) ?? hourly[0]!;
    return {
      current: {
        temperatureC: current.temperatureC,
        humidityPct: Math.round(45 + random() * 45),
        windSpeedKmh: current.windSpeedKmh,
        windDirectionDeg: Math.round(random() * 360),
        windDirectionLabel: null,
        weatherCode: 1,
        weatherLabel: 'Mainly clear',
        precipitationMm: current.precipitationMm,
        boundaryLayerHeightM: null,
        observedAt: current.time,
      },
      hourly,
      timezone: 'UTC',
      source: mockSource(fetchedAt),
      unavailable: [],
    };
  }
}
