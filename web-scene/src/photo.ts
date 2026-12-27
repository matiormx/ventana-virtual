/** Plano a pantalla completa que pinta una escena a base de fotografías. */
import * as THREE from 'three';
import { screenVertex } from './shaders/land';

export interface PhotoState {
  aspect: number; time: number; elevation: number; cover: number; cloud: number; rain: number; snow: number;
  snowpack: number; fog: number; wind: number; wet: number; flash: number; lamp: number;
}
export interface PhotoScene { mesh: THREE.Mesh; update(s: PhotoState): void; dispose(): void }

const KEYS = ['aspect', 'time', 'elevation', 'cover', 'cloud', 'rain', 'snow', 'snowpack', 'fog', 'wind', 'wet', 'flash', 'lamp'] as const;
const name = (k: string) => `u${k[0].toUpperCase()}${k.slice(1)}`;

/** Funciones de shader que comparten las escenas fotográficas. */
export const photoGlsl = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uAspect, uTime, uElevation, uCover, uCloud, uRain, uSnow, uSnowpack, uFog, uWind, uWet, uFlash, uLamp;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 19.1) * 0.15; }

/** Encaje 16:9 sin deformar, con un 1 % de margen. */
vec2 coverUv() {
  vec2 uv = vUv - 0.5;
  float a = uAspect / (16.0 / 9.0);
  if (a > 1.0) uv.y /= a; else uv.x *= a;
  return uv * 0.99 + 0.5;
}
/** Trazos de lluvia inclinados por el viento. */
float streaks(vec2 p, float scale, float speed, float slant) {
  p.x += p.y * slant;
  vec2 g = vec2(p.x * scale, p.y * scale * 0.11 + uTime * speed);
  g.y += hash(vec2(floor(g.x), 3.0)) * 17.0;
  vec2 i = floor(g), f = fract(g);
  float on = step(1.0 - 0.55 * uRain, hash(i));
  return on * smoothstep(0.09, 0.0, abs(f.x - 0.2 - 0.6 * hash(i + 4.0))) * smoothstep(0.0, 0.3, f.y) * smoothstep(1.0, 0.5, f.y);
}
float flakes(vec2 p, float scale, float speed) {
  p.x += sin(p.y * 7.0 + uTime * 0.6 + scale) * 0.012 + uTime * uWind * 0.02;
  p.y += uTime * speed;
  vec2 g = p * scale, i = floor(g), f = fract(g) - 0.5;
  vec2 o = vec2(hash(i), hash(i + 9.0)) * 0.6 - 0.3;
  return step(1.0 - 0.6 * uSnow, hash(i + 2.0)) * smoothstep(0.12, 0.02, length(f - o));
}
`;

/** `files` asocia cada uniforme de textura con su fichero dentro de `/folder/`. */
export function createPhoto(folder: string, files: Record<string, string>, fragment: string): PhotoScene {
  const inline = (window as unknown as { VENTANA_IMAGES?: Record<string, string> }).VENTANA_IMAGES;
  const loader = new THREE.TextureLoader();
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({ vertexShader: screenVertex, fragmentShader: fragment, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  // no se muestra hasta tener todas las imágenes
  mesh.visible = false;
  let pending = Object.keys(files).length;
  const textures = Object.entries(files).map(([uniform, file]) => {
    const path = `${folder}/${file}`;
    const texture = loader.load(inline?.[path] ?? `/${path}`, () => { if (!--pending) mesh.visible = true; });
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    material.uniforms[uniform] = { value: texture };
    return texture;
  });
  for (const k of KEYS) material.uniforms[name(k)] = { value: 0 };
  return {
    mesh,
    update(s) {
      for (const k of KEYS) material.uniforms[name(k)].value = s[k];
    },
    dispose() {
      textures.forEach((t) => t.dispose());
      material.dispose();
      geometry.dispose();
    },
  };
}
