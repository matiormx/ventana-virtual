/**
 * Dirección de arte por elevación solar. Los colores son sRGB y van directos a pantalla:
 * ningún valor llega al blanco puro, así la arena nunca se "quema".
 */
export const COLOR_NAMES = ['zenith', 'mid', 'horizon', 'sun', 'lightLit', 'lightShade', 'haze', 'cloudLit', 'cloudShade'] as const;
export type ColorName = (typeof COLOR_NAMES)[number];
export type Rgb = [number, number, number];
export type Palette = Record<ColorName, Rgb> & { contrast: number };

interface Key { e: number; contrast: number; c: string[] }

// lightLit / lightShade son la luz que recibe el terreno (multiplican el color de la vegetación).
//                zenith    mid       horizon   sun       lightLit  lightShade haze     cloudLit  cloudShade
const KEYS: Key[] = [
  { e: -16, contrast: 0.55, c: ['#050a1c', '#0b1533', '#1b2a52', '#c9d6ff', '#4a5a90', '#1c2850', '#1d2a50', '#28345a', '#0e1531'] },
  { e: -7, contrast: 0.6, c: ['#15204a', '#3b3a72', '#8a5f8e', '#ff9a86', '#7d6c9e', '#2f2f5c', '#66507f', '#8d628c', '#2c2a58'] },
  { e: -1, contrast: 0.9, c: ['#35508f', '#9a76a8', '#f6a084', '#ffb073', '#eb9c84', '#534270', '#c98a94', '#f6a58e', '#6c5482'] },
  { e: 5, contrast: 1.0, c: ['#4777b8', '#c3a0b8', '#ffd09a', '#ffd9a0', '#ffc78e', '#706080', '#e0b6ac', '#ffd3ac', '#94789a'] },
  { e: 16, contrast: 0.85, c: ['#3f7fc4', '#8fbbe0', '#ecdfca', '#fff0d0', '#ffe8c6', '#7c849c', '#c9ccd0', '#fbeee0', '#a9aec2'] },
  { e: 40, contrast: 0.7, c: ['#2a6fbe', '#72abdf', '#cfe4ee', '#fffaf0', '#fff3e0', '#8c9eb6', '#b4cee0', '#f7f8fa', '#b0c0d4'] },
];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const PARSED = KEYS.map((k) => ({ e: k.e, contrast: k.contrast, c: k.c.map(rgb) }));

export function createPalette(): Palette {
  const p = { contrast: 1 } as Palette;
  for (const n of COLOR_NAMES) p[n] = [0, 0, 0];
  return p;
}

export function samplePalette(elevation: number, out: Palette): void {
  let i = 0;
  while (i < PARSED.length - 2 && elevation > PARSED[i + 1].e) i++;
  const a = PARSED[i], b = PARSED[i + 1];
  let t = Math.min(1, Math.max(0, (elevation - a.e) / (b.e - a.e)));
  t = t * t * (3 - 2 * t) * 0.5 + t * 0.5; // transición continua y algo suavizada
  COLOR_NAMES.forEach((n, k) => {
    for (let j = 0; j < 3; j++) out[n][j] = a.c[k][j] + (b.c[k][j] - a.c[k][j]) * t;
  });
  out.contrast = a.contrast + (b.contrast - a.contrast) * t;
}
