import type { Phase } from './types';

const RAD = Math.PI / 180;

/** Posición solar (algoritmo NOAA simplificado, error < 0.5°). Azimut: 0 = norte, 90 = este. */
export function solarPosition(timeMs: number, lat: number, lon: number): { elevation: number; azimuth: number } {
  const d = timeMs / 86400000 - 10957.5; // días desde J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 3.6e-7 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = 18.697374558 + 24.06570982441908 * d;
  const ha = (((gmst % 24) * 15 + lon) * RAD) - ra;
  const phi = lat * RAD;
  const elevation = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const azimuth = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { elevation: elevation / RAD, azimuth: (azimuth / RAD + 360) % 360 };
}

export function solarPhase(elevation: number, rising: boolean): Phase {
  if (elevation < -6) return 'NIGHT';
  if (elevation > 8) return 'DAY';
  return rising ? 'DAWN' : 'SUNSET';
}

export function sunAt(timeMs: number, lat: number, lon: number): { elevation: number; azimuth: number; phase: Phase } {
  const now = solarPosition(timeMs, lat, lon);
  const later = solarPosition(timeMs + 600000, lat, lon);
  return { ...now, phase: solarPhase(now.elevation, later.elevation > now.elevation) };
}
