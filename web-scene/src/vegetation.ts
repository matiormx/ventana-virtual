/** Vegetación costera: una sola llamada de dibujo instanciada sobre las laderas. */
import * as THREE from 'three';
import { cameraGlsl } from './shaders/camera';
import { commonGlsl } from './shaders/common';
import { type Composition, LAYERS, ridgeHeight } from './terrain';

const enum Kind { Shrub, Grass, Cypress, Pine }

interface Plant { x: number; y: number; w: number; h: number; layer: number; kind: Kind; seed: number }

/** Altura de un árbol adulto en cada capa (fracción de la pantalla). */
const TREE = [0.011, 0.017, 0.032, 0.046, 0.062, 0.085];

function place(composition: Composition, budget: number): Plant[] {
  let seed = 4129;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ridge = (i: number, x: number) => ridgeHeight(composition.layers[i], x, i);

  /** Visible: sobre el agua, fuera de la playa y no tapada por una capa delantera. */
  const visible = (i: number, x: number, y: number): boolean => {
    if (x < -0.01 || x > 1.01 || y < -0.01) return false;
    const shore = composition.layers[i].shore;
    if (shore !== undefined && y < shore + 0.005) return false;
    if (i === 2 && ridge(i, x) < 0.262 && ridge(i, x) - y < 0.03) return false;
    for (let j = i + 1; j < LAYERS; j++) if (ridge(j, x) > y + 0.004) return false;
    return true;
  };

  /** Grupo alrededor de un punto de la ladera. */
  const cluster = (out: Plant[], i: number, kind: Kind, count: number, spread: number, height: number, width: number) => {
    let cx = 0, cd = 0, found = false;
    for (let t = 0; t < 30 && !found; t++) {
      cx = r();
      // los árboles altos se agrupan en los laterales: el centro queda despejado
      if ((kind === Kind.Cypress || kind === Kind.Pine) && i > 1 && Math.abs(cx - 0.5) < 0.22) continue;
      cd = r() * (kind === Kind.Grass ? 0.09 : 0.055) + 0.004;
      found = visible(i, cx, ridge(i, cx) - cd);
    }
    if (!found) return;
    for (let n = 0; n < count; n++) {
      const x = cx + (r() - 0.5 + (r() - 0.5)) * spread;
      const y = ridge(i, x) - cd - (r() - 0.5) * height * 0.9;
      if (!visible(i, x, y) || y > ridge(i, x) + 0.001) continue;
      const scale = 0.55 + r() * 0.65;
      out.push({ x, y, w: height * scale * width, h: height * scale, layer: i, kind, seed: r() });
    }
  };

  const trees: Plant[] = [], shrubs: Plant[] = [], grass: Plant[] = [];
  for (let i = 0; i < LAYERS; i++) {
    const t = TREE[i];
    const groves = [3, 3, 3, 3, 2, 2][i];
    for (let g = 0; g < groves; g++) {
      const cypress = r() < 0.6;
      cluster(trees, i, cypress ? Kind.Cypress : Kind.Pine, 7 + Math.floor(r() * 9), t * (cypress ? 1.7 : 2.4), t * 1.15, cypress ? 0.4 : 1.0);
    }
    for (let g = 0; g < 16; g++) cluster(shrubs, i, Kind.Shrub, 6 + Math.floor(r() * 10), t * 3.2, t * 0.34, 1.7);
    if (i >= 3) for (let g = 0; g < 34; g++) cluster(grass, i, Kind.Grass, 10 + Math.floor(r() * 12), t * 1.8, t * 0.42, 0.9);
  }

  // Presupuesto por calidad: se conservan los árboles y se recorta lo menudo por igual.
  const room = Math.max(0, budget - trees.length);
  const small = [...shrubs, ...grass];
  const keep = Math.min(1, room / Math.max(1, small.length));
  const plants = [...trees, ...small.filter((_, n) => Math.floor((n + 1) * keep) > Math.floor(n * keep))];
  // De atrás hacia delante para mezclar bien las transparencias.
  return plants.sort((a, b) => a.layer - b.layer || b.y - a.y);
}

const vertex = cameraGlsl + /* glsl */ `
attribute vec4 aBase;   // x, y, ancho, alto
attribute vec3 aInfo;   // capa, tipo, semilla
uniform float uAspect;
varying vec2 vLocal, vScreen;
varying vec4 vInfo;     // capa, tipo, semilla, alto
void main() {
  vLocal = vec2(position.x, position.y);
  vScreen = aBase.xy + vec2(position.x * aBase.z / uAspect, position.y * aBase.w);
  vInfo = vec4(aInfo, aBase.w);
  gl_Position = vec4(toScreen(vScreen, aInfo.x / ${(LAYERS - 1).toFixed(1)}) * 2.0 - 1.0, 0.0, 1.0);
}
`;

const fragment = commonGlsl + /* glsl */ `
varying vec2 vLocal, vScreen;
varying vec4 vInfo;

float blob(vec2 p, vec2 centre, vec2 radius, float aa) {
  return 1.0 - smoothstep(1.0 - aa / radius.y, 1.0 + aa / radius.y, length((p - centre) / radius));
}

void main() {
  int layer = int(vInfo.x + 0.5);
  int kind = int(vInfo.y + 0.5);
  float s = vInfo.z;
  float aa = clamp(uPixel / vInfo.w, 0.01, 0.35);
  vec2 p = vLocal;
  float h = clamp(p.y, 0.0, 1.0);
  // balanceo: la copa se mueve, la base no
  p.x -= (sin(uTime * (1.1 + uWind * 2.0) + s * 40.0 + vScreen.x * 9.0) * 0.6 + 0.7) * uWind * 0.11 * h * h;
  float ragged = (noise(p * vec2(0.62, 0.55) + s * 7.0) - 0.5) + (noise(p * vec2(1.9, 1.7) + s * 3.0) - 0.5) * 0.45;

  float a = 0.0;
  vec3 albedo;
  if (kind == 0) {            // matorral
    vec2 q = p + vec2(ragged * 0.22, ragged * 0.3);
    a = blob(q, vec2(0.0, 0.34), vec2(0.34, 0.5), aa);
    a = max(a, blob(q, vec2(-0.22, 0.22), vec2(0.27, 0.34), aa));
    a = max(a, blob(q, vec2(0.23, 0.2), vec2(0.25, 0.31), aa));
    albedo = mix(vec3(0.29, 0.39, 0.23), vec3(0.52, 0.49, 0.28), s * (0.4 + uDry * 0.6));
  } else if (kind == 1) {     // mata de hierba alta
    for (int i = 0; i < 5; i++) {
      float f = float(i);
      float lean = (hash(vec2(s, f)) - 0.5) * 0.75;
      float tip = 0.55 + hash(vec2(f, s)) * 0.45;
      float t = clamp(p.y / tip, 0.0, 1.0);
      float x = (f - 2.0) * 0.09 + lean * t * t;
      float width = 0.04 * (1.0 - t) + 0.008;
      a = max(a, (1.0 - smoothstep(width - aa * 0.6, width + aa * 0.6, abs(p.x - x))) * step(0.0, p.y) * (1.0 - step(tip, p.y)));
    }
    albedo = mix(vec3(0.46, 0.54, 0.29), vec3(0.7, 0.62, 0.36), uDry * 0.65 + s * 0.3);
    a *= 0.82;
  } else if (kind == 2) {     // ciprés
    float t = clamp((p.y - 0.02) / 0.98, 0.0, 1.0);
    float width = 0.46 * pow(sin(3.14159 * clamp(t * 0.82 + 0.13, 0.0, 1.0)), 0.9) * (1.0 - t * 0.3) + ragged * 0.2;
    a = (1.0 - smoothstep(width - aa, width + aa, abs(p.x))) * step(0.02, p.y) * (1.0 - smoothstep(0.93, 1.0, p.y));
    albedo = mix(vec3(0.15, 0.27, 0.19), vec3(0.27, 0.36, 0.22), s);
  } else {                    // pino costero, copa en pisos inclinada por el viento
    vec2 q = p + vec2(ragged * 0.3, ragged * 0.24);
    float trunk = (1.0 - smoothstep(0.03 - aa * 0.5, 0.03 + aa * 0.5, abs(p.x - p.y * 0.14))) * step(0.0, p.y) * step(p.y, 0.66);
    a = blob(q, vec2(0.11, 0.84), vec2(0.27, 0.13), aa);
    a = max(a, blob(q, vec2(-0.08, 0.7), vec2(0.36, 0.13), aa));
    a = max(a, blob(q, vec2(0.22, 0.61), vec2(0.3, 0.11), aa));
    a = max(a, blob(q, vec2(-0.2, 0.49), vec2(0.24, 0.1), aa));
    a = max(a, blob(q, vec2(0.12, 0.42), vec2(0.21, 0.09), aa));
    a = max(a, trunk);
    albedo = mix(vec3(0.19, 0.31, 0.2), vec3(0.34, 0.4, 0.22), s);
  }

  // sombra de contacto bajo la planta, hacia el lado contrario al sol
  float ground = blob(vLocal, vec2(-uSunSide * 0.16, 0.01), vec2(0.46, 0.07), aa) * 0.3 * (1.0 - uCover * 0.7);

  // lo que queda por delante tapa la planta
  float hidden = 0.0;
  for (int j = 0; j < LAYERS; j++) {
    if (j <= layer) continue;
    vec2 q = toLayer(toScreen(vScreen, vInfo.x / float(LAYERS - 1)), float(j) / float(LAYERS - 1));
    hidden = max(hidden, layerAlpha(j, ridgeAt(j, q.x), q));
  }
  float total = max(a, ground) * (1.0 - hidden);
  if (total < 0.01) discard;

  float near = vInfo.x / float(LAYERS - 1);
  float contrast = 1.0 - uCover * 0.75;
  float side = clamp(0.46 + p.x * uSunSide * 1.5 * contrast + (h - 0.45) * 0.6 + ragged * 0.6, 0.0, 1.0);
  vec3 col = albedo * uTint * mix(uLightShade, uLightLit, side) * 1.08;
  float rim = smoothstep(0.1, 0.42, p.x * uSunSide) * h;
  col = mix(col, uSun * 0.85, rim * 0.18 * uSunUp * (1.0 - uCover));

  col = wetten(col);
  col += mix(uHorizon, uCloudLit, uCover) * step(0.93, hash(floor(vScreen * 500.0))) * uWet * 0.14 * h;
  float snow = smoothstep(0.42, 0.85, h + ragged * 1.3) * uSnowpack * 0.75;
  col = mix(col, mix(uLightShade, uLightLit, 0.8) * vec3(0.9, 0.93, 0.98), snow);
  if (ground > a) col = uLightShade * 0.18;

  col = atmosphere(col, near, 0.012, vScreen);
  col = vignette(col, vScreen);
  gl_FragColor = vec4(col, total);
}
`;

export function createVegetation(
  composition: Composition,
  uniforms: Record<string, THREE.IUniform>,
  defines: Record<string, number>,
  budget: number,
): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  const plants = place(composition, budget);
  const quad = new THREE.PlaneGeometry(1.2, 1.16).translate(0, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(plants.flatMap((p) => [p.x, p.y, p.w, p.h])), 4));
  geometry.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array(plants.flatMap((p) => [p.layer, p.kind, p.seed])), 3));
  geometry.instanceCount = plants.length;
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, defines, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthTest: false, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
