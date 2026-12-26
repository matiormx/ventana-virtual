import * as THREE from 'three';

/**
 * Composición del paisaje. Coordenadas de pantalla: x en 0..1 (ancho), y en 0..1 (alto).
 * Cada capa es un cordón continuo formado por unas pocas cimas dibujadas a mano.
 */
export const LAYERS = 6;
export const SUMMITS = 4;

interface Summit {
  x: number;
  h: number;
  left: number;   // anchura de la ladera izquierda
  right: number;  // anchura de la ladera derecha
  lean: number;   // hacia dónde desciende la arista (-1 izquierda, 1 derecha)
  sharp?: number; // exponente del perfil: 1.5 duna, 5 meseta/acantilado
}

interface Layer { base: number; summits: Summit[]; shore?: number }

export interface Composition {
  layers: Layer[];      // de la más lejana a la más cercana
  seaLevel: number;     // horizonte del mar
}

const s = (x: number, h: number, left: number, right: number, lean: number, sharp = 1.6): Summit =>
  ({ x, h, left, right, lean, sharp });

/** `shore` = línea de flotación: los cabos lejanos terminan en el agua. */
export const COMPOSITIONS: Record<'dunes' | 'coast', Composition> = {
  // Composición por defecto: bahía abierta entre laderas suaves.
  dunes: {
    seaLevel: 0.445,
    layers: [
      { base: 0.41, shore: 0.437, summits: [s(0.79, 0.062, 0.12, 0.14, -1, 2), s(0.95, 0.088, 0.12, 0.2, -1, 2)] },
      { base: 0.37, shore: 0.402, summits: [s(0.01, 0.12, 0.14, 0.17, 1, 2), s(0.17, 0.077, 0.1, 0.11, 1, 2.4)] },
      { base: 0.2, summits: [s(-0.02, 0.21, 0.2, 0.24, 1), s(0.75, 0.04, 0.2, 0.2, -1), s(1.0, 0.18, 0.24, 0.2, -1)] },
      { base: 0.135, summits: [s(0.08, 0.165, 0.2, 0.25, 1), s(0.5, 0.02, 0.2, 0.22, 1), s(0.91, 0.19, 0.24, 0.26, -1)] },
      { base: 0.055, summits: [s(-0.01, 0.245, 0.2, 0.25, 1), s(0.66, 0.085, 0.28, 0.25, 1)] },
      { base: -0.045, summits: [s(0.3, 0.11, 0.34, 0.3, -1), s(1.04, 0.29, 0.26, 0.26, -1)] },
    ],
  },
  // Acantilados bajos a la izquierda y un islote.
  coast: {
    seaLevel: 0.44,
    layers: [
      { base: 0.405, shore: 0.427, summits: [s(0.66, 0.055, 0.045, 0.085, -1, 2.6)] },
      { base: 0.35, shore: 0.385, summits: [s(0.02, 0.18, 0.2, 0.18, 1, 4.5), s(0.21, 0.13, 0.08, 0.075, 1, 4)] },
      { base: 0.19, summits: [s(-0.02, 0.165, 0.2, 0.22, 1, 2.4), s(0.16, 0.105, 0.1, 0.14, 1, 3)] },
      { base: 0.12, summits: [s(0.07, 0.17, 0.22, 0.24, -1), s(0.98, 0.15, 0.2, 0.22, -1)] },
      { base: 0.05, summits: [s(0.0, 0.14, 0.24, 0.3, 1), s(0.68, 0.075, 0.3, 0.28, 1)] },
      { base: -0.045, summits: [s(0.34, 0.11, 0.36, 0.34, -1), s(1.04, 0.27, 0.28, 0.28, -1)] },
    ],
  },
};

export function ridgeHeight(layer: Layer, x: number, index: number): number {
  // Máximo suave entre cimas: valles redondeados, sin esquinas.
  const k = 70;
  let sum = 1;
  for (const m of layer.summits) {
    const dx = x - m.x;
    const w = dx < 0 ? m.left : m.right;
    const bump = m.h * Math.exp(-Math.pow(Math.abs(dx) / w, m.sharp ?? 1.6));
    sum += Math.exp(k * bump) - 1;
  }
  const swell = Math.sin(x * 7.3 + index * 2.1) * 0.004 + Math.sin(x * 15.1 + index * 5.3) * 0.0015;
  return layer.base + Math.log(sum) / k + swell;
}

export interface TerrainData {
  ridges: THREE.DataTexture;
  /** xy = posición de la cima, z = inclinación de la arista, w = alcance de la sombra */
  summitsA: THREE.Vector4[];
  /** x = alcance de la otra ladera */
  summitsB: THREE.Vector4[];
  seaLevel: number;
  shore: number[];
}

export function generateTerrain(composition: Composition, samples: number): TerrainData {
  const data = new Uint16Array(samples * LAYERS);
  const summitsA: THREE.Vector4[] = [], summitsB: THREE.Vector4[] = [];
  composition.layers.forEach((layer, i) => {
    for (let px = 0; px < samples; px++) {
      data[i * samples + px] = THREE.DataUtils.toHalfFloat(ridgeHeight(layer, px / (samples - 1), i));
    }
    for (let k = 0; k < SUMMITS; k++) {
      const m = layer.summits[k];
      summitsA.push(m ? new THREE.Vector4(m.x, ridgeHeight(layer, m.x, i), m.lean, m.right) : new THREE.Vector4());
      summitsB.push(m ? new THREE.Vector4(m.left, 1, 0, 0) : new THREE.Vector4());
    }
  });
  const ridges = new THREE.DataTexture(data, samples, LAYERS, THREE.RedFormat, THREE.HalfFloatType);
  ridges.minFilter = ridges.magFilter = THREE.LinearFilter;
  ridges.needsUpdate = true;
  return { ridges, summitsA, summitsB, seaLevel: composition.seaLevel, shore: composition.layers.map((l) => l.shore ?? -1) };
}

/** Ruido fractal periódico para nubes, niebla y arena (se genera una vez). */
export function noiseTexture(size = 256): THREE.DataTexture {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(size * size);
  let amp = 0.5;
  for (let cells = 4; cells <= 64; cells *= 2, amp *= 0.55) {
    const grid = Array.from({ length: cells * cells }, rnd);
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, fy = (y / size) * cells;
        const ix = Math.floor(fx), iy = Math.floor(fy);
        const tx = fx - ix, ty = fy - iy;
        const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
        const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * ux;
        const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * ux;
        out[y * size + x] += (a + (b - a) * uy) * amp;
      }
    }
  }
  let min = 1e9, max = -1e9;
  for (const v of out) { min = Math.min(min, v); max = Math.max(max, v); }
  const bytes = new Uint8Array(out.length);
  out.forEach((v, i) => (bytes[i] = Math.round(((v - min) / (max - min)) * 255)));
  const tex = new THREE.DataTexture(bytes, size, size, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
