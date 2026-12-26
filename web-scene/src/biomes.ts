import type { BiomeParams } from '../../shared/types';

// Copia local de la tabla D1 "biomes": permite pintar sin red y elegir bioma desde la TV.
export const BIOMES: Record<string, BiomeParams> = {
  dunes: { composition: 'dunes', tint: '#ffffff' },
  coast: { composition: 'coast', tint: '#eef0ea' },
};
