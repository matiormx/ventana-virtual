export const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const fragmentShader = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D uRidges, uNoise;
uniform vec4 uSummitA[LAYERS * SUMMITS];
uniform vec4 uSummitB[LAYERS * SUMMITS];
uniform float uSeaLevel, uAspect, uPixel, uTime, uDrift;
uniform vec2 uSunPos, uMoonPos;
uniform float uSunSide, uSunUp, uNight, uContrast;
uniform float uCloud, uRain, uSnow, uSnowpack, uFog, uStorm, uWind, uWet, uCover, uFlash, uFlashX;
uniform vec3 uZenith, uMid, uHorizon, uSun, uSandLit, uSandShade, uHaze, uCloudLit, uCloudShade, uTint;

const float HORIZON = 0.46;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) { return texture2D(uNoise, p).r; }

// ---------------------------------------------------------------- cielo
vec3 skyGradient(vec2 uv) {
  float h = clamp((uv.y - HORIZON + 0.08) / 0.62, 0.0, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.45, h));
  col = mix(col, uZenith, smoothstep(0.32, 1.0, h));
  vec2 d = (uv - uSunPos) * vec2(uAspect, 1.0);
  float r = length(d);
  // dispersión: halo ancho y achatado sobre el horizonte
  float mie = exp(-length(d * vec2(0.55, 1.5)) * 3.2);
  col = mix(col, uSun, mie * 0.55 * uSunUp * (1.0 - uCover * 0.85));
  // banda violácea en el lado opuesto al sol al amanecer y atardecer
  float low = uSunUp * (1.0 - smoothstep(0.05, 0.22, uSunPos.y - HORIZON));
  float away = clamp(0.5 - (uv.x - 0.5) * uSunSide * 1.6, 0.0, 1.0);
  float band = exp(-pow((uv.y - HORIZON - 0.13) / 0.09, 2.0));
  col = mix(col, vec3(0.53, 0.43, 0.67), band * away * low * 0.4 * (1.0 - uCover));
  return col;
}

vec3 sky(vec2 uv) {
  vec3 col = skyGradient(uv);
  float clearSky = 1.0 - uCover;

  if (uNight > 0.01) {
    vec2 g = uv * vec2(uAspect, 1.0) * 68.0;
    vec2 id = floor(g);
    float h = hash(id);
    vec2 offset = vec2(hash(id + 7.0), hash(id + 13.0)) * 0.6 + 0.2;
    float star = step(0.93, h) * smoothstep(uPixel * 130.0, 0.0, length(fract(g) - offset));
    float twinkle = 0.8 + 0.2 * sin(uTime * (0.6 + h) + h * 80.0);
    col += star * twinkle * (h - 0.93) * 11.0 * uNight * clearSky * smoothstep(HORIZON, HORIZON + 0.2, uv.y);

    vec2 m = (uv - uMoonPos) * vec2(uAspect, 1.0);
    float disc = smoothstep(0.026 + uPixel, 0.026 - uPixel, length(m));
    float bite = smoothstep(0.025 + uPixel, 0.025 - uPixel, length(m - vec2(0.012, 0.007)));
    col = mix(col, vec3(0.91, 0.93, 0.98), disc * (1.0 - bite * 0.93) * uNight * clearSky);
    col += vec3(0.25, 0.32, 0.52) * exp(-length(m) * 9.0) * 0.45 * uNight * clearSky;
  }

  float r = length((uv - uSunPos) * vec2(uAspect, 1.0));
  float sunDisc = smoothstep(0.031 + uPixel * 1.5, 0.031 - uPixel * 1.5, r);
  vec3 discColor = mix(uSun, vec3(0.99, 0.98, 0.94), 0.45);
  col = mix(col, discColor, sunDisc * uSunUp * (1.0 - uCover * 0.97));
  col += uSun * exp(-r * 17.0) * 0.22 * uSunUp * clearSky;

  // nubes: estratos alargados de borde difuso
  vec2 c = vec2(uv.x * uAspect * 0.19 + uDrift, uv.y * 0.95);
  c.x += (noise(c * 1.7 + 0.31) - 0.5) * 0.12;
  float n = 0.0, total = 0.0, amp = 0.6;
  for (int i = 0; i < CLOUD_OCTAVES; i++) {
    float f = 1.0 + float(i) * 1.15;
    n += noise(c * f + vec2(float(i) * 0.37 + uDrift * float(i) * 0.3, float(i) * 0.61)) * amp;
    total += amp;
    amp *= 0.55;
  }
  n /= total;
  float edge = mix(0.72, 0.24, uCloud);
  float density = smoothstep(edge - 0.05, edge + 0.22, n) * smoothstep(HORIZON - 0.02, HORIZON + 0.14, uv.y);
  float below = noise((c + vec2(0.0, -0.045)) * 1.0);
  float light = clamp((below - noise(c)) * 2.2 + 0.55, 0.0, 1.0);
  vec3 cloudColor = mix(uCloudShade, uCloudLit, light);
  col = mix(col, cloudColor, density * (0.55 + 0.4 * uCloud));
  // cielo cubierto: velo continuo, nunca bloques
  vec3 veil = mix(uCloudShade, uCloudLit, 0.25 + 0.5 * n) * (1.0 - uStorm * 0.45);
  col = mix(col, veil, uCover * (0.82 - 0.35 * density * (1.0 - uStorm)));
  col += vec3(0.42, 0.46, 0.62) * uFlash * exp(-abs(uv.x - uFlashX) * 3.0) * (0.35 + n);
  return col;
}

// ---------------------------------------------------------------- mar
vec3 sea(vec2 uv) {
  float depth = clamp((uSeaLevel - uv.y) / uSeaLevel, 0.0, 1.0);
  vec3 reflected = skyGradient(vec2(uv.x, uSeaLevel + (uSeaLevel - uv.y) * 0.6 + 0.04));
  vec3 deep = mix(uSandShade * 0.35, uZenith * 0.7, 0.75);
  vec3 col = mix(reflected * 0.88, deep, smoothstep(0.0, 0.55, depth));
  col = mix(col, uCloudShade, uCover * 0.45);
  float persp = 1.0 / (depth + 0.06);
  float waves = noise(vec2(uv.x * uAspect * persp * 0.12 + uTime * 0.008, persp * 0.55 - uTime * 0.025));
  col += (waves - 0.5) * 0.09 * (0.4 + uWind);
  float glitter = exp(-pow((uv.x - uSunPos.x) * uAspect / (0.035 + depth * 0.32), 2.0));
  col = mix(col, uSun, glitter * smoothstep(0.52, 0.78, waves) * uSunUp * (1.0 - uCover) * 0.75);
  return mix(col, uHaze, exp(-depth * 14.0) * 0.6);
}

// ---------------------------------------------------------------- dunas
vec3 sand(int layer, vec2 uv, float ridge) {
  float near = float(layer) / float(LAYERS - 1);
  float depth = max(ridge - uv.y, 0.0);
  float soft = SHADING > 0 ? 0.003 + depth * 0.11 : uPixel * 1.5;
  float left = smoothstep(-0.35, 0.35, uSunSide); // 1 = sol a la derecha, sombra a la izquierda

  float shade = 0.0, lit = 0.0;
  for (int i = 0; i < SUMMITS; i++) {
    vec4 a = uSummitA[layer * SUMMITS + i];
    vec4 b = uSummitB[layer * SUMMITS + i];
    if (b.y < 0.5) continue;
    float below = max(a.y - uv.y, 0.0);
    // arista en "S" que desciende desde la cima
    float spine = a.x + a.z * (below * 0.75 + below * below * 2.6) + sin(below * 15.0 + a.x * 23.0) * 0.012 * smoothstep(0.0, 0.1, below);
    float u = uv.x - spine;
    // con signo: nada de cortes horizontales por encima de la cima
    float start = smoothstep(-0.006, 0.026, a.y - uv.y);
    float fade = 1.0 - smoothstep(0.1, 0.34, below);
    float rightSide = smoothstep(-soft, soft, u) * (1.0 - smoothstep(a.w * 0.25, a.w * 1.15, u));
    float leftSide = smoothstep(-soft, soft, -u) * (1.0 - smoothstep(b.x * 0.25, b.x * 1.15, -u));
    shade = max(shade, mix(rightSide, leftSide, left) * start * fade);
    lit = max(lit, mix(leftSide, rightSide, left) * start * fade);
  }

  float contrast = uContrast * (1.0 - uCover * 0.75);
  vec3 base = mix(uSandShade, uSandLit, 0.66);
  vec3 col = mix(base, uSandLit, clamp(lit * contrast + (1.0 - near) * 0.1, 0.0, 1.0));
  col = mix(col, uSandShade, shade * contrast);
  // la base de cada ladera recoge menos luz
  col = mix(col, uSandShade, smoothstep(0.015, 0.3, depth) * 0.38);

  // luz rasante sobre la cresta
  float toSun = exp(-abs(uv.x - uSunPos.x) * 1.7);
  float low = 1.0 - smoothstep(0.04, 0.3, uSunPos.y - HORIZON);
  float rim = exp(-depth / (0.0022 + uPixel)) * (0.18 + 0.55 * toSun * low);
  col = mix(col, mix(uSandLit, uSun, 0.6), rim * uSunUp * (1.0 - uCover));

#if SHADING > 1
  float persp = 0.6 + near;
  float warp = noise(vec2(uv.x * 0.9, uv.y * 1.6) + float(layer) * 0.17);
  float ripple = sin((depth * 190.0 + uv.x * 26.0 + warp * 22.0) / persp);
  col += ripple * 0.009 * smoothstep(0.55, 1.0, near) * smoothstep(0.01, 0.07, depth) * contrast;
  col += (noise(uv * vec2(uAspect, 1.0) * 3.1) - 0.5) * 0.022 * near;
#endif

  col *= uTint;
  // lluvia: arena más oscura y saturada con brillo que refleja el cielo
  col = mix(col, col * col * 0.55 + col * 0.28, uWet);
  float sheen = exp(-depth * 26.0) * 0.5 + smoothstep(0.55, 0.85, noise(vec2(uv.x * 0.8, uv.y * 7.0))) * 0.22;
  col = mix(col, mix(uHorizon, uCloudLit, uCover), sheen * uWet * (0.35 + 0.35 * near));
  // nieve que cuaja en las crestas y caras altas
  vec3 snowColor = mix(uSandShade, vec3(0.9, 0.93, 0.98), 0.45 + 0.55 * (1.0 - shade) * (0.3 + 0.7 * uSunUp));
  col = mix(col, snowColor, uSnowpack * (0.9 - smoothstep(0.02, 0.22, depth) * 0.3));

  // perspectiva aérea (distancia) y bruma en los valles (altura)
  float far = 1.0 - near;
  col = mix(col, uHaze, pow(far, 1.35) * 0.72);
  float valley = smoothstep(0.015, 0.15, depth) * far;
  col = mix(col, uHaze, valley * 0.42);

#if SHADING > 1
  // oclusión de contacto: la cresta de delante oscurece levemente la capa de detrás
  if (layer < LAYERS - 1) {
    float front = texture2D(uRidges, vec2(uv.x, (float(layer) + 1.5) / float(LAYERS))).r;
    col *= 1.0 - exp(-max(uv.y - front, 0.0) / 0.018) * 0.07 * contrast;
  }
#endif

  // niebla densa en capas móviles
  float banks = noise(vec2(uv.x * 0.55 + uTime * 0.004 * (1.0 + near), uv.y * 2.3 + float(layer) * 0.23));
  float fogAmount = uFog * clamp(far * 0.95 + smoothstep(0.0, 0.14, depth) * 0.45 + (banks - 0.5) * 0.7, 0.0, 0.97);
  col = mix(col, uHaze, fogAmount);

  col *= 1.0 - uStorm * 0.3;
  return col + vec3(0.2, 0.22, 0.32) * uFlash * (0.3 + 0.7 * far);
}

vec3 landscape(vec2 uv) {
  vec3 col = vec3(0.0);
  float covered = 0.0;
  for (int i = LAYERS - 1; i >= 0; i--) {
    float ridge = texture2D(uRidges, vec2(uv.x, (float(i) + 0.5) / float(LAYERS))).r;
    float a = smoothstep(-uPixel, uPixel, ridge - uv.y);
    if (a <= 0.0) continue;
    col += (1.0 - covered) * a * sand(i, uv, ridge);
    covered += (1.0 - covered) * a;
    if (covered > 0.995) return col / covered;
  }
  vec3 back;
  if (uSeaLevel > 0.0 && uv.y < uSeaLevel) back = sea(uv);
  else back = sky(uv);
  // la niebla también funde el horizonte
  back = mix(back, uHaze, uFog * (1.0 - smoothstep(HORIZON, HORIZON + 0.42, uv.y)) * 0.93);
  return mix(back, col / max(covered, 0.0001), covered);
}

// ---------------------------------------------------------------- precipitación
float rainLayer(vec2 uv, float scale, float speed) {
  vec2 p = uv * vec2(uAspect, 1.0);
  p.x += p.y * (0.06 + uWind * 0.22);
  p *= vec2(scale, scale * 0.09);
  p.y += uTime * speed;
  float column = floor(p.x);
  p.y += hash(vec2(column, scale)) * 7.0;
  vec2 id = vec2(column, floor(p.y));
  float h = hash(id);
  float x = fract(p.x) - (0.15 + 0.7 * hash(id + 3.0));
  float y = fract(p.y);
  float line = smoothstep(0.07, 0.0, abs(x));
  return line * smoothstep(0.0, 0.5, y) * smoothstep(1.0, 0.75, y) * step(1.0 - uRain * 0.75, h);
}

float snowLayer(vec2 uv, float scale, float speed, float amount) {
  vec2 p = uv * vec2(uAspect, 1.0) * scale;
  p.y += uTime * speed;
  p.x -= uTime * uWind * speed * 1.4 + sin(p.y * 0.7 + uTime * 0.6) * 0.3;
  vec2 id = floor(p);
  vec2 centre = vec2(hash(id + 1.0), hash(id + 2.0)) * 0.6 + 0.2;
  float radius = 0.05 + 0.06 * hash(id + 5.0);
  return smoothstep(radius, radius * 0.2, length(fract(p) - centre)) * step(1.0 - amount * 0.7, hash(id));
}

// ---------------------------------------------------------------- cristal
vec3 drops(vec2 uv) {
  vec2 g = uv * vec2(uAspect, 1.0) * 13.0;
  g.y += uTime * 0.05 * hash(vec2(floor(g.x), 4.0));
  vec2 id = floor(g);
  if (hash(id) > uRain * 0.22) return vec3(0.0);
  vec2 d = fract(g) - 0.3 - vec2(hash(id + 8.0), hash(id + 9.0)) * 0.4;
  float radius = 0.07 + 0.08 * hash(id + 2.0);
  float len = length(d * vec2(1.0, 0.85));
  float mask = smoothstep(radius, radius * 0.6, len);
  return vec3(d / radius * mask, mask);
}

void main() {
  vec2 uv = vUv;
  // refracción leve en los bordes del cristal
  vec2 c = uv - 0.5;
  vec2 q = abs(c) * 2.0;
  float border = pow(max(q.x, q.y), 14.0);
  uv -= c * border * 0.016;

  vec3 drop = vec3(0.0);
#if GLASS == 1
  if (uRain > 0.02) {
    drop = drops(vUv);
    uv -= drop.xy * vec2(0.018 / uAspect, 0.018);
  }
#endif

  vec3 col = landscape(uv);

  // polvo en suspensión con viento y tiempo seco
  float dust = smoothstep(0.22, 0.8, uWind) * (1.0 - uWet) * (1.0 - uSnowpack);
  if (dust > 0.01) {
    float n = noise(vec2(uv.x * uAspect * 0.45 - uTime * 0.035 * (0.4 + uWind), uv.y * 3.4));
    float height = exp(-pow((uv.y - 0.34) / 0.14, 2.0));
    col = mix(col, uSandLit, smoothstep(0.5, 0.85, n) * height * dust * 0.3);
  }

  if (uRain > 0.01) {
    float r = 0.0;
    for (int i = 0; i < PARTICLE_LAYERS; i++) {
      float f = float(i);
      r += rainLayer(uv, 90.0 + f * 55.0, 1.9 - f * 0.3) * (1.0 - f * 0.25);
    }
    col = mix(col, mix(uHorizon, vec3(0.82, 0.87, 0.95), 0.55), clamp(r, 0.0, 1.0) * 0.27);
  }
  if (uSnow > 0.01) {
    float s = 0.0;
    for (int i = 0; i < PARTICLE_LAYERS; i++) {
      float f = float(i);
      s += snowLayer(uv, 14.0 + f * 11.0, 0.55 + f * 0.18, uSnow) * (0.85 - f * 0.2);
    }
    col = mix(col, vec3(0.93, 0.95, 0.99), clamp(s, 0.0, 1.0) * (0.45 + 0.4 * (1.0 - uNight)));
  }

  col += drop.z * (0.035 + max(-drop.y, 0.0) * 0.09);
  // viñeta de profundidad: solo en la periferia
  float vignette = smoothstep(0.45, 1.05, length(c * vec2(1.15, 1.0)) * 1.45);
  col *= 1.0 - vignette * 0.2 - border * 0.12;
  // tramado para evitar bandas en los degradados
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
