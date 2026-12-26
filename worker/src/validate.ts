import { WEATHER_TYPES, type WeatherType } from '../../shared/types';

export interface OverridePayload {
  weather?: WeatherType;
  hour?: number;
  sunElevation?: number;
  biomeId?: string;
  volume?: number;
}

export type OverrideRequest =
  | { mode: 'auto' }
  | { mode: 'manual'; payload: OverridePayload; ttlMinutes: number | null };

export interface ConfigPatch {
  name?: string; latitude?: number; longitude?: number; timezone?: string;
  bearing?: number; biomeId?: string; volume?: number; active?: boolean;
}

export class BadRequest extends Error {}

function obj(v: unknown): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new BadRequest('Se esperaba un objeto JSON');
  return v as Record<string, unknown>;
}

function num(v: unknown, name: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
    throw new BadRequest(`${name} debe ser un número entre ${min} y ${max}`);
  }
  return v;
}

function str(v: unknown, name: string): string {
  if (typeof v !== 'string' || v.length < 1 || v.length > 64) throw new BadRequest(`${name} no válido`);
  return v;
}

export function parseOverride(input: unknown): OverrideRequest {
  const o = obj(input);
  if (o.mode === 'auto') return { mode: 'auto' };
  if (o.mode !== 'manual') throw new BadRequest('mode debe ser "auto" o "manual"');
  const payload: OverridePayload = {};
  if (o.weather != null) {
    if (!WEATHER_TYPES.includes(o.weather as WeatherType)) throw new BadRequest('weather no válido');
    payload.weather = o.weather as WeatherType;
  }
  if (o.hour != null) payload.hour = num(o.hour, 'hour', 0, 23.999);
  if (o.sunElevation != null) payload.sunElevation = num(o.sunElevation, 'sunElevation', -90, 90);
  if (o.biomeId != null) payload.biomeId = str(o.biomeId, 'biomeId');
  if (o.volume != null) payload.volume = num(o.volume, 'volume', 0, 1);
  if (Object.keys(payload).length === 0) throw new BadRequest('El modo manual no fuerza ningún valor');
  const ttlMinutes = o.ttlMinutes == null ? null : num(o.ttlMinutes, 'ttlMinutes', 1, 10080);
  return { mode: 'manual', payload, ttlMinutes };
}

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function parseConfig(input: unknown): ConfigPatch {
  const o = obj(input);
  const p: ConfigPatch = {};
  if (o.name != null) p.name = str(o.name, 'name');
  if (o.latitude != null) p.latitude = num(o.latitude, 'latitude', -90, 90);
  if (o.longitude != null) p.longitude = num(o.longitude, 'longitude', -180, 180);
  if (o.timezone != null) {
    p.timezone = str(o.timezone, 'timezone');
    if (!isTimeZone(p.timezone)) throw new BadRequest('timezone no es una zona IANA válida');
  }
  if (o.bearing != null) p.bearing = num(o.bearing, 'bearing', 0, 360);
  if (o.biomeId != null) p.biomeId = str(o.biomeId, 'biomeId');
  if (o.volume != null) p.volume = num(o.volume, 'volume', 0, 1);
  if (o.active != null) {
    if (typeof o.active !== 'boolean') throw new BadRequest('active debe ser booleano');
    p.active = o.active;
  }
  if (Object.keys(p).length === 0) throw new BadRequest('No hay campos que cambiar');
  return p;
}

/** Instante (epoch ms) en que hoy son las `hour` en la zona `tz`. */
export function instantForLocalHour(hour: number, tz: string, now: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(now);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const localAsUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
  const offset = localAsUtc - Math.floor(now / 1000) * 1000;
  return Date.UTC(g('year'), g('month') - 1, g('day')) + Math.round(hour * 3600000) - offset;
}
