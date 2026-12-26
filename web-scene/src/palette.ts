/**
 * Dirección de arte por elevación solar. Los colores son sRGB y van directos a pantalla:
 * ningún valor llega al blanco puro, así la arena nunca se "quema".
 */
export const COLOR_NAMES = ['zenith', 'mid', 'horizon', 'sun', 'sandLit', 'sandShade', 'haze', 'cloudLit', 'cloudShade'] as const;
export type ColorName = (typeof COLOR_NAMES)[number];
export type Rgb = [number, number, number];
export type Palette = Record<ColorName, Rgb> & { contrast: number };

interface Key { e: number; contrast: number; c: string[] }

//                zenith    mid       horizon   sun       sandLit   sandShade haze      cloudLit  cloudShade
const KEYS: Key[] = [
  { e: -16, contrast: 0.55, c: ['#050a1c', '#0b1533', '#1b2a52', '#c9d6ff', '#38446b', '#0d1330', '#1d2a50', '#28345a', '#0e1531'] },
  { e: -7, contrast: 0.6, c: ['#15204a', '#3b3a72', '#8a5f8e', '#ff9a86', '#6a5684', '#1f1c46', '#66507f', '#8d628c', '#2c2a58'] },
  { e: -1, contrast: 0.9, c: ['#35508f', '#9a76a8', '#f6a084', '#ffb073', '#e08a72', '#4a2f62', '#c98a94', '#f6a58e', '#6c5482'] },
  { e: 5, contrast: 1.0, c: ['#4777b8', '#c3a0b8', '#ffd09a', '#ffd9a0', '#f2ab6c', '#7a4566', '#e7b7a0', '#ffd3ac', '#94789a'] },
  { e: 16, contrast: 0.85, c: ['#3f7fc4', '#8fbbe0', '#ecdfca', '#fff0d0', '#ecbd85', '#9b6456', '#d9cfc4', '#fbeee0', '#a9aec2'] },
  { e: 40, contrast: 0.7, c: ['#2a6fbe', '#72abdf', '#cfe4ee', '#fffaf0', '#e9c592', '#a57258', '#c4d8e4', '#f7f8fa', '#b0c0d4'] },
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
