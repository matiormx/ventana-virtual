import * as THREE from 'three';
import type { BiomeParams } from '../../shared/types';
import { Ambience } from './audio';
import { BIOMES } from './biomes';
import { config, PROFILES } from './config';
import { Controller, Lightning } from './controller';
import { COMPOSITIONS, generateTerrain, LAYERS, noiseTexture, SUMMITS } from './terrain';
import { createVegetation } from './vegetation';
import { connect } from './net';
import { createPorch } from './porch';
import { createGarden } from './garden';
import type { PhotoScene } from './photo';
import { createPost } from './post';
import { createTestBar } from './testbar';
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
  uCam: { value: new THREE.Vector3() },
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
// La meteorología cae por delante del bosque pero por detrás del porche (orden 3).
const overlay = fullscreen(overlayShader, 2, true);
const scene = new THREE.Scene();
scene.add(land, overlay);
const post = createPost(renderer, profile.bloom);
let vegetation: ReturnType<typeof createVegetation> | null = null;

const controller = new Controller();
const ambience = new Ambience();
const lightning = new Lightning(() => ambience.thunder());

let biomeKey = '';
/** Escenas hechas con fotografías; null cuando se dibuja un paisaje generado. */
const PHOTOS = { porch: createPorch, garden: createGarden };
let photo: PhotoScene | null = null;
let photoKind: keyof typeof PHOTOS | null = null;
function removeVegetation(): void {
  if (!vegetation) return;
  scene.remove(vegetation);
  vegetation.geometry.dispose();
  vegetation.material.dispose();
  vegetation = null;
}
function setBiome(): void {
  // El porche es el paisaje por defecto; los demás, si se eligen aquí o en el servidor.
  const state = controller.state?.scene;
  const wanted = prefs.biome ?? config.biome ?? state?.params?.composition ?? state?.biomeId;
  const kind = wanted === 'garden' ? 'garden' : wanted === 'porch' || !wanted || !(wanted in COMPOSITIONS) ? 'porch' : null;
  if (photo && kind !== photoKind) {
    scene.remove(photo.mesh);
    photo.dispose();
    photo = null;
    photoKind = null;
    biomeKey = '';
  }
  // La foto del jardín ya trae su propia ventana: sin marco, salvo que se pida uno.
  document.body.dataset.frame = prefs.frame ?? (kind === 'garden' ? 'none' : config.frame);
  land.visible = !kind;
  if (kind) {
    if (photo) return;
    removeVegetation();
    photo = PHOTOS[kind]();
    photoKind = kind;
    scene.add(photo.mesh);
    return;
  }
  const chosen = prefs.biome ?? config.biome;
  const local = chosen ? BIOMES[chosen] : undefined;
  const remote = controller.state?.scene;
  const candidate: BiomeParams | null | undefined = local ?? remote?.params ?? BIOMES[remote?.biomeId ?? 'dunes'];
  // Datos antiguos o desconocidos en D1 o en la caché: se vuelve a las dunas.
  const params = candidate && COMPOSITIONS[candidate.composition as keyof typeof COMPOSITIONS] ? candidate : BIOMES.dunes;
  const key = JSON.stringify(params);
  if (key === biomeKey) return;
  biomeKey = key;
  const terrain = generateTerrain(COMPOSITIONS[params.composition as keyof typeof COMPOSITIONS], profile.ridgeSamples);
  uniforms.uRidges.value?.dispose();
  uniforms.uShore.value = terrain.shore;
  removeVegetation();
  vegetation = createVegetation(COMPOSITIONS[params.composition as keyof typeof COMPOSITIONS], uniforms, defines, profile.plants);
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
/** En preview.html no hay servidor: el visor arranca con la barra abierta. */
const preview = (window as unknown as { VENTANA_PREVIEW?: boolean }).VENTANA_PREVIEW === true;
const urlWeather = query.get('weather');
const urlHour = query.has('hour') ? Number(query.get('hour')) : null;
let stopWeather = () => {};
let bar: ReturnType<typeof createTestBar> | undefined;

function applyTime(): void {
  controller.setPreview(bar?.state.weather ?? prefs.weather ?? urlWeather, bar?.state.hour ?? prefs.hour ?? urlHour);
  // Con el reloj acelerado el sol no puede ir rezagado.
  controller.sunSmoothing = bar && bar.state.speed > 1 ? 0.15 : 3;
}

function applyPrefs(changed?: keyof Prefs): void {
  if (changed === 'quality') return location.reload();
  applyTime();
  post.setFilm(prefs.film !== 'off');
  setBiome();
  if (changed === 'place' || changed === undefined) {
    stopWeather();
    const place = prefs.place === 'custom' ? prefs.custom ?? null : PLACES.find((p) => p.id === prefs.place) ?? null;
    controller.place = place;
    controller.placeWeather = null;
    if (place) stopWeather = watchWeather(place, (w) => (controller.placeWeather = w));
  }
}
(window as unknown as { ventana: object }).ventana = {
  preview: (weather: string | null, hour: number | null) => controller.setPreview(weather, hour),
};

let first = true;
if (!preview) connect((state, live) => {
  controller.state = state;
  if (live) controller.clockOffset = state.timestamp - Date.now();
  setBiome();
  if (first) controller.update(1e6);
  first = false;
});
applyPrefs();
bar = createTestBar(applyTime, preview ? { open: true, hour: 16.9, speed: 60 } : { open: query.get('panel') === '1' });
applyTime();
controller.update(1e6);
const menu = createMenu(prefs, applyPrefs);
(window as unknown as { ventana: { key?: typeof menu.key } }).ventana.key = menu.key;

// Estacionalidad: la pradera amarillea a finales de verano y reverdece en invierno.
const dayOfYear = (Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 86400000;
uniforms.uDry.value = 0.5 + 0.5 * Math.cos(((dayOfYear - 235) / 365) * Math.PI * 2);

const frameElement = document.getElementById('frame')!;
let frameDim = 1;
const palette = createPalette();
let lamp = 0;
let elapsed = 0, drift = 0.13;

const smooth = THREE.MathUtils.smoothstep;
const mix = (target: number[], other: number[], t: number) => {
  for (let i = 0; i < 3; i++) target[i] += (other[i] - target[i]) * t;
};

const volume = () => (prefs.volume ?? (config.volume ?? controller.state?.volume ?? 0.4) * 100) / 100;
const level = (k: 'rain' | 'wind' | 'birds' | 'waves' | 'leaves' | 'thunder') => (prefs[k] ?? 100) / 100;

function frame(dt: number): void {
  elapsed = (elapsed + dt) % 3600;
  controller.update(dt);
  const { climate, elevation, cover } = controller;
  drift = (drift + dt * (0.0012 + climate.wind * 0.008)) % 100;
  // Cámara: avance y paneo lentísimos; los periodos dividen la vuelta de una hora de uTime.
  const turn = (seconds: number) => (elapsed * Math.PI * 2) / seconds;
  uniforms.uCam.value.set(Math.sin(turn(90)) * 0.007, Math.sin(turn(72)) * 0.0022, 0.016 + (0.5 - 0.5 * Math.cos(turn(144))) * 0.028);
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

  // En el porche la lluvia suena sobre el tejado y no hay mar.
  const rain = climate.rain * level('rain');
  const roof = (prefs.roof ?? 'wood') === 'metal' ? 'roofMetal' : 'roofWood';
  const porch = photoKind === 'porch';
  ambience.update(volume(), {
    birds: day * (1 - climate.rain) * (1 - climate.snow) * 0.5 * level('birds'),
    waves: (photoKind === 'garden' ? 0 : porch ? 0.18 : 0.35 + climate.wind * 0.5) * (1 - climate.rain * 0.4) * level('waves'),
    rain: porch ? rain * 0.35 : rain,
    [roof]: porch ? rain : 0,
    wind: Math.max(0, climate.wind - 0.1) * (porch ? 0.6 : 1) * level('wind'),
    leaves: Math.min(1, 0.1 + climate.wind * 1.1) * (porch ? 0.9 : 0.3) * (1 - climate.snow * 0.6) * level('leaves'),
  }, level('thunder'));

  overlay.visible = climate.rain > 0.01 || climate.snow > 0.01 || climate.wind > 0.22;

  // Exposición: el ojo se abre de noche y se cierra un poco con el sol alto.
  const exposure = 1.16 - 0.14 * day + 0.08 * cover * day - climate.storm * 0.24 - uniforms.uFlash.value * 0.15;
  // De noche la imagen (y el marco) se atenúan para poder dormir.
  const light = (prefs.nightLight ?? 30) / 100;
  const dim = 1 - uniforms.uNight.value * (1 - (photo ? Math.min(1, light * 2) : light));
  if (Math.abs(dim - frameDim) > 0.01) {
    frameDim = dim;
    frameElement.style.filter = `brightness(${dim.toFixed(2)})`;
  }
  if (photo) {
    // El farol se enciende al oscurecer y se apaga a medianoche, salvo que se elija otra cosa.
    const hour = controller.hour;
    const dark = elevation < 1 || climate.storm > 0.5;
    const want = prefs.lantern === 'on' ? 1 : prefs.lantern === 'off' ? 0 : dark && hour >= 12 ? 1 : 0;
    lamp += (want - lamp) * (first ? 1 : 1 - Math.exp(-dt / 2));
    photo.update({
      aspect: uniforms.uAspect.value, time: elapsed, elevation, cover, cloud: climate.cloud, rain: climate.rain,
      snow: climate.snow, snowpack: controller.snowpack, fog: climate.fog, wind: climate.wind, wet: controller.wet,
      flash: uniforms.uFlash.value, lamp,
    });
    overlay.visible = false;
  }
  post.render(scene, photo ? 1 : exposure, photo ? (porch ? 0.22 * lamp * (1 - day) : 0) : 0.26 * (1 - climate.fog * 0.5), dim, photo !== null);
}

/** La escena se dibuja siempre en 16:9 y llena el marco ampliándose: lo que no cabe se recorta, nunca se deforma. */
const ASPECT = 16 / 9;
function resize(): void {
  const width = Math.ceil(Math.max(innerWidth, innerHeight * ASPECT));
  const height = Math.ceil(Math.max(innerHeight, innerWidth / ASPECT));
  Object.assign(canvas.style, {
    width: `${width}px`, height: `${height}px`,
    left: `${Math.round((innerWidth - width) / 2)}px`, top: `${Math.round((innerHeight - height) / 2)}px`,
  });
  renderer.setSize(width, height, false);
  post.setSize(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
  uniforms.uAspect.value = width / Math.max(height, 1);
  uniforms.uPixel.value = 1 / Math.max(height * pixelRatio, 1);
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
  // Con el menú abierto la imagen queda fija: el mando responde al instante.
  if (menu.isOpen()) return;
  const dt = (now - last) / 1000;
  if (dt < 1 / profile.fps - 0.004) return;
  last = now;
  bar?.tick(Math.min(dt, 0.1));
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
const wake = () => ambience.update(volume(), {});
addEventListener('keydown', wake);
addEventListener('pointerdown', wake);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Sin Service Worker', err));
}
