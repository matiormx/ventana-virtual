import { normalize, type OpenMeteoCurrent } from '../../shared/weather';
import type { Weather } from '../../shared/types';

export interface Place { id: string; name: string; lat: number; lon: number; tz: string }

const p = (id: string, name: string, lat: number, lon: number, tz = 'Europe/Madrid'): Place => ({ id, name, lat, lon, tz });

export const PLACES: Place[] = [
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
