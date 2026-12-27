/**
 * Ventana a un jardín vista desde dentro: siete fotografías con el mismo encuadre y una máscara
 * (R = cielo, G = lo que se ve a través del cristal, B = vegetación que se mece).
 */
import { createPhoto, photoGlsl, type PhotoScene } from './photo';

const fragment = photoGlsl + /* glsl */ `
uniform sampler2D uDay, uDayRain, uDayFog, uDaySnow, uNightClear, uNightCloudy, uNightDeep, uMask;

/** Gotas que resbalan por el cristal: desvían lo que hay detrás y dejan un brillo. */
vec3 pane(vec2 p, float amount) {
  vec2 cell = vec2(p.x * 38.0, p.y * 9.0);
  float id = floor(cell.x);
  cell.y += uTime * (0.25 + hash(vec2(id, 7.0)) * 0.55) + hash(vec2(id, 3.0)) * 11.0;
  vec2 i = floor(cell), f = fract(cell);
  if (hash(i) > amount * 0.3) return vec3(0.0);
  vec2 d = vec2((f.x - 0.5 - 0.2 * sin(cell.y * 5.0 + id)) / 38.0, (f.y - 0.3) / 9.0);
  float drop = smoothstep(0.0055, 0.002, length(d * vec2(1.0, 0.75)));
  float trail = smoothstep(0.0018, 0.0, abs(d.x)) * step(0.3, f.y) * smoothstep(1.0, 0.3, f.y) * 0.35;
  return vec3(-d * drop * 3.0, max(drop, trail));
}

void main() {
  vec2 uv = coverUv();
  vec2 p = vec2(uv.x * 16.0 / 9.0, uv.y);
  float day = smoothstep(-7.0, 6.0, uElevation);
  float cloudy = smoothstep(0.12, 0.75, uCover);
  float rainy = clamp(max(uWet, uRain * 3.0), 0.0, 1.0);
  float snowy = smoothstep(0.0, 0.7, max(uSnowpack, uSnow));
  vec3 m = texture2D(uMask, uv).rgb;
  float sky = m.r, glass = m.g;

  // viento en las hojas
  vec2 wobble = vec2(sin(uTime * 1.7 + p.x * 41.0 + p.y * 23.0) + 0.5 * sin(uTime * 3.1 + p.y * 67.0),
                     0.5 * sin(uTime * 2.3 + p.x * 53.0));
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + p.x * 2.0);
  vec2 at = uv + wobble * m.b * gust * (0.0006 + uWind * 0.0028);
  vec3 drops = rainy > 0.01 && uRain > 0.01 ? pane(p, uRain) * glass : vec3(0.0);
  at += drops.xy;

  // noche: hasta medianoche queda algo de claridad; después, casi a oscuras
  vec3 night = vec3(0.0), dayColor = vec3(0.0);
  if (day < 0.999) {
    night = mix(texture2D(uNightClear, at).rgb, texture2D(uNightCloudy, at).rgb, cloudy);
    night = mix(texture2D(uNightDeep, at).rgb, night, uLamp);
  }
  if (day > 0.001) {
    dayColor = texture2D(uDay, at).rgb;
    // nublado: la misma vista, con menos luz y color
    float gray = dot(dayColor, vec3(0.299, 0.587, 0.114));
    dayColor = mix(dayColor, mix(vec3(gray), dayColor, 0.8) * 0.9, cloudy * glass);
    if (rainy > 0.01) dayColor = mix(dayColor, texture2D(uDayRain, at).rgb, rainy);
    if (uFog > 0.01) dayColor = mix(dayColor, texture2D(uDayFog, at).rgb, min(1.0, uFog * 1.15));
  }
  if (snowy > 0.01) {
    vec3 white = texture2D(uDaySnow, at).rgb;
    dayColor = mix(dayColor, white, snowy);
    night = mix(night, white * vec3(0.13, 0.17, 0.27) * mix(0.55, 1.0, uLamp), snowy * glass);
  }
  vec3 col = mix(night, dayColor, day);

  // nubes que pasan y niebla a la deriva
  float wisps = smoothstep(0.5, 0.82, fbm(vec2(p.x * 2.6 - uTime * (0.012 + uWind * 0.03), p.y * 8.0)));
  vec3 tone = mix(vec3(0.1, 0.13, 0.2), mix(vec3(1.0), vec3(0.6, 0.63, 0.68), cloudy), day);
  col = mix(col, tone, wisps * sky * 0.3 * (1.0 - snowy * 0.6) * smoothstep(0.02, 0.2, uCloud + 0.08));
  float band = smoothstep(0.38, 0.48, uv.y) * smoothstep(0.66, 0.56, uv.y) * glass;
  float drift = smoothstep(0.42, 0.8, fbm(vec2(p.x * 3.0 - uTime * 0.016, p.y * 9.0)));
  vec3 mist = mix(vec3(0.14, 0.18, 0.24), vec3(0.84, 0.87, 0.89), day);
  col = mix(col, mist, drift * band * uFog * 0.45);

  // hora dorada: entra por la ventana y tiñe algo la habitación
  float golden = smoothstep(-5.0, 1.0, uElevation) * smoothstep(16.0, 4.0, uElevation) * (1.0 - cloudy);
  col *= mix(vec3(1.0), vec3(1.12, 0.97, 0.8), golden * (0.35 + 0.65 * glass));
  col = mix(col, col * vec3(1.15, 0.84, 0.66) + vec3(0.09, 0.03, 0.0), golden * sky * 0.75);

  if (uRain > 0.01) {
    float slant = 0.08 + uWind * 0.3;
    float r = streaks(p, 90.0, 3.6, slant) * 0.55 + streaks(p + 3.7, 150.0, 3.0, slant) * 0.4 + streaks(p + 9.1, 260.0, 2.4, slant) * 0.25;
    col = mix(col, mix(vec3(0.42, 0.5, 0.65), vec3(0.93, 0.95, 0.98), day), min(1.0, r * 1.6) * glass * 0.75);
    col *= 1.0 - 0.16 * uRain * glass;
    col += drops.z * mix(0.04, 0.11, day);
  }
  if (uSnow > 0.01) {
    float s = flakes(p, 14.0, 0.07) + flakes(p + 5.0, 26.0, 0.05) * 0.8 + flakes(p + 11.0, 46.0, 0.035) * 0.6;
    col = mix(col, vec3(0.95, 0.97, 1.0) * mix(0.5, 1.0, day), min(s, 1.0) * glass * 0.85);
  }

  col += uFlash * vec3(0.75, 0.8, 1.0) * (sky * 0.9 + glass * 0.3 + 0.05);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createGarden(): PhotoScene {
  return createPhoto('garden', {
    uDay: 'day.jpg', uDayRain: 'day-rain.jpg', uDayFog: 'day-fog.jpg', uDaySnow: 'day-snow.jpg', uNightClear: 'night-clear.jpg',
    uNightCloudy: 'night-cloudy.jpg', uNightDeep: 'night-deep.jpg', uMask: 'mask.png',
  }, fragment);
}
