import { cameraGlsl } from './camera';

/** Uniformes y funciones que comparten paisaje, agua, vegetación y meteorología. */
export const commonGlsl = /* glsl */ `
precision highp float;
` + cameraGlsl + /* glsl */ `

uniform sampler2D uRidges, uNoise;
uniform float uShore[LAYERS];
uniform float uSeaLevel, uAspect, uPixel, uTime, uDrift;
uniform vec2 uSunPos, uMoonPos;
uniform float uSunSide, uSunUp, uNight, uContrast, uDry;
uniform float uCloud, uRain, uSnow, uSnowpack, uFog, uStorm, uWind, uWet, uCover, uFlash, uFlashX;
uniform vec3 uZenith, uMid, uHorizon, uSun, uLightLit, uLightShade, uHaze, uCloudLit, uCloudShade, uTint;

const float HORIZON = 0.46;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) { return texture2D(uNoise, p).r; }

float ridgeAt(int layer, float x) {
  return texture2D(uRidges, vec2(x, (float(layer) + 0.5) / float(LAYERS))).r;
}

/** Cobertura de una capa en un punto, recortada por su línea de flotación. */
float layerAlpha(int layer, float ridge, vec2 uv) {
  float a = smoothstep(-uPixel, uPixel, ridge - uv.y);
  float shore = uShore[layer];
  if (shore > 0.0) a *= smoothstep(-uPixel, uPixel, uv.y - shore);
  return a;
}

/** Lluvia: más oscuro y menos saturado. */
vec3 wetten(vec3 col) {
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  return mix(col, mix(col, vec3(luma), 0.3) * 0.74, uWet);
}

/** Perspectiva aérea, bruma de valle y bancos de niebla. near: 0 lejos, 1 delante. */
vec3 atmosphere(vec3 col, float near, float depth, vec2 uv) {
  float far = 1.0 - near;
  col = mix(col, uHaze, pow(far, 1.4) * 0.7);
  col = mix(col, uHaze, smoothstep(0.015, 0.14, depth) * far * far * 0.34);
  float banks = noise(vec2(uv.x * 0.55 + uTime * 0.004 * (1.0 + near), uv.y * 2.3 + near * 1.4));
  float fogAmount = uFog * clamp(far * 0.95 + smoothstep(0.0, 0.14, depth) * 0.4 + (banks - 0.5) * 0.7, 0.0, 0.97);
  col = mix(col, uHaze, fogAmount);
  col *= 1.0 - uStorm * 0.28;
  return col + vec3(0.2, 0.22, 0.32) * uFlash * (0.3 + 0.7 * far);
}

vec3 vignette(vec3 col, vec2 uv) {
  vec2 c = uv - 0.5;
  vec2 q = abs(c) * 2.0;
  float border = pow(max(q.x, q.y), 14.0);
  float v = smoothstep(0.45, 1.05, length(c * vec2(1.15, 1.0)) * 1.45);
  return col * (1.0 - v * 0.2 - border * 0.12);
}
`;
