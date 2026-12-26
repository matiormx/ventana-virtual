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

interface Layer { base: number; summits: Summit[] }

export interface Composition {
  layers: Layer[];      // de la más lejana a la más cercana
  seaLevel: number;     // < 0 = sin mar
}

const s = (x: number, h: number, left: number, right: number, lean: number, sharp = 1.6): Summit =>
  ({ x, h, left, right, lean, sharp });

export const COMPOSITIONS: Record<'dunes' | 'coast', Composition> = {
  dunes: {
    seaLevel: -1,
    layers: [
      { base: 0.425, summits: [s(0.08, 0.075, 0.2, 0.16, 1), s(0.38, 0.045, 0.18, 0.2, -1), s(0.72, 0.09, 0.2, 0.17, 1), s(0.98, 0.06, 0.16, 0.2, -1)] },
      { base: 0.365, summits: [s(0.22, 0.095, 0.24, 0.17, 1), s(0.55, 0.04, 0.2, 0.22, -1), s(0.88, 0.105, 0.24, 0.2, -1)] },
      { base: 0.29, summits: [s(-0.02, 0.13, 0.2, 0.25, 1), s(0.43, 0.07, 0.24, 0.2, 1), s(0.69, 0.115, 0.2, 0.29, -1)] },
      { base: 0.21, summits: [s(0.17, 0.12, 0.3, 0.22, -1), s(0.57, 0.035, 0.24, 0.22, 1), s(0.96, 0.17, 0.3, 0.2, -1)] },
      { base: 0.11, summits: [s(0.02, 0.165, 0.24, 0.31, 1), s(0.66, 0.105, 0.34, 0.27, 1)] },
      { base: 0.0, summits: [s(0.33, 0.115, 0.36, 0.32, -1), s(1.04, 0.19, 0.38, 0.3, -1)] },
    ],
  },
  coast: {
    seaLevel: 0.43,
    layers: [
      { base: 0.34, summits: [s(0.04, 0.17, 0.3, 0.2, 1, 4.5), s(0.19, 0.13, 0.1, 0.12, 1, 4)] },
      { base: 0.29, summits: [s(0.03, 0.135, 0.24, 0.27, 1, 2.6)] },
      { base: 0.22, summits: [s(-0.02, 0.135, 0.2, 0.3, 1), s(0.34, 0.075, 0.24, 0.22, -1)] },
      { base: 0.14, summits: [s(0.14, 0.11, 0.3, 0.24, -1), s(0.9, 0.085, 0.3, 0.3, -1)] },
      { base: 0.06, summits: [s(0.0, 0.135, 0.24, 0.3, 1), s(0.6, 0.075, 0.34, 0.3, 1)] },
      { base: -0.05, summits: [s(0.34, 0.11, 0.36, 0.34, -1), s(1.04, 0.16, 0.36, 0.3, -1)] },
    ],
  },
};

function ridgeHeight(layer: Layer, x: number, index: number): number {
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

export interface DuneData {
  ridges: THREE.DataTexture;
  /** xy = posición de la cima, z = inclinación de la arista, w = alcance de la sombra */
  summitsA: THREE.Vector4[];
  /** x = alcance de la otra ladera */
  summitsB: THREE.Vector4[];
  seaLevel: number;
}

export function generateDunes(composition: Composition, samples: number): DuneData {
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
  return { ridges, summitsA, summitsB, seaLevel: composition.seaLevel };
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
