export type Quality = 'low' | 'medium' | 'high';
export type FrameStyle = 'wood' | 'metal' | 'none';

export interface QualityProfile {
  pixelRatio: number;
  fps: number;
  /** Muestras horizontales de cada cordón de dunas. */
  ridgeSamples: number;
  /** 0 = sombras directas, 1 = suaves, 2 = suaves + oclusión de contacto y textura de arena. */
  shading: 0 | 1 | 2;
  cloudOctaves: number;
  particleLayers: number;
  glassDrops: boolean;
  bloom: boolean;
  /** Número máximo de plantas instanciadas. */
  plants: number;
}

export const PROFILES: Record<Quality, QualityProfile> = {
  low: { pixelRatio: 1, fps: 30, ridgeSamples: 512, shading: 0, cloudOctaves: 2, particleLayers: 1, glassDrops: false, bloom: false, plants: 450 },
  medium: { pixelRatio: 1.25, fps: 60, ridgeSamples: 1024, shading: 1, cloudOctaves: 3, particleLayers: 2, glassDrops: true, bloom: true, plants: 1000 },
  high: { pixelRatio: 2, fps: 60, ridgeSamples: 2048, shading: 2, cloudOctaves: 4, particleLayers: 3, glassDrops: true, bloom: true, plants: 2000 },
};

const q = new URLSearchParams(location.search);
const quality = q.get('quality') as Quality;
const volume = Number(q.get('volume') ?? NaN);
const frame = q.get('frame');

export const config = {
  windowId: /^[a-z0-9][a-z0-9_-]{0,31}$/.test(q.get('window') ?? '') ? q.get('window')! : 'sotano',
  quality: quality in PROFILES ? quality : ('medium' as Quality),
  /** null = usar el volumen configurado en el servidor */
  volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : null,
  biome: q.get('biome'),
  frame: (frame === 'metal' ? 'metal' : frame === 'none' || frame === '0' ? 'none' : 'wood') as FrameStyle,
  /** Los datos de diagnóstico solo aparecen si se piden expresamente. */
  debug: q.get('debug') === '1',
};
