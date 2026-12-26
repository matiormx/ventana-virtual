import { commonGlsl } from './common';

/** Pasada delantera (alfa premultiplicado): polvo, lluvia y nieve por delante de la vegetación. */
export const overlayShader = commonGlsl + /* glsl */ `
varying vec2 vUv;

float rainLayer(vec2 uv, float scale, float speed) {
  vec2 p = uv * vec2(uAspect, 1.0);
  p.x += p.y * (0.06 + uWind * 0.22);
  p *= vec2(scale, scale * 0.09);
  p.y += uTime * speed;
  float column = floor(p.x);
  p.y += hash(vec2(column, scale)) * 7.0;
  vec2 id = vec2(column, floor(p.y));
  float x = fract(p.x) - (0.15 + 0.7 * hash(id + 3.0));
  float y = fract(p.y);
  return smoothstep(0.07, 0.0, abs(x)) * smoothstep(0.0, 0.5, y) * smoothstep(1.0, 0.75, y) * step(1.0 - uRain * 0.75, hash(id));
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

vec4 over(vec4 acc, vec3 color, float alpha) {
  return vec4(acc.rgb * (1.0 - alpha) + color * alpha, acc.a * (1.0 - alpha) + alpha);
}

void main() {
  vec2 uv = vUv;
  vec4 acc = vec4(0.0);

  float dust = smoothstep(0.22, 0.8, uWind) * (1.0 - uWet) * (1.0 - uSnowpack);
  if (dust > 0.01) {
    float n = noise(vec2(uv.x * uAspect * 0.45 - uTime * 0.035 * (0.4 + uWind), uv.y * 3.4));
    float height = exp(-pow((uv.y - 0.34) / 0.12, 2.0));
    acc = over(acc, uHaze, smoothstep(0.5, 0.85, n) * height * dust * 0.22);
  }
  if (uRain > 0.01) {
    float r = 0.0;
    for (int i = 0; i < PARTICLE_LAYERS; i++) {
      float f = float(i);
      r += rainLayer(uv, 90.0 + f * 55.0, 1.9 - f * 0.3) * (1.0 - f * 0.25);
    }
    acc = over(acc, mix(uHorizon, vec3(0.82, 0.87, 0.95), 0.55), clamp(r, 0.0, 1.0) * 0.3);
  }
  if (uSnow > 0.01) {
    float s = 0.0;
    for (int i = 0; i < PARTICLE_LAYERS; i++) {
      float f = float(i);
      s += snowLayer(uv, 14.0 + f * 11.0, 0.55 + f * 0.18, uSnow) * (0.85 - f * 0.2);
    }
    acc = over(acc, vec3(0.93, 0.95, 0.99), clamp(s, 0.0, 1.0) * (0.45 + 0.4 * (1.0 - uNight)));
  }
  gl_FragColor = acc;
}
`;
