import { normalize, type OpenMeteoCurrent } from '../../shared/weather';
import type { Weather } from '../../shared/types';

export { normalize, presetWeather, weatherTypeFromCode, type OpenMeteoCurrent } from '../../shared/weather';

export const CACHE_MS = 10 * 60_000;
export const STALE_MS = 3 * 3600_000;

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
