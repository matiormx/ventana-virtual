import { normalize, type OpenMeteoCurrent } from '../../shared/weather';
import type { Weather } from '../../shared/types';

export interface Place { id: string; name: string; lat: number; lon: number; tz: string }

const p = (id: string, name: string, lat: number, lon: number, tz = 'Europe/Madrid'): Place => ({ id, name, lat, lon, tz });

export const PLACES: Place[] = [
  p('casabermeja', 'Casabermeja', 36.89, -4.43),
  p('malaga', 'Málaga', 36.72, -4.42),
  p('madrid', 'Madrid', 40.42, -3.70),
  p('barcelona', 'Barcelona', 41.39, 2.17),
  p('valencia', 'Valencia', 39.47, -0.38),
  p('sevilla', 'Sevilla', 37.39, -5.98),
  p('bilbao', 'Bilbao', 43.26, -2.93),
  p('coruna', 'A Coruña', 43.36, -8.41),
  p('palmas', 'Las Palmas', 28.12, -15.43, 'Atlantic/Canary'),
  p('londres', 'Londres', 51.51, -0.13, 'Europe/London'),
  p('reikiavik', 'Reikiavik', 64.15, -21.94, 'Atlantic/Reykjavik'),
  p('tromso', 'Tromsø', 69.65, 18.96, 'Europe/Oslo'),
  p('nuevayork', 'Nueva York', 40.71, -74.01, 'America/New_York'),
  p('tokio', 'Tokio', 35.68, 139.69, 'Asia/Tokyo'),
  p('sidney', 'Sídney', -33.87, 151.21, 'Australia/Sydney'),
];

interface GeoResult {
  name?: string; latitude?: number; longitude?: number; timezone?: string; admin1?: string; admin2?: string; country?: string;
}
export type Found = Place & { detail: string };

const here = (name: string, lat: number, lon: number, tz: string): Place =>
  ({ id: 'custom', name, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, tz });

/** Pueblos y ciudades que coinciden con el texto (geocodificador de Open-Meteo). */
export async function searchPlaces(query: string): Promise<Found[]> {
  const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=es&format=json'
    + `&name=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(`geocodificador ${res.status}`);
  const body = (await res.json()) as { results?: GeoResult[] };
  return (body.results ?? []).flatMap((r) => r.name && typeof r.latitude === 'number' && typeof r.longitude === 'number'
    ? [{ ...here(r.name, r.latitude, r.longitude, r.timezone ?? 'Europe/Madrid'),
      detail: [r.admin2, r.admin1, r.country].filter((x, i, all) => x && all.indexOf(x) === i).join(', ') }]
    : []);
}

/**
 * Ubicación de este aparato. Primero la del navegador (precisa en un móvil); si no la hay,
 * como suele pasar en una tele, la aproximada que deduce el servidor por la conexión.
 */
export async function locate(): Promise<Found | null> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const exact = await new Promise<GeolocationPosition | null>((done) => {
    // hay WebViews que no contestan nunca: se corta a los 8 s
    const timer = setTimeout(() => done(null), 8000);
    navigator.geolocation?.getCurrentPosition(
      (pos) => { clearTimeout(timer); done(pos); },
      () => { clearTimeout(timer); done(null); },
      { timeout: 7000, maximumAge: 3_600_000 },
    );
  });
  if (exact) return { ...here('Mi ubicación', exact.coords.latitude, exact.coords.longitude, tz), detail: 'GPS o wifi de este aparato' };
  try {
    const res = await fetch('/api/v1/here');
    if (!res.ok) return null;
    const r = (await res.json()) as { city?: string; lat?: number; lon?: number; tz?: string };
    if (typeof r.lat !== 'number' || typeof r.lon !== 'number') return null;
    return { ...here(r.city ?? 'Mi ubicación', r.lat, r.lon, r.tz ?? tz), detail: 'aproximada, según la conexión' };
  } catch {
    return null;
  }
}

/** Tiempo real de la ubicación elegida, cada 10 minutos. Devuelve cómo parar. */
export function watchWeather(place: Place, onWeather: (w: Weather) => void): () => void {
  let stopped = false;
  const load = async () => {
    try {
      const res = await fetch('https://api.open-meteo.com/v1/forecast'
        + `?latitude=${place.lat}&longitude=${place.lon}`
        + '&current=temperature_2m,precipitation,cloud_cover,wind_speed_10m,weather_code');
      if (!res.ok) return;
      const body = (await res.json()) as { current?: OpenMeteoCurrent };
      if (!stopped) onWeather(normalize(body.current ?? {}, Date.now()));
    } catch {
      // sin red: se mantiene lo último
    }
  };
  void load();
  const timer = setInterval(() => void load(), 10 * 60_000);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
