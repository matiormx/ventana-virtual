/**
 * Porche con bosque cercano. Cada plano se pinta una vez en un lienzo (hoja a hoja, con semilla fija)
 * y el shader le pone la luz de la hora, el viento, la niebla, la lluvia y la nieve.
 */
import * as THREE from 'three';
import { commonGlsl } from './shaders/common';
import { skyGlsl } from './shaders/sky';
import { screenVertex } from './shaders/land';

type Ctx = CanvasRenderingContext2D;
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a: number, b: number) => a + rnd() * (b - a);
const hsl = (h: number, s: number, l: number) => `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(0)}%)`;

/** Hoja con forma apuntada. */
function leaf(c: Ctx, x: number, y: number, len: number, angle: number, color: string): void {
  const dx = Math.cos(angle) * len, dy = Math.sin(angle) * len;
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + dx * 0.5 - dy * 0.45, y + dy * 0.5 + dx * 0.45, x + dx, y + dy);
  c.quadraticCurveTo(x + dx * 0.5 + dy * 0.45, y + dy * 0.5 - dx * 0.45, x, y);
  c.fill();
}

/** Copa: racimos de hojas, más claros arriba. */
function crown(c: Ctx, x: number, y: number, rx: number, ry: number, size: number, hue: number, light: number, count: number): void {
  const clumps = 14 + Math.floor(rnd() * 10);
  for (let k = 0; k < clumps; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.8;
    const cx = x + Math.cos(a) * rx * r, cy = y + Math.sin(a) * ry * r;
    const cr = between(0.22, 0.42) * Math.min(rx, ry);
    const h = hue + between(-10, 10);
    for (let i = 0; i < count / clumps; i++) {
      const b = rnd() * Math.PI * 2, q = Math.sqrt(rnd()) * cr;
      const px = cx + Math.cos(b) * q * 1.3, py = cy + Math.sin(b) * q;
      const up = (cy - py) / cr, high = (y - cy) / ry;
      leaf(c, px, py, size * between(0.7, 1.35), between(0, Math.PI * 2), hsl(h, between(32, 52), light + up * 9 + high * 7 + between(-4, 4)));
    }
  }
}

function trunk(c: Ctx, x: number, base: number, top: number, width: number, light: number): void {
  const lean = between(-0.6, 0.6) * width;
  c.fillStyle = hsl(24, 22, light);
  c.beginPath();
  c.moveTo(x - width * 0.75, base);
  c.quadraticCurveTo(x - width * 0.4, (base + top) / 2, x + lean - width * 0.22, top);
  c.lineTo(x + lean + width * 0.22, top);
  c.quadraticCurveTo(x + width * 0.45, (base + top) / 2, x + width * 0.75, base);
  c.fill();
  // corteza
  for (let i = 0; i < width * 7; i++) {
    const t = rnd(), u = between(-0.42, 0.42);
    c.strokeStyle = hsl(between(18, 32), 20, light + between(-9, 12) - u * 14);
    c.lineWidth = between(0.6, 2.4);
    const px = x + lean * t + u * width * (1 - t * 0.5), py = base + (top - base) * t;
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(px + between(-2, 2), py - between(4, 22));
    c.stroke();
  }
  // ramas
  c.strokeStyle = hsl(24, 20, light);
  for (let i = 0; i < 5; i++) {
    const t = between(0.45, 0.95), side = rnd() < 0.5 ? -1 : 1;
    const px = x + lean * t, py = base + (top - base) * t;
    c.lineWidth = width * between(0.1, 0.22);
    c.beginPath();
    c.moveTo(px, py);
    c.quadraticCurveTo(px + side * width * 1.6, py - width, px + side * width * between(2, 4), py - width * between(1.5, 3.5));
    c.stroke();
  }
}

function pine(c: Ctx, x: number, base: number, height: number, hue: number, light: number): void {
  c.fillStyle = hsl(22, 22, light * 0.8);
  c.fillRect(x - height * 0.012, base - height * 0.4, height * 0.024, height * 0.4);
  for (let t = 0.1; t < 1; t += 0.018) {
    const y = base - height * t, half = height * 0.2 * (1 - t) + height * 0.012;
    for (let i = 0; i < 26; i++) {
      const u = between(-1, 1);
      leaf(c, x + u * half, y + Math.abs(u) * half * 0.3 + between(-3, 3), height * 0.03,
        Math.PI / 2 + u * 1.1 + between(-0.4, 0.4), hsl(hue + between(-8, 8), 34, light + between(-5, 7) - u * 4));
    }
  }
}

function tufts(c: Ctx, w: number, y0: number, y1: number, count: number, len: number, hue: number, light: number): void {
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = between(y0, y1), depth = (y - y0) / Math.max(1, y1 - y0);
    c.strokeStyle = hsl(hue + between(-14, 14), between(30, 50), light + between(-7, 10));
    c.lineWidth = 1 + depth * 1.6;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + between(-3, 3), y - len * 0.6, x + between(-7, 7), y - len * (0.5 + depth) * between(0.6, 1.3));
    c.stroke();
  }
}

/** Tablón con veta. */
function plank(c: Ctx, x: number, y: number, w: number, h: number, light: number): void {
  const along = w > h;
  const g = along ? c.createLinearGradient(0, y, 0, y + h) : c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, hsl(26, 34, light + 7));
  g.addColorStop(0.6, hsl(25, 34, light));
  g.addColorStop(1, hsl(22, 34, light - 9));
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  for (let i = 0; i < (w * h) / 260; i++) {
    const px = x + rnd() * w, py = y + rnd() * h, len = between(8, 60);
    c.strokeStyle = `rgba(${rnd() < 0.6 ? '30,16,8' : '190,150,105'},${between(0.08, 0.3)})`;
    c.lineWidth = between(0.5, 1.8);
    c.beginPath();
    c.moveTo(px, py);
    if (along) c.quadraticCurveTo(px + len / 2, py + between(-2, 2), px + len, py);
    else c.quadraticCurveTo(px + between(-2, 2), py + len / 2, px, py + len);
    c.stroke();
  }
  c.restore();
}

/** Los planos usan un lienzo de 1600×900 (coordenadas de diseño). */
const PAINTERS: Array<(c: Ctx, w: number, h: number) => void> = [
  // 0: fondo del bosque
  (c, w, h) => {
    for (let x = -40; x < w + 40; x += between(16, 30)) {
      if (rnd() < 0.55) pine(c, x, h * between(0.66, 0.72), h * between(0.2, 0.36), 150, 24);
      else crown(c, x, h * between(0.5, 0.6), between(30, 55), between(40, 75), 6, 105, 27, 500);
    }
    c.fillStyle = hsl(115, 28, 20);
    c.fillRect(0, h * 0.62, w, h * 0.38);
    for (let x = 0; x < w; x += 45) crown(c, x, h * 0.66, 55, 36, 6, 100, 25, 300);
    // copas y abetos de altura desigual para que el fondo no quede como un seto
    for (let x = 0; x < w; x += between(30, 60)) {
      if (rnd() < 0.5) pine(c, x, h * between(0.7, 0.76), h * between(0.1, 0.2), between(125, 150), between(20, 28));
      else crown(c, x, h * between(0.6, 0.72), between(30, 60), between(30, 55), 6, between(90, 120), between(20, 31), 350);
    }
  },
  // 1: árboles a media distancia, con un claro en el centro
  (c, w, h) => {
    for (let i = 0; i < 17; i++) {
      const x = (i + between(0.1, 0.9)) * (w / 17);
      const open = Math.abs(x / w - 0.52) < 0.16;
      const base = h * between(0.72, 0.77);
      if (open && rnd() < 0.7) continue;
      if (rnd() < 0.35) pine(c, x, base, h * between(0.42, 0.6) * (open ? 0.6 : 1), 135, 25);
      else {
        const size = open ? 0.6 : 1;
        trunk(c, x, base, base - h * 0.34 * size, between(9, 16) * size, 24);
        crown(c, x, base - h * 0.36 * size, between(70, 115) * size, between(90, 140) * size, 9, between(80, 112), 29, 2200 * size);
      }
    }
    for (let x = 0; x < w; x += 70) crown(c, x + between(-20, 20), h * between(0.73, 0.77), 60, 34, 8, 100, 24, 420);
  },
  // 2: jardín con hierba, sendero de piedra y arbustos
  (c, w, h) => {
    const g = c.createLinearGradient(0, h * 0.72, 0, h);
    g.addColorStop(0, hsl(92, 34, 27));
    g.addColorStop(1, hsl(88, 34, 19));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 40) c.lineTo(x, h * 0.745 + Math.sin(x * 0.006) * 9 + between(-4, 4));
    c.lineTo(w, h);
    c.fill();
    tufts(c, w, h * 0.75, h, 5200, 13, 90, 31);
    // losas del camino, cada vez más pequeñas hacia el fondo
    for (let i = 0; i < 9; i++) {
      const t = i / 8, y = h * (0.96 - 0.2 * Math.sqrt(t)), rx = 82 * (1 - t * 0.78);
      const x = w * (0.5 + 0.045 * Math.sin(t * 4)) + between(-10, 10);
      for (let k = 0; k < 2; k++) {
        c.fillStyle = hsl(35, 9, 36 + k * 13);
        c.beginPath();
        c.ellipse(x, y - k * 3, rx - k * 4, rx * 0.26 - k * 2, between(-0.06, 0.06), 0, Math.PI * 2);
        c.fill();
      }
    }
    tufts(c, w, h * 0.77, h, 1400, 17, 84, 35);
    for (const [bx, by, br] of [[0.09, 0.82, 1.3], [0.2, 0.78, 0.8], [0.79, 0.79, 0.9], [0.9, 0.83, 1.35], [0.34, 0.755, 0.5], [0.68, 0.755, 0.55]]) {
      crown(c, w * bx, h * by, 95 * br, 55 * br, 10 * br, between(88, 130), 28, 1300 * br);
    }
    for (let i = 0; i < 260; i++) {
      const x = rnd() < 0.5 ? between(0.05, 0.3) * w : between(0.7, 0.95) * w;
      c.fillStyle = hsl(rnd() < 0.5 ? 48 : 330, 55, 68);
      c.beginPath();
      c.arc(x, between(0.8, 0.9) * h, between(1.5, 3.2), 0, Math.PI * 2);
      c.fill();
    }
  },
  // 3: árboles grandes junto a la casa
  (c, w, h) => {
    for (const [x, size] of [[0.13, 1.15], [0.87, 1], [0.27, 0.6]]) {
      const px = w * x, base = h * (0.79 + size * 0.03);
      trunk(c, px, base, h * (0.42 - size * 0.2), 42 * size, 22);
      crown(c, px - 20, h * (0.33 - size * 0.12), 190 * size, 150 * size, 17 * size, between(82, 108), 30, 2600 * size);
      crown(c, px + between(-90, 90), h * (0.45 - size * 0.1), 120 * size, 90 * size, 16 * size, between(82, 108), 28, 1100 * size);
    }
    crown(c, w * 0.02, h * 0.2, 170, 190, 20, 95, 26, 1900);
    crown(c, w * 0.99, h * 0.16, 190, 170, 20, 104, 27, 1900);
  },
  // 4: el porche: alero, postes, barandilla y suelo
  (c, w, h) => {
    c.fillStyle = hsl(22, 34, 10);
    c.fillRect(0, 0, w, h * 0.075);
    for (let x = -10; x < w; x += 66) plank(c, x, 0, 64, h * 0.075, 17 + between(-2, 2));
    plank(c, 0, h * 0.07, w, h * 0.055, 27);
    for (const x of [0.045, 0.93]) {
      plank(c, w * x, h * 0.11, w * 0.028, h * 0.85, 31);
      plank(c, w * x - 9, h * 0.12, w * 0.028 + 18, h * 0.022, 25);
      c.strokeStyle = hsl(25, 32, 22);
      c.lineWidth = 20;
      c.beginPath();
      const dir = x < 0.5 ? 1 : -1, sx = w * x + w * 0.014;
      c.moveTo(sx, h * 0.24);
      c.quadraticCurveTo(sx + dir * 20, h * 0.14, sx + dir * 110, h * 0.12);
      c.stroke();
    }
    for (let x = 0; x < w; x += 62) plank(c, x + 20, h * 0.835, 17, h * 0.11, 30 + between(-3, 3));
    plank(c, 0, h * 0.815, w, h * 0.032, 37);
    for (let y = h * 0.935; y < h; y += h * 0.022) plank(c, 0, y, w, h * 0.021, 24 + between(-3, 3));
    // maceta
    c.fillStyle = hsl(16, 45, 33);
    c.beginPath();
    c.moveTo(w * 0.11, h * 0.865);
    c.lineTo(w * 0.175, h * 0.865);
    c.lineTo(w * 0.165, h * 0.945);
    c.lineTo(w * 0.12, h * 0.945);
    c.fill();
    crown(c, w * 0.1425, h * 0.83, 62, 46, 13, 118, 30, 520);
    // enredadera colgando del alero
    for (let i = 0; i < 9; i++) {
      let x = between(0.02, 0.3) * w, y = h * 0.115;
      for (let k = between(6, 24); k > 0; k--) {
        leaf(c, x, y, between(11, 18), between(0.4, 2.7), hsl(between(85, 115), 38, between(22, 36)));
        x += between(-6, 6);
        y += 8;
      }
    }
  },
];

/** near = parallax; far = cuánto lo cubre la bruma; sway = movimiento con el viento. */
const PLANES = [
  { near: 0.05, far: 0.75, sway: 0.35, light: 0.95 },
  { near: 0.25, far: 0.42, sway: 0.7, light: 1.0 },
  { near: 0.45, far: 0.18, sway: 0.3, light: 1.08 },
  { near: 0.65, far: 0.05, sway: 1.0, light: 1.05 },
  { near: 0.0, far: 0.0, sway: 0.0, light: 0.72 },
];

const skyFragment = commonGlsl + skyGlsl + /* glsl */ `
varying vec2 vUv;
void main() {
  vec2 p = toLayer(vUv, 0.0);
  vec3 col = sky(vec2(p.x, max(p.y, HORIZON)));
  col = mix(col, uHaze, uFog * 0.85);
  gl_FragColor = vec4(col * (1.0 - uStorm * 0.2) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}
`;

const planeFragment = commonGlsl + /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform float uNear, uFar, uSway, uLit, uPorch;

void main() {
  vec2 uv = uPorch > 0.5 ? vUv : toLayer(vUv, uNear);
  // las hojas tiemblan y las copas cabecean; el suelo no se mueve
  float height = smoothstep(0.24, 0.8, uv.y);
  float gust = sin(uTime * (0.9 + uWind) + uv.x * 7.0 + uNear * 9.0) * 0.6 + 0.4;
  vec2 flutter = vec2(noise(uv * 5.0 + vec2(uTime * 0.11, 0.0)), noise(uv * 5.0 + vec2(0.3, uTime * 0.13))) - 0.5;
  uv += (flutter * 0.011 + vec2(gust * 0.006, 0.0)) * (0.12 + uWind) * uSway * height;
  vec4 t = texture2D(uMap, uv);
  float a = t.a;

  // goteo del alero cuando llueve
  float drip = 0.0;
  if (uPorch > 0.5 && uRain > 0.02) {
    float column = floor(vUv.x * uAspect * 45.0);
    float h = hash(vec2(column, 3.0));
    float fall = fract(uTime * (0.35 + h * 0.5) + h * 7.0);
    float y = 0.875 - fall * fall * 0.8;
    float dx = abs(fract(vUv.x * uAspect * 45.0) - 0.5);
    drip = smoothstep(0.1, 0.02, dx) * smoothstep(0.022, 0.0, abs(vUv.y - y - 0.01)) * step(0.55, h) * uRain;
  }
  if (a + drip < 0.004) discard;

  vec3 albedo = a > 0.0 ? t.rgb : vec3(0.0);
  float side = clamp(0.5 + (uv.x - 0.5) * uSunSide * 0.8 + (uv.y - 0.5) * 0.6, 0.0, 1.0);
  vec3 light = mix(uLightShade, uLightLit, mix(side, 0.55, uCover)) * uLit;
  vec3 col = albedo * uTint * light * 1.3;
  col = wetten(col);
  // brillo del agua en madera y hojas
  col += mix(uHorizon, uCloudLit, uCover) * step(0.985, hash(floor(vUv * vec2(uAspect, 1.0) * 320.0))) * uWet * 0.25 * (1.0 - uPorch * 0.8);
  // nieve sobre los bordes superiores (bajo techo no cuaja)
  if (uSnowpack > 0.01 && uPorch < 0.5) {
    float top = 1.0 - texture2D(uMap, uv + vec2(0.0, 0.012)).a;
    float dust = smoothstep(0.55, 0.75, noise(uv * vec2(9.0, 6.0))) * 0.45;
    col = mix(col, mix(uLightShade, uLightLit, 0.8) * vec3(0.9, 0.93, 0.98), clamp(top * 0.9 + dust, 0.0, 0.85) * uSnowpack);
  }
  col = mix(col, uHaze, clamp(uFar * (0.45 + uFog * 0.7) + uFog * (1.0 - uNear) * 0.45, 0.0, 0.96) * (1.0 - uPorch));
  col *= 1.0 - uStorm * 0.25;
  col += vec3(0.2, 0.22, 0.32) * uFlash * (0.8 - uNear * 0.5) * (1.0 - uPorch * 0.6);
  col = mix(col, mix(uHorizon, vec3(0.85, 0.9, 0.97), 0.6), drip * (1.0 - a * 0.3));
  col = vignette(col, vUv);
  gl_FragColor = vec4(col, max(a, drip * 0.8));
}
`;

export function createPorch(
  uniforms: Record<string, THREE.IUniform>,
  defines: Record<string, number>,
  width: number,
): { group: THREE.Group; dispose: () => void } {
  seed = 20261227;
  const w = 1600, h = 900;
  const scale = width / w;
  const geometry = new THREE.PlaneGeometry(2, 2);
  const group = new THREE.Group();
  const made: Array<{ dispose: () => void }> = [geometry];
  const add = (material: THREE.ShaderMaterial, order: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    group.add(mesh);
    made.push(material);
  };
  add(new THREE.ShaderMaterial({ uniforms, defines, vertexShader: screenVertex, fragmentShader: skyFragment, depthTest: false, depthWrite: false }), 0);
  PAINTERS.forEach((paint, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round(h * scale);
    const c = canvas.getContext('2d')!;
    c.scale(scale, scale);
    paint(c, w, h);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.NoColorSpace;
    map.minFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    made.push(map);
    const plane = PLANES[i];
    const porch = i === PAINTERS.length - 1;
    add(new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms, uMap: { value: map }, uNear: { value: plane.near }, uFar: { value: plane.far },
        uSway: { value: plane.sway }, uLit: { value: plane.light }, uPorch: { value: porch ? 1 : 0 },
      },
      defines, vertexShader: screenVertex, fragmentShader: planeFragment, transparent: true, depthTest: false, depthWrite: false,
    }), porch ? 3 : 1 + i * 0.1);
  });
  return { group, dispose: () => made.forEach((m) => m.dispose()) };
}
