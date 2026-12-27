export type WeatherType = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
export type Phase = 'DAWN' | 'DAY' | 'SUNSET' | 'NIGHT';
export const WEATHER_TYPES: readonly WeatherType[] = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'];

export interface Weather {
  weatherType: WeatherType;
  cloudCover: number;     // 0..1
  precipitation: number;  // 0..1
  windSpeed: number;      // 0..1 (1 = 60 km/h o más)
  fogDensity: number;     // 0..1
  temperatureC: number | null;
  source: 'open-meteo' | 'stale' | 'fallback' | 'manual';
  fetchedAt: number;
}

export interface BiomeParams {
  composition: 'dunes' | 'coast' | 'porch';
  /** Tinte de la arena (multiplica la paleta horaria). */
  tint: string;
}

export interface WindowState {
  windowId: string;
  name: string;
  scene: { biomeId: string; params: BiomeParams | null };
  location: { lat: number; lon: number; bearing: number };
  sun: { elevation: number; azimuth: number; phase: Phase };
  weather: Weather;
  volume: number;
  override: { active: boolean; fixedTime: number | null; sunElevation: number | null; expiresAt: number | null };
  timestamp: number;
}
