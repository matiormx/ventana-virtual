/** Cielo, sol, luna, estrellas y nubes. */
export const skyGlsl = /* glsl */ `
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
  // la forma evoluciona: dos campos de deformación que se mueven en sentidos opuestos (14 vueltas/hora)
  float evolve = uTime * (14.0 / 3600.0);
  c.x += (noise(c * 1.7 + vec2(0.31, evolve)) - 0.5) * 0.2;
  c.y += (noise(c * 2.3 - vec2(evolve, 0.17)) - 0.5) * 0.06;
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
  // cirros altos, más rápidos que los estratos
  vec2 ci = vec2(uv.x * uAspect * 0.11 + uDrift * 2.0, uv.y * 2.6 + uv.x * 0.35);
  float wisps = smoothstep(0.52, 0.86, noise(ci + noise(ci * 2.0 + evolve) * 0.22)) * noise(ci * vec2(2.0, 5.0));
  col = mix(col, uCloudLit, wisps * 0.55 * smoothstep(HORIZON + 0.12, HORIZON + 0.4, uv.y) * (0.35 + uCloud) * (1.0 - uCover));
  col = mix(col, cloudColor, density * (0.55 + 0.4 * uCloud));
  // cielo cubierto: velo continuo, nunca bloques
  vec3 veil = mix(uCloudShade, uCloudLit, 0.25 + 0.5 * n) * (1.0 - uStorm * 0.45);
  col = mix(col, veil, uCover * (0.82 - 0.35 * density * (1.0 - uStorm)));
  col += vec3(0.42, 0.46, 0.62) * uFlash * exp(-abs(uv.x - uFlashX) * 3.0) * (0.35 + n);
  // relámpago lejano: trazo quebrado desde la base de la nube hasta el horizonte
  if (uFlash > 0.02 && uv.y < HORIZON + 0.3) {
    float zig = (noise(vec2(uv.y * 2.2, uFlashX)) - 0.5) * 0.09 + (noise(vec2(uv.y * 11.0, uFlashX * 3.0)) - 0.5) * 0.022;
    float d = abs(uv.x - uFlashX - zig) * uAspect;
    float fade = smoothstep(HORIZON + 0.3, HORIZON + 0.18, uv.y);
    col += vec3(0.8, 0.85, 1.0) * (smoothstep(uPixel * 2.0, 0.0, d) + exp(-d * 90.0) * 0.25) * uFlash * 2.0 * fade;
  }
  return col;
}
`;
