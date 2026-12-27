/** Bahía: reflejo del cielo, estelas de sol y luna, oleaje, sombra de cabos y espuma. */
export const waterGlsl = /* glsl */ `
float glint(vec2 uv, float x, float depth, float waves) {
  float column = exp(-pow((uv.x - x) * uAspect / (0.025 + depth * 0.28), 2.0));
  return column * (smoothstep(0.54, 0.8, waves) * 0.85 + 0.12);
}

/** Altura de la orilla de una capa de tierra, expresada en el espacio del mar. */
float beachAt(int layer, vec2 uv) {
  float near = float(layer) / float(LAYERS - 1);
  vec2 l = toLayer(toScreen(uv, 0.0), near);
  return toLayer(toScreen(vec2(l.x, ridgeAt(layer, l.x)), near), 0.0).y;
}

vec3 sea(vec2 uv) {
  float depth = clamp((uSeaLevel - uv.y) / uSeaLevel, 0.0, 1.0);
  float persp = 1.0 / (depth + 0.055);
  float waves = noise(vec2(uv.x * uAspect * persp * 0.085 + uTime * 0.006, persp * 0.42 - uTime * 0.02));
  float ripple = noise(vec2(uv.x * uAspect * persp * 0.23 - uTime * 0.011, persp * 1.1 - uTime * 0.033));
  float swell = (waves - 0.5) * (0.5 + uWind) + (ripple - 0.5) * 0.45;

  vec3 reflected = skyGradient(vec2(uv.x + swell * 0.02, uSeaLevel + (uSeaLevel - uv.y) * 0.75 + 0.035 + swell * 0.025));
  vec3 deep = mix(vec3(0.1, 0.42, 0.47), vec3(0.08, 0.27, 0.43), depth * 2.0) * (uLightLit * 0.75 + uLightShade * 0.25);
  vec3 col = mix(reflected * 0.92, deep, smoothstep(0.0, 0.5, depth) * 0.74 + 0.08);
  col = mix(col, uCloudShade, uCover * 0.45);
  col += swell * 0.075 * (0.35 + 0.65 * smoothstep(0.0, 0.2, depth));

  // reflejo de sol y de luna
  float waveMix = waves * 0.55 + ripple * 0.45;
  col = mix(col, mix(uSun, vec3(1.0), 0.15), glint(uv, uSunPos.x, depth, waveMix) * uSunUp * (1.0 - uCover) * 0.62);
  col = mix(col, vec3(0.74, 0.81, 0.97), glint(uv, uMoonPos.x, depth, waveMix) * uNight * (1.0 - uCover) * 0.5);

  // cabos lejanos: reflejo oscurecido y línea de espuma
  for (int i = 0; i < 2; i++) {
    float shore = uShore[i];
    float ridge = ridgeAt(i, uv.x + swell * 0.008);
    float height = ridge - shore;
    if (height <= 0.0 || uv.y > shore) continue;
    float below = shore - uv.y;
    float mirror = 1.0 - smoothstep(height * 0.45, height * 0.85, below + swell * 0.012);
    col = mix(col, mix(uLightShade * 0.42, uHaze, 0.45 - float(i) * 0.15), mirror * 0.55);
    col = mix(col, uCloudLit, exp(-below / 0.0022) * 0.45 * smoothstep(0.0, 0.01, height));
  }

  // orilla: agua somera turquesa y espuma que va y viene
  float beach = max(beachAt(2, uv), beachAt(3, uv));
  // la orilla solo existe junto a tierra que queda por debajo del horizonte
  float gap = max(uv.y - beach, 0.0);
  col = mix(col, vec3(0.34, 0.62, 0.6) * uLightLit, exp(-gap / 0.02) * 0.4);
  float surge = 0.004 + 0.003 * sin(uTime * 0.7 + uv.x * 23.0);
  float foam = exp(-gap / surge) * smoothstep(0.3, 0.65, noise(vec2(uv.x * 9.0 - uTime * 0.012, uv.y * 14.0)));
  col = mix(col, uCloudLit * 1.05, foam * 0.7);

  // bruma sobre el horizonte
  col = mix(col, uHaze, exp(-depth * 17.0) * 0.62);
  return col * (1.0 - uStorm * 0.22) + vec3(0.2, 0.22, 0.32) * uFlash * 0.4;
}
`;
