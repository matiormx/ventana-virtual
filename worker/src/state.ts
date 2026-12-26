import { sunAt } from '../../shared/solar';
import type { BiomeParams, Weather, WindowState } from '../../shared/types';
import { instantForLocalHour, type OverridePayload } from './validate';
import { presetWeather } from './weather';

export interface WindowConfig {
  id: string; name: string; latitude: number; longitude: number; timezone: string;
  bearing: number; biomeId: string; volume: number; active: boolean;
}

export interface ActiveOverride {
  payload: OverridePayload;
  expiresAt: number | null;
  createdAt: number;
}

export function buildState(
  cfg: WindowConfig,
  biomes: Record<string, BiomeParams>,
  weather: Weather,
  override: ActiveOverride | null,
  now: number,
): WindowState {
  const ov = override && (override.expiresAt === null || override.expiresAt > now) ? override : null;
  const p = ov?.payload ?? {};
  const fixedTime = p.hour !== undefined ? instantForLocalHour(p.hour, cfg.timezone, ov!.createdAt) : null;
  const sun = sunAt(fixedTime ?? now, cfg.latitude, cfg.longitude);
  if (p.sunElevation !== undefined) {
    sun.elevation = p.sunElevation;
    sun.phase = p.sunElevation < -6 ? 'NIGHT' : p.sunElevation > 8 ? 'DAY' : 'SUNSET';
  }
  const biomeId = p.biomeId && biomes[p.biomeId] ? p.biomeId : cfg.biomeId;
  // Solo se publica la posición con 1 decimal (~11 km): suficiente para el sol.
  const round = (v: number) => Math.round(v * 10) / 10;
  return {
    windowId: cfg.id,
    name: cfg.name,
    scene: { biomeId, params: biomes[biomeId] ?? null },
    location: { lat: round(cfg.latitude), lon: round(cfg.longitude), bearing: cfg.bearing },
    sun,
    weather: p.weather ? presetWeather(p.weather, 'manual', now) : weather,
    volume: p.volume ?? cfg.volume,
    override: {
      active: ov !== null,
      fixedTime,
      sunElevation: p.sunElevation ?? null,
      expiresAt: ov?.expiresAt ?? null,
    },
    timestamp: now,
  };
}
