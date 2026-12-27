import { commonGlsl } from './common';
import { skyGlsl } from './sky';
import { waterGlsl } from './water';

export const screenVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Pasada base: cielo, mar y laderas costeras. */
export const landShader = commonGlsl + skyGlsl + waterGlsl + /* glsl */ `
varying vec2 vUv;
uniform vec4 uSummitA[LAYERS * SUMMITS];
uniform vec4 uSummitB[LAYERS * SUMMITS];

vec3 ground(int layer, vec2 uv, float ridge) {
  float near = float(layer) / float(LAYERS - 1);
  float depth = max(ridge - uv.y, 0.0);
  float soft = SHADING > 0 ? 0.012 + depth * 0.2 : 0.006;
  float left = smoothstep(-0.35, 0.35, uSunSide);

  // modelado de las laderas a partir de cada cima
  float shade = 0.0, lit = 0.0;
  for (int i = 0; i < SUMMITS; i++) {
    vec4 a = uSummitA[layer * SUMMITS + i];
    vec4 b = uSummitB[layer * SUMMITS + i];
    if (b.y < 0.5) continue;
    float below = max(a.y - uv.y, 0.0);
    float spine = a.x + a.z * (below * 0.75 + below * below * 2.6) + sin(below * 15.0 + a.x * 23.0) * 0.016;
    float u = uv.x - spine;
    float start = smoothstep(-0.01, 0.045, a.y - uv.y);
    float fade = 1.0 - smoothstep(0.1, 0.34, below);
    float rightSide = smoothstep(-soft, soft, u) * (1.0 - smoothstep(a.w * 0.2, a.w * 1.2, u));
    float leftSide = smoothstep(-soft, soft, -u) * (1.0 - smoothstep(b.x * 0.2, b.x * 1.2, -u));
    shade = max(shade, mix(rightSide, leftSide, left) * start * fade);
    lit = max(lit, mix(leftSide, rightSide, left) * start * fade);
  }

  // mosaico de pradera, matorral y ocre; el grano crece al acercarse
  float scale = mix(3.4, 1.15, near);
  vec2 g = vec2(uv.x * uAspect * 0.55, uv.y * 1.7) * scale + float(layer) * vec2(0.37, 0.21);
  float n1 = noise(g);
  float n2 = noise(g * 2.7 + 0.43);
  float n3 = noise(g * vec2(7.0, 11.0) + 0.17);
  vec3 meadow = mix(vec3(0.53, 0.57, 0.30), vec3(0.67, 0.58, 0.32), uDry);
  vec3 scrub = mix(vec3(0.30, 0.42, 0.27), vec3(0.40, 0.42, 0.26), uDry);
  vec3 ochre = vec3(0.72, 0.57, 0.33);
  vec3 albedo = mix(meadow, scrub, smoothstep(0.45, 0.62, n1 + (n2 - 0.5) * 0.45));
  albedo = mix(albedo, ochre, smoothstep(0.56, 0.78, n2 + (uDry - 0.5) * 0.25) * 0.75);
  albedo *= 0.9 + n3 * 0.22;

  // roca donde la ladera cae en vertical (acantilados)
  if (layer < 3) {
    float slope = abs(ridgeAt(layer, uv.x + 0.004) - ridgeAt(layer, uv.x - 0.004)) / (0.008 * uAspect);
    float strata = noise(vec2(uv.x * 3.0, uv.y * 26.0));
    float rock = smoothstep(0.34, 0.62, slope) * (1.0 - smoothstep(0.025, 0.085, depth + (n2 - 0.5) * 0.03));
    albedo = mix(albedo, mix(vec3(0.52, 0.42, 0.36), vec3(0.74, 0.63, 0.5), strata), rock);
  }

  // arena solo en la playa: capas bajas que tocan el agua
  float beach = 0.0;
  if (layer == 2) {
    beach = (1.0 - smoothstep(0.008, 0.02, depth + (n3 - 0.5) * 0.012)) * (1.0 - smoothstep(0.225, 0.265, ridge));
  }
  if (uShore[layer < 2 ? layer : 0] > 0.0 && layer < 2) {
    beach = 1.0 - smoothstep(0.003, 0.008, uv.y - uShore[layer] + (n3 - 0.5) * 0.006);
  }
  albedo = mix(albedo, vec3(0.87, 0.76, 0.56), beach);
  albedo *= uTint;

  float contrast = uContrast * (1.0 - uCover * 0.75);
  float light = clamp(0.6 + lit * 0.4 * contrast - shade * 0.62 * contrast - smoothstep(0.02, 0.26, depth) * 0.2, 0.0, 1.0);
  vec3 col = albedo * mix(uLightShade, uLightLit, light) * 1.08;

  // cresta a contraluz
  float toSun = exp(-abs(uv.x - uSunPos.x) * 1.7);
  float low = 1.0 - smoothstep(0.04, 0.3, uSunPos.y - HORIZON);
  float rim = exp(-depth / (0.003 + uPixel)) * (0.08 + 0.4 * toSun * low);
  col = mix(col, mix(uLightLit, uSun, 0.6), rim * uSunUp * (1.0 - uCover));

#if SHADING > 1
  // textura de hierba peinada por el viento
  float blades = noise(vec2((uv.x + uv.y * 0.35) * uAspect * 26.0 + sin(uTime * 1.3 + uv.x * 40.0) * uWind * 0.05, uv.y * 7.0));
  col *= 1.0 + (blades - 0.5) * 0.3 * smoothstep(0.35, 1.0, near) * (1.0 - beach);
#endif

  // lluvia: oscuro, apagado y con brillos de agua
  col = wetten(col);
  float sheen = exp(-depth * 30.0) * 0.28;
  float puddle = smoothstep(0.66, 0.8, noise(vec2(uv.x * uAspect * 1.1, uv.y * 9.0) + float(layer) * 0.3));
  float sparkle = step(0.985, hash(floor(uv * vec2(uAspect, 1.0) * 240.0) + float(layer))) * (0.5 + 0.5 * sin(uTime * 3.0 + n3 * 60.0));
  vec3 skyLight = mix(uHorizon, uCloudLit, uCover);
  col = mix(col, skyLight, (sheen + puddle * 0.3 + beach * 0.25) * uWet * (0.4 + 0.6 * near));
  col += skyLight * sparkle * uWet * smoothstep(0.4, 1.0, near) * 0.35;

  // nieve espolvoreada: crestas y zonas expuestas, dejando asomar el terreno
  float patches = smoothstep(0.34, 0.68, n2 * 0.55 + n3 * 0.45);
  float cover = clamp(exp(-depth / 0.022) * 0.8 + patches * (0.55 - shade * 0.25) + lit * 0.12, 0.0, 0.86) * (1.0 - beach * 0.6);
  vec3 snowColor = mix(uLightShade, uLightLit, 0.35 + light * 0.65) * vec3(0.9, 0.93, 0.98);
  col = mix(col, snowColor, uSnowpack * cover);

  col = atmosphere(col, near, depth, uv);

#if SHADING > 1
  if (layer < LAYERS - 1) {
    float front = ridgeAt(layer + 1, uv.x);
    col *= 1.0 - exp(-max(uv.y - front, 0.0) / 0.016) * 0.1 * contrast * step(0.0, front - uShore[layer]);
  }
#endif
  return col;
}

vec3 landscape(vec2 uv) {
  vec3 col = vec3(0.0);
  float covered = 0.0;
  for (int i = LAYERS - 1; i >= 0; i--) {
    vec2 p = toLayer(uv, float(i) / float(LAYERS - 1));
    float ridge = ridgeAt(i, p.x);
    float a = layerAlpha(i, ridge, p);
    if (a <= 0.0) continue;
    col += (1.0 - covered) * a * ground(i, p, ridge);
    covered += (1.0 - covered) * a;
    if (covered > 0.995) return col / covered;
  }
  vec2 far = toLayer(uv, 0.0);
  vec3 back = far.y < uSeaLevel ? sea(far) : sky(far);
  back = mix(back, uHaze, uFog * (1.0 - smoothstep(HORIZON, HORIZON + 0.42, uv.y)) * 0.93);
  return mix(back, col / max(covered, 0.0001), covered);
}

vec3 drops(vec2 uv) {
  vec2 g = uv * vec2(uAspect, 1.0) * 13.0;
  g.y += uTime * 0.05 * hash(vec2(floor(g.x), 4.0));
  vec2 id = floor(g);
  if (hash(id) > uRain * 0.22) return vec3(0.0);
  vec2 d = fract(g) - 0.3 - vec2(hash(id + 8.0), hash(id + 9.0)) * 0.4;
  float radius = 0.07 + 0.08 * hash(id + 2.0);
  float mask = smoothstep(radius, radius * 0.6, length(d * vec2(1.0, 0.85)));
  return vec3(d / radius * mask, mask);
}

void main() {
  vec2 uv = vUv;
  // refracción leve en los bordes del cristal
  vec2 c = uv - 0.5;
  vec2 q = abs(c) * 2.0;
  uv -= c * pow(max(q.x, q.y), 14.0) * 0.016;

  vec3 drop = vec3(0.0);
#if GLASS == 1
  if (uRain > 0.02) {
    drop = drops(vUv);
    uv -= drop.xy * vec2(0.018 / uAspect, 0.018);
  }
#endif

  vec3 col = landscape(uv);
  col += drop.z * (0.035 + max(-drop.y, 0.0) * 0.09);
  col = vignette(col, vUv);
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
