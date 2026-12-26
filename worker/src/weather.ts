import type { Weather, WeatherType } from '../../shared/types';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const CACHE_MS = 10 * 60_000;
export const STALE_MS = 3 * 3600_000;

export function weatherTypeFromCode(code: number): WeatherType {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code === 2 || code === 3) return 'cloudy';
  return 'clear';
}

/** Valores visuales por defecto de cada tipo (fallback y modo manual). */
export function presetWeather(type: WeatherType, source: Weather['source'], now: number): Weather {
  const p: Record<WeatherType, [number, number, number, number]> = {
    // nubes, precipitación, viento, niebla
    clear: [0.1, 0, 0.15, 0],
    cloudy: [0.8, 0, 0.3, 0],
    fog: [0.6, 0, 0.05, 0.9],
    rain: [0.9, 0.6, 0.4, 0.2],
    snow: [0.85, 0.6, 0.2, 0.25],
    storm: [1, 1, 0.85, 0.2],
  };
  const [cloudCover, precipitation, windSpeed, fogDensity] = p[type];
  return { weatherType: type, cloudCover, precipitation, windSpeed, fogDensity, temperatureC: null, source, fetchedAt: now };
}

export interface OpenMeteoCurrent {
  temperature_2m?: number;
  precipitation?: number;
  cloud_cover?: number;
  wind_speed_10m?: number;
  weather_code?: number;
}

export function normalize(c: OpenMeteoCurrent, now: number): Weather {
  if (typeof c.weather_code !== 'number') throw new Error('Respuesta de Open-Meteo sin weather_code');
  const type = weatherTypeFromCode(c.weather_code);
  const base = presetWeather(type, 'open-meteo', now);
  const wet = type === 'rain' || type === 'snow' || type === 'storm';
  return {
    ...base,
    cloudCover: clamp((c.cloud_cover ?? base.cloudCover * 100) / 100),
    // "precipitation" son mm en el intervalo actual (15 min): ~2 mm ya es intensa.
    precipitation: wet ? clamp((c.precipitation ?? 0) / 2, 0.25, 1) : 0,
    windSpeed: clamp((c.wind_speed_10m ?? 10) / 60),
    temperatureC: c.temperature_2m ?? null,
  };
}

const inFlight = new Map<string, Promise<Weather>>();

export const coordKey = (lat: number, lon: number) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

/** Una sola petición simultánea por coordenada redondeada; el CDN cachea la respuesta 10 min. */
export function fetchWeather(lat: number, lon: number): Promise<Weather> {
  const key = coordKey(lat, lon);
  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const [la, lo] = key.split(',');
      const url = 'https://api.open-meteo.com/v1/forecast'
        + `?latitude=${la}&longitude=${lo}`
        + '&current=temperature_2m,precipitation,cloud_cover,wind_speed_10m,weather_code';
      const res = await fetch(url, {
        signal: AbortSignal.timeout(6000),
        cf: { cacheTtl: 600, cacheEverything: true },
      });
      if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
      const body = (await res.json()) as { current?: OpenMeteoCurrent };
      return normalize(body.current ?? {}, Date.now());
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}
