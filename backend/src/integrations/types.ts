import type { DataSourceInfo, PollutantInput, WeatherSnapshot } from '@aerolife/shared';

export interface HourlyAirPoint {
  time: string;
  pm2_5: number | null;
  pm10: number | null;
  boundaryLayerHeightM: number | null;
}

export interface AirData {
  pollutants: PollutantInput;
  observedAt: string | null;
  timezone: string;
  boundaryLayerHeightM: number | null;
  hourly: HourlyAirPoint[];
  sources: DataSourceInfo[];
  unavailable: string[];
}

export interface HourlyWeatherPoint {
  time: string;
  temperatureC: number | null;
  windSpeedKmh: number | null;
  precipitationMm: number | null;
}

export interface WeatherData {
  current: WeatherSnapshot;
  hourly: HourlyWeatherPoint[];
  timezone: string;
  source: DataSourceInfo;
  unavailable: string[];
}

export interface AirProvider {
  readonly id: string;
  readonly label: string;
  fetch(latitude: number, longitude: number): Promise<AirData>;
}

export interface WeatherProvider {
  readonly id: string;
  fetch(latitude: number, longitude: number): Promise<WeatherData>;
}

export interface RouteResult {
  profile: 'car' | 'bike' | 'foot';
  distanceKm: number;
  durationMinutes: number;
  /** [latitude, longitude] pairs */
  geometry: Array<[number, number]>;
  provider: string;
}
