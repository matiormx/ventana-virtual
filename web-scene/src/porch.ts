/**
 * Porche frente a la costa a partir de cinco fotografías con el mismo encuadre
 * (día despejado y nublado; noche con farol, despejada y nublada) y dos máscaras.
 * El shader las funde según la hora y el tiempo y añade el movimiento encima.
 * El contenido de cada imagen y canal se describe en assets/porch/README.md.
 */
import * as THREE from 'three';
import { screenVertex } from './shaders/land';

export const PORCH_FILES = ['day-clear.jpg', 'day-cloudy.jpg', 'night-lamp.jpg', 'night-clear.jpg', 'night-cloudy.jpg',
  'mask-a.png', 'mask-b.png'];

const fragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDayClear, uDayCloudy, uNightLamp, uNightClear, uNightCloudy, uMaskA, uMaskB;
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

float day, cloudy;
vec3 lampDelta(vec2 uv) { return max(texture2D(uNightLamp, uv).rgb - texture2D(uNightClear, uv).rgb, 0.0); }
vec3 photo(vec2 uv) {
  vec3 d = vec3(0.0), n = vec3(0.0);
  if (day > 0.001) d = mix(texture2D(uDayClear, uv).rgb, texture2D(uDayCloudy, uv).rgb, cloudy);
  if (day < 0.999) n = mix(texture2D(uNightClear, uv).rgb, texture2D(uNightCloudy, uv).rgb, cloudy);
  return mix(n, d, day);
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

void main() {
  // encaje tipo "cover" con un 1 % de margen
  vec2 uv = vUv - 0.5;
  float a = uAspect / (16.0 / 9.0);
  if (a > 1.0) uv.y /= a; else uv.x *= a;
  uv = uv * 0.99 + 0.5;
  vec2 p = vec2(uv.x * 16.0 / 9.0, uv.y);

  day = smoothstep(-7.0, 6.0, uElevation);
  cloudy = smoothstep(0.12, 0.75, uCover);
  vec3 m = texture2D(uMaskA, uv).rgb;
  float sky = m.r, sea = m.g, porch = m.b, outside = 1.0 - porch;
  vec2 mb = texture2D(uMaskB, uv).rg;

  // viento en hojas y hiedra
  vec2 wobble = vec2(sin(uTime * 1.7 + p.x * 41.0 + p.y * 23.0) + 0.5 * sin(uTime * 3.1 + p.y * 67.0),
                     0.5 * sin(uTime * 2.3 + p.x * 53.0));
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + p.x * 2.0);
  vec2 at = uv + wobble * mb.r * gust * (0.00055 + uWind * 0.0024);
  // oleaje
  at.y += sin(uv.y * 950.0 - uTime * 1.9 + noise(p * 40.0) * 6.0) * 0.0007 * sea;
  at.x += (noise(vec2(p.x * 30.0 + uTime * 0.25, uv.y * 260.0)) - 0.5) * 0.0022 * sea;
  vec3 col = photo(at);

  // nubes que avanzan: dos fases desfasadas para que no haya saltos
  if (sky > 0.01 && cloudy > 0.01) {
    vec3 moved = vec3(0.0);
    float total = 0.0;
    for (int k = 0; k < 2; k++) {
      float f = fract(uTime / 90.0 + float(k) * 0.5);
      vec2 s = at + vec2((f - 0.5) * (0.035 + uWind * 0.05), 0.0);
      // solo se desplaza si el origen también es cielo
      vec3 c = texture2D(uMaskA, s).r > 0.9 ? photo(s) : col;
      float w = 1.0 - abs(f - 0.5) * 2.0;
      moved += c * w;
      total += w;
    }
    col = mix(col, moved / max(total, 0.001), sky * cloudy);
  }
  if (sky > 0.01) {
    float wisps = smoothstep(0.52, 0.85, fbm(vec2(p.x * 1.7 - uTime * (0.006 + uWind * 0.02), p.y * 6.5)));
    vec3 tone = mix(vec3(0.13, 0.17, 0.27), mix(vec3(0.96), vec3(0.62, 0.66, 0.7), cloudy), day);
    col = mix(col, tone, wisps * sky * mix(0.3, 0.16, cloudy) * smoothstep(0.02, 0.2, uCloud + 0.08));
  }

  // farol: la luz es la diferencia entre la noche con farol y sin él
  if (uLamp > 0.001) {
    float flicker = 0.95 + 0.05 * noise(vec2(uTime * 6.0, 1.0)) + 0.02 * sin(uTime * 13.0);
    vec2 q = p - vec2(0.3075 * 16.0 / 9.0, 0.650);
    float area = max(porch, smoothstep(0.2, 0.02, length(q)));
    col += lampDelta(at) * area * uLamp * flicker * (1.0 - day * 0.85);
    col += vec3(1.0, 0.62, 0.25) * exp(-dot(q, q) * 420.0) * 0.12 * uLamp * flicker * (1.0 - day);
  }

  // hora dorada
  float golden = smoothstep(-5.0, 1.0, uElevation) * smoothstep(16.0, 4.0, uElevation) * (1.0 - cloudy);
  col *= mix(vec3(1.0), vec3(1.13, 0.96, 0.78), golden);
  col = mix(col, col * vec3(1.18, 0.82, 0.62) + vec3(0.1, 0.03, 0.0), golden * sky * smoothstep(0.82, 0.55, uv.y) * 0.8);

  // brillos del sol sobre el mar (y de la noche despejada)
  float spark = noise(vec2(p.x * 210.0, uv.y * 520.0 + uTime * 0.4)) * noise(vec2(p.x * 90.0 - uTime * 0.7, uv.y * 300.0));
  col += vec3(1.0, 0.93, 0.8) * smoothstep(0.52, 0.8, spark) * sea * (1.0 - cloudy) * mix(0.1, 0.45, day) * smoothstep(0.55, 0.95, uv.x);

  // bruma a la deriva entre las colinas y niebla
  float band = smoothstep(0.24, 0.34, uv.y) * smoothstep(0.53, 0.42, uv.y) * outside * (1.0 - sky);
  vec3 mist = mix(vec3(0.2, 0.25, 0.33), mix(vec3(0.82, 0.85, 0.87), vec3(0.68, 0.71, 0.74), cloudy), day);
  float drift = smoothstep(0.42, 0.8, fbm(vec2(p.x * 3.2 - uTime * 0.014, p.y * 9.0 + uTime * 0.004)));
  col = mix(col, mist, drift * band * (0.3 + uFog * 0.45));
  // la niebla se cierra con la distancia: el fondo se pierde y lo cercano se sigue viendo
  float depth = mix(0.22, 1.0, smoothstep(0.12, 0.47, uv.y)) * mix(1.0, 0.85, sky);
  // la hiedra cercana no se pierde en la niebla
  float near = smoothstep(0.55, 0.85, mb.r);
  col = mix(col, mist, uFog * outside * (1.0 - near) * depth * 0.74);

  // lluvia: cielo apagado, cortinas fuera, goteo del alero y tarima mojada
  if (uRain > 0.01 || uWet > 0.01) {
    float wet = max(uWet, min(1.0, uRain * 3.0));
    col *= 1.0 - 0.12 * uRain * outside;
    float deck = mb.g;
    float gloss = smoothstep(0.35, 0.75, fbm(vec2(p.x * 5.0, p.y * 22.0)));
    col *= 1.0 - 0.22 * wet * deck;
    col = mix(col, photo(vec2(uv.x, 0.62 + (0.2 - uv.y) * 0.9 + sin(uv.y * 300.0 + uTime * 3.0) * 0.002 * uRain)), gloss * deck * wet * 0.22);
    // salpicaduras
    vec2 g = vec2(p.x * 60.0, p.y * 130.0), i = floor(g);
    float t = fract(uTime * 1.6 + hash(i) * 7.0);
    float ring = smoothstep(0.09, 0.0, abs(length((fract(g) - 0.5) * vec2(1.0, 1.7)) - t * 0.5));
    col += vec3(0.5, 0.55, 0.62) * ring * (1.0 - t) * step(0.86, hash(i + 3.0)) * deck * uRain * (0.3 + 0.7 * day);
  }
  if (uRain > 0.01) {
    float slant = 0.08 + uWind * 0.3;
    float r = streaks(p, 90.0, 3.6, slant) * 0.55 + streaks(p + 3.7, 150.0, 3.0, slant) * 0.4 + streaks(p + 9.1, 260.0, 2.4, slant) * 0.25;
    col = mix(col, mix(vec3(0.42, 0.5, 0.65), vec3(0.93, 0.95, 0.98), day), r * outside * 0.55);
    // alero: sigue la viga principal
    float eave = uv.x < 0.333 ? mix(0.743, 0.800, (uv.x - 0.183) / 0.15) : mix(0.800, 0.927, (uv.x - 0.333) / 0.455);
    float col_ = floor(p.x * 34.0);
    float t = fract(uTime * (0.55 + hash(vec2(col_, 1.0)) * 0.5) + hash(vec2(col_, 2.0)));
    float dx = abs(fract(p.x * 34.0) - 0.5) / 34.0;
    float dy = uv.y - (eave - t * t * 0.75);
    float drop = smoothstep(0.0016, 0.0004, dx) * smoothstep(0.028, 0.0, dy) * step(0.0, dy) * step(uv.y, eave);
    col = mix(col, mix(vec3(0.55, 0.65, 0.8), vec3(0.95), day), drop * outside * step(0.18, uv.x) * step(uv.x, 0.8) * uRain);
  }

  // nieve
  if (uSnow > 0.01 || uSnowpack > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float settle = uSnowpack * outside * (1.0 - sky) * (1.0 - sea) * smoothstep(0.12, 0.55, lum + mb.r * 0.18);
    col = mix(col, vec3(0.86, 0.9, 0.96) * mix(0.34, 1.0, day), settle * 0.6);
    col = mix(col, vec3(dot(col, vec3(0.333))), uSnow * 0.25);
    float s = flakes(p, 14.0, 0.07) + flakes(p + 5.0, 26.0, 0.05) * 0.8 + flakes(p + 11.0, 46.0, 0.035) * 0.6;
    col = mix(col, vec3(0.95, 0.97, 1.0) * mix(0.55, 1.0, day), min(s, 1.0) * outside * 0.85);
  }

  col += uFlash * vec3(0.75, 0.8, 1.0) * (sky * 0.9 + outside * 0.3 + 0.06);
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface PorchState {
  aspect: number; time: number; elevation: number; cover: number; cloud: number; rain: number; snow: number;
  snowpack: number; fog: number; wind: number; wet: number; flash: number; lamp: number;
}

const UNIFORM_NAMES = ['uDayClear', 'uDayCloudy', 'uNightLamp', 'uNightClear', 'uNightCloudy', 'uMaskA', 'uMaskB'];

export function createPorch(): { mesh: THREE.Mesh; update(s: PorchState): void; dispose(): void } {
  const inline = (window as unknown as { VENTANA_IMAGES?: Record<string, string> }).VENTANA_IMAGES;
  const loader = new THREE.TextureLoader();
  let pending = PORCH_FILES.length;
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({ vertexShader: screenVertex, fragmentShader: fragment, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  // no se muestra hasta tener todas las imágenes
  mesh.visible = false;
  const textures = PORCH_FILES.map((file, i) => {
    const texture = loader.load(inline?.[file] ?? `/porch/${file}`, () => { if (!--pending) mesh.visible = true; });
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    material.uniforms[UNIFORM_NAMES[i]] = { value: texture };
    return texture;
  });
  const keys = ['aspect', 'time', 'elevation', 'cover', 'cloud', 'rain', 'snow', 'snowpack', 'fog', 'wind', 'wet', 'flash', 'lamp'] as const;
  const name = (k: string) => `u${k[0].toUpperCase()}${k.slice(1)}`;
  for (const k of keys) material.uniforms[name(k)] = { value: 0 };
  return {
    mesh,
    update(s) {
      for (const k of keys) material.uniforms[name(k)].value = s[k];
    },
    dispose() {
      textures.forEach((t) => t.dispose());
      material.dispose();
      geometry.dispose();
    },
  };
}
