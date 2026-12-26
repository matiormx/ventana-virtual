import * as THREE from 'three';
import type { BiomeParams } from '../../shared/types';
import { Ambience } from './audio';
import { BIOMES } from './biomes';
import { config, PROFILES } from './config';
import { Controller, Lightning } from './controller';
import { COMPOSITIONS, generateDunes, LAYERS, noiseTexture, SUMMITS } from './dunes';
import { connect } from './net';
import { COLOR_NAMES, createPalette, samplePalette, type ColorName } from './palette';
import { fragmentShader, vertexShader } from './shader';

const profile = PROFILES[config.quality];
const canvas = document.getElementById('scene') as HTMLCanvasElement;
document.body.dataset.frame = config.frame;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
const pixelRatio = Math.min(devicePixelRatio || 1, profile.pixelRatio);
renderer.setPixelRatio(pixelRatio);

const colorUniforms = Object.fromEntries(
  COLOR_NAMES.map((n) => [`u${n[0].toUpperCase()}${n.slice(1)}`, { value: new THREE.Vector3() }]),
) as Record<string, { value: THREE.Vector3 }>;
const num = () => ({ value: 0 });
const uniforms = {
  ...colorUniforms,
  uRidges: { value: null as THREE.Texture | null }, uNoise: { value: noiseTexture() },
  uSummitA: { value: [] as THREE.Vector4[] }, uSummitB: { value: [] as THREE.Vector4[] },
  uSeaLevel: num(), uAspect: num(), uPixel: num(), uTime: num(), uDrift: num(),
  uSunPos: { value: new THREE.Vector2() }, uMoonPos: { value: new THREE.Vector2(0.73, 0.8) },
  uSunSide: num(), uSunUp: num(), uNight: num(), uContrast: num(),
  uCloud: num(), uRain: num(), uSnow: num(), uSnowpack: num(), uFog: num(), uStorm: num(), uWind: num(),
  uWet: num(), uCover: num(), uFlash: num(), uFlashX: num(),
  uTint: { value: new THREE.Vector3(1, 1, 1) },
};

const material = new THREE.ShaderMaterial({
  uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false,
  defines: {
    LAYERS, SUMMITS,
    SHADING: profile.shading,
    CLOUD_OCTAVES: profile.cloudOctaves,
    PARTICLE_LAYERS: profile.particleLayers,
    GLASS: profile.glassDrops ? 1 : 0,
  },
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
quad.frustumCulled = false;
const scene = new THREE.Scene();
scene.add(quad);
const camera = new THREE.Camera();

const controller = new Controller();
const ambience = new Ambience();
const lightning = new Lightning(() => ambience.thunder());

let biomeKey = '';
function setBiome(): void {
  const local = config.biome ? BIOMES[config.biome] : undefined;
  const remote = controller.state?.scene;
  const candidate: BiomeParams | null | undefined = local ?? remote?.params ?? BIOMES[remote?.biomeId ?? 'dunes'];
  // Datos antiguos o desconocidos en D1 o en la caché: se vuelve a las dunas.
  const params = candidate && COMPOSITIONS[candidate.composition] ? candidate : BIOMES.dunes;
  const key = JSON.stringify(params);
  if (key === biomeKey) return;
  biomeKey = key;
  const dunes = generateDunes(COMPOSITIONS[params.composition], profile.ridgeSamples);
  uniforms.uRidges.value?.dispose();
  uniforms.uRidges.value = dunes.ridges;
  uniforms.uSummitA.value = dunes.summitsA;
  uniforms.uSummitB.value = dunes.summitsB;
  uniforms.uSeaLevel.value = dunes.seaLevel;
  const hex = /^#[0-9a-f]{6}$/i.test(params.tint) ? params.tint : '#ffffff';
  uniforms.uTint.value.set(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));
}

const query = new URLSearchParams(location.search);
controller.setPreview(query.get('weather'), query.has('hour') ? Number(query.get('hour')) : null);
(window as unknown as { ventana: object }).ventana = {
  preview: (weather: string | null, hour: number | null) => controller.setPreview(weather, hour),
};

let first = true;
connect((state, live) => {
  controller.state = state;
  if (live) controller.clockOffset = state.timestamp - Date.now();
  setBiome();
  if (first) controller.update(1e6);
  first = false;
});
setBiome();
controller.update(1e6);

const palette = createPalette();
let elapsed = 0, drift = 0.13;

const smooth = THREE.MathUtils.smoothstep;
const mix = (target: number[], other: number[], t: number) => {
  for (let i = 0; i < 3; i++) target[i] += (other[i] - target[i]) * t;
};

function frame(dt: number): void {
  elapsed = (elapsed + dt) % 3600;
  controller.update(dt);
  const { climate, elevation, cover } = controller;
  drift = (drift + dt * (0.0007 + climate.wind * 0.006)) % 100;
  samplePalette(elevation, palette);

  // Con cielo cubierto los colores pierden saturación sin perder la hora del día.
  const day = smooth(elevation, -9, 12);
  const gray = [0.08 + 0.53 * day, 0.11 + 0.56 * day, 0.19 + 0.55 * day];
  const amounts: Partial<Record<ColorName, number>> = {
    zenith: 0.7, mid: 0.7, horizon: 0.65, haze: 0.65, cloudLit: 0.65, cloudShade: 0.55, sandLit: 0.25, sandShade: 0.18,
  };
  for (const [name, amount] of Object.entries(amounts)) mix(palette[name as ColorName], gray, cover * amount);

  for (const n of COLOR_NAMES) {
    colorUniforms[`u${n[0].toUpperCase()}${n.slice(1)}`].value.set(...palette[n]);
  }

  // Arco solar comprimido para que orto y ocaso se vean dentro del marco.
  const rel = ((controller.azimuth - controller.bearing + 540) % 360) - 180;
  const sunX = 0.5 + Math.max(-0.47, Math.min(0.47, rel / 170));
  uniforms.uSunPos.value.set(sunX, 0.47 + elevation * 0.0095);
  uniforms.uSunSide.value = Math.max(-1, Math.min(1, (sunX - 0.5) * 4));
  uniforms.uSunUp.value = smooth(elevation, -6, 0);
  uniforms.uNight.value = 1 - smooth(elevation, -11, -3);
  uniforms.uContrast.value = palette.contrast;

  uniforms.uTime.value = elapsed;
  uniforms.uDrift.value = drift;
  uniforms.uCloud.value = climate.cloud;
  uniforms.uRain.value = climate.rain;
  uniforms.uSnow.value = climate.snow;
  uniforms.uSnowpack.value = controller.snowpack;
  uniforms.uFog.value = climate.fog;
  uniforms.uStorm.value = climate.storm;
  uniforms.uWind.value = climate.wind;
  uniforms.uWet.value = controller.wet;
  uniforms.uCover.value = cover;
  uniforms.uFlash.value = lightning.update(dt, climate.storm);
  uniforms.uFlashX.value = lightning.x;

  const calm = (1 - climate.rain) * (1 - climate.snow);
  ambience.update(config.volume ?? controller.state?.volume ?? 0.4, {
    rain: climate.rain,
    wind: 0.08 + climate.wind * 0.9,
    day: day * calm * 0.35,
    night: (1 - day) * calm * 0.3,
  });

  renderer.render(scene, camera);
}

function resize(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  uniforms.uAspect.value = innerWidth / Math.max(innerHeight, 1);
  uniforms.uPixel.value = 1 / Math.max(innerHeight * pixelRatio, 1);
}
addEventListener('resize', resize);
resize();

// El panel de diagnóstico ni siquiera existe salvo que se active.
let debug: HTMLDivElement | null = null;
if (config.debug) {
  debug = document.createElement('div');
  debug.id = 'debug';
  document.body.append(debug);
}

let last = performance.now(), frames = 0, fpsTime = last;
function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = (now - last) / 1000;
  if (dt < 1 / profile.fps - 0.004) return;
  last = now;
  frame(Math.min(dt, 0.1));
  if (debug && (frames++, now - fpsTime > 1000)) {
    debug.textContent = `${Math.round((frames * 1000) / (now - fpsTime))} fps · ${config.quality}`
      + `\n${controller.state?.weather.source ?? 'sin datos'} · sol ${controller.elevation.toFixed(1)}°`;
    frames = 0;
    fpsTime = now;
  }
}
requestAnimationFrame(tick);

canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => location.reload());
// En navegadores de escritorio el audio necesita un gesto.
addEventListener('keydown', () => ambience.update(config.volume ?? controller.state?.volume ?? 0.4, { rain: 0, wind: 0.2, day: 0, night: 0 }));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Sin Service Worker', err));
}
