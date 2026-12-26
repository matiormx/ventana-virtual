import * as THREE from 'three';
import type { BiomeParams } from '../../shared/types';
import { Ambience } from './audio';
import { BIOMES } from './biomes';
import { config, PROFILES } from './config';
import { Controller, Lightning } from './controller';
import { COMPOSITIONS, generateTerrain, LAYERS, noiseTexture, SUMMITS } from './terrain';
import { createVegetation } from './vegetation';
import { connect } from './net';
import { createMenu, loadPrefs, type Prefs } from './menu';
import { PLACES, watchWeather } from './places';
import { COLOR_NAMES, createPalette, samplePalette, type ColorName } from './palette';
import { landShader, screenVertex } from './shaders/land';
import { overlayShader } from './shaders/weather';

const prefs = loadPrefs();
const quality = prefs.quality ?? config.quality;
const profile = PROFILES[quality];
const canvas = document.getElementById('scene') as HTMLCanvasElement;
document.body.dataset.frame = prefs.frame ?? config.frame;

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
  uShore: { value: new Array<number>(LAYERS).fill(-1) },
  uDry: num(),
};

const defines = {
  LAYERS, SUMMITS,
  SHADING: profile.shading,
  CLOUD_OCTAVES: profile.cloudOctaves,
  PARTICLE_LAYERS: profile.particleLayers,
  GLASS: profile.glassDrops ? 1 : 0,
};
const plane = new THREE.PlaneGeometry(2, 2);
const fullscreen = (fragmentShader: string, order: number, transparent: boolean) => {
  const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
    uniforms, defines, vertexShader: screenVertex, fragmentShader, depthTest: false, depthWrite: false,
    transparent, premultipliedAlpha: transparent,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
};
// Tres pasadas: paisaje (opaco), vegetación instanciada y meteorología por delante.
const land = fullscreen(landShader, 0, false);
const overlay = fullscreen(overlayShader, 2, true);
const scene = new THREE.Scene();
scene.add(land, overlay);
const camera = new THREE.Camera();
let vegetation: ReturnType<typeof createVegetation> | null = null;

const controller = new Controller();
const ambience = new Ambience();
const lightning = new Lightning(() => ambience.thunder());

let biomeKey = '';
function setBiome(): void {
  const chosen = prefs.biome ?? config.biome;
  const local = chosen ? BIOMES[chosen] : undefined;
  const remote = controller.state?.scene;
  const candidate: BiomeParams | null | undefined = local ?? remote?.params ?? BIOMES[remote?.biomeId ?? 'dunes'];
  // Datos antiguos o desconocidos en D1 o en la caché: se vuelve a las dunas.
  const params = candidate && COMPOSITIONS[candidate.composition] ? candidate : BIOMES.dunes;
  const key = JSON.stringify(params);
  if (key === biomeKey) return;
  biomeKey = key;
  const terrain = generateTerrain(COMPOSITIONS[params.composition], profile.ridgeSamples);
  uniforms.uRidges.value?.dispose();
  uniforms.uShore.value = terrain.shore;
  if (vegetation) {
    scene.remove(vegetation);
    vegetation.geometry.dispose();
    vegetation.material.dispose();
  }
  vegetation = createVegetation(COMPOSITIONS[params.composition], uniforms, defines, profile.plants);
  vegetation.renderOrder = 1;
  scene.add(vegetation);
  uniforms.uRidges.value = terrain.ridges;
  uniforms.uSummitA.value = terrain.summitsA;
  uniforms.uSummitB.value = terrain.summitsB;
  uniforms.uSeaLevel.value = terrain.seaLevel;
  const hex = /^#[0-9a-f]{6}$/i.test(params.tint) ? params.tint : '#ffffff';
  uniforms.uTint.value.set(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));
}

const query = new URLSearchParams(location.search);
const urlWeather = query.get('weather');
const urlHour = query.has('hour') ? Number(query.get('hour')) : null;
let stopWeather = () => {};

function applyPrefs(changed?: keyof Prefs): void {
  if (changed === 'quality') return location.reload();
  controller.setPreview(prefs.weather ?? urlWeather, prefs.hour ?? urlHour);
  document.body.dataset.frame = prefs.frame ?? config.frame;
  setBiome();
  if (changed === 'place' || changed === undefined) {
    stopWeather();
    const place = PLACES.find((p) => p.id === prefs.place) ?? null;
    controller.place = place;
    controller.placeWeather = null;
    if (place) stopWeather = watchWeather(place, (w) => (controller.placeWeather = w));
  }
}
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
applyPrefs();
controller.update(1e6);
const menu = createMenu(prefs, applyPrefs);
(window as unknown as { ventana: { key?: typeof menu.key } }).ventana.key = menu.key;

// Estacionalidad: la pradera amarillea a finales de verano y reverdece en invierno.
const dayOfYear = (Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 86400000;
uniforms.uDry.value = 0.5 + 0.5 * Math.cos(((dayOfYear - 235) / 365) * Math.PI * 2);

const palette = createPalette();
let elapsed = 0, drift = 0.13;

const smooth = THREE.MathUtils.smoothstep;
const mix = (target: number[], other: number[], t: number) => {
  for (let i = 0; i < 3; i++) target[i] += (other[i] - target[i]) * t;
};

const volume = () => (prefs.volume ?? (config.volume ?? controller.state?.volume ?? 0.4) * 100) / 100;
const level = (k: 'rain' | 'wind' | 'birds') => (prefs[k] ?? 100) / 100;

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
    zenith: 0.7, mid: 0.7, horizon: 0.65, haze: 0.65, cloudLit: 0.65, cloudShade: 0.55, lightLit: 0.45, lightShade: 0.2,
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

  ambience.update(volume(), {
    rain: climate.rain * level('rain'),
    wind: (0.08 + climate.wind * 0.9) * level('wind'),
    day: day * (1 - climate.rain) * (1 - climate.snow) * 0.35 * level('birds'),
  });

  overlay.visible = climate.rain > 0.01 || climate.snow > 0.01 || climate.wind > 0.22;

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
    debug.textContent = `${Math.round((frames * 1000) / (now - fpsTime))} fps · ${quality}`
      + `\n${controller.state?.weather.source ?? 'sin datos'} · sol ${controller.elevation.toFixed(1)}°`;
    frames = 0;
    fpsTime = now;
  }
}
requestAnimationFrame(tick);

canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => location.reload());
// En navegadores de escritorio el audio necesita un gesto.
const wake = () => ambience.update(volume(), { rain: 0, wind: 0.2 * level('wind'), day: 0 });
addEventListener('keydown', wake);
addEventListener('pointerdown', wake);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Sin Service Worker', err));
}
