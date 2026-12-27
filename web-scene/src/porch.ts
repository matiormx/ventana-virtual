/**
 * Porche con pérgola frente a la costa. Cada plano se pinta una vez en un lienzo con masas suaves
 * (semilla fija) y el shader le pone la luz de la hora, la niebla, la lluvia, la nieve y el farol.
 * Las coordenadas de pintado son las de una vista de 884×504 con origen en (233, 128).
 */
import * as THREE from 'three';
import { commonGlsl } from './shaders/common';
import { skyGlsl } from './shaders/sky';
import { screenVertex } from './shaders/land';

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];
const VIEW = { x: 233, y: 128, w: 884, h: 504 };

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a: number, b: number) => a + rnd() * (b - a);
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(0)}% / ${a})`;

function poly(c: Ctx, points: Point[], fill: string | CanvasGradient): void {
  c.fillStyle = fill;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}

function vertical(c: Ctx, y0: number, y1: number, ...stops: string[]): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

/** Ladera: línea suave por los puntos de la cresta, cerrada por abajo. */
function hill(c: Ctx, crest: Point[], bottom: number, fill: string | CanvasGradient): void {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(crest[0][0], bottom);
  c.lineTo(crest[0][0], crest[0][1]);
  for (let i = 1; i < crest.length - 1; i++) {
    const [x, y] = crest[i], [nx, ny] = crest[i + 1];
    c.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  const last = crest[crest.length - 1];
  c.lineTo(last[0], last[1]);
  c.lineTo(last[0], bottom);
  c.fill();
}

/** Altura de la cresta en x (interpolación lineal). */
function crestAt(crest: Point[], x: number): number {
  for (let i = 1; i < crest.length; i++) {
    const [x0, y0] = crest[i - 1], [x1, y1] = crest[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return crest[crest.length - 1][1];
}

/** Masa redondeada con volumen: luz arriba a la derecha, sombra abajo. */
function mass(c: Ctx, x: number, y: number, rx: number, ry: number, hue: number, sat: number, light: number): void {
  const g = c.createRadialGradient(x + rx * 0.25, y - ry * 0.45, 0, x, y, Math.max(rx, ry) * 1.15);
  g.addColorStop(0, hsl(hue - 8, sat, light + 9));
  g.addColorStop(0.55, hsl(hue, sat, light));
  g.addColorStop(1, hsl(hue + 10, sat, light - 7));
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

/** Arbusto: varias masas solapadas. */
function bush(c: Ctx, x: number, y: number, r: number, hue: number, light: number): void {
  for (let i = 0; i < 9; i++) {
    const s = between(0.35, 0.65) * r;
    mass(c, x + between(-r, r) * 0.8, y + between(-0.35, 0.35) * r, s, s * between(0.7, 0.95),
      hue + between(-9, 9), between(24, 36), light + between(-4, 5));
  }
}

/** Pino costero: pisos de ramas como una sola silueta ondulada, con el lado del sol más claro. */
function pine(c: Ctx, x: number, base: number, height: number, hue: number, light: number): void {
  const tiers = 7 + Math.floor(rnd() * 3), half = height * between(0.17, 0.23);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = base - height * (0.1 + t * 0.78), w = half * (1 - t * 0.82), drop = (height / tiers) * 0.95;
    const g = c.createLinearGradient(x - w, 0, x + w, 0);
    g.addColorStop(0, hsl(hue + 8, 26, light - 6));
    g.addColorStop(1, hsl(hue - 6, 30, light + 6));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x, y - drop * 1.7);
    c.quadraticCurveTo(x + w * 0.35, y - drop * 0.3, x + w * between(0.85, 1.1), y + drop * between(0.1, 0.35));
    c.quadraticCurveTo(x + w * 0.4, y - drop * 0.05, x, y + drop * 0.3);
    c.quadraticCurveTo(x - w * 0.4, y - drop * 0.05, x - w * between(0.85, 1.1), y + drop * between(0.1, 0.35));
    c.quadraticCurveTo(x - w * 0.35, y - drop * 0.3, x, y - drop * 1.7);
    c.fill();
  }
}

/** Grupo de pinos sobre una cresta. */
function grove(c: Ctx, crest: Point[], from: number, to: number, count: number, height: number, hue: number, light: number): void {
  for (let i = 0; i < count; i++) {
    const x = from + (to - from) * ((i + between(0.1, 0.9)) / count);
    pine(c, x, crestAt(crest, x) + between(2, height * 0.7), height * between(0.55, 1.2), hue, light + between(-3, 3));
  }
}

// ------------------------------------------------------------------ paisaje

/** Sierras lejanas y cabos, casi disueltos en la bruma. */
function paintFar(c: Ctx): void {
  hill(c, [[225, 292], [285, 297], [345, 326], [395, 338], [450, 312], [500, 322], [560, 316], [625, 334], [690, 350], [760, 355], [825, 366]],
    368, vertical(c, 290, 368, hsl(214, 24, 46), hsl(208, 20, 58)));
  hill(c, [[225, 344], [300, 352], [380, 336], [455, 356], [525, 344], [590, 358], [660, 352], [705, 372], [742, 380], [752, 388]],
    470, vertical(c, 336, 440, hsl(196, 20, 36), hsl(190, 18, 46)));
}

/** Colinas boscosas y el promontorio que entra en el mar. */
function paintMid(c: Ctx): void {
  const cape: Point[] = [[225, 408], [300, 396], [380, 418], [470, 404], [540, 376], [600, 362], [650, 384], [715, 402], [780, 392], [815, 408], [838, 432], [850, 446]];
  hill(c, cape, 560, vertical(c, 362, 500, hsl(78, 26, 37), hsl(105, 24, 26)));
  // cortado claro del cabo y espuma en su pie
  poly(c, [[778, 394], [812, 408], [836, 432], [848, 446], [812, 444], [794, 420]], hsl(30, 30, 50));
  c.strokeStyle = hsl(200, 20, 90, 0.8);
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(792, 446);
  c.quadraticCurveTo(830, 452, 868, 445);
  c.stroke();
  grove(c, cape, 540, 660, 34, 22, 138, 22);
  grove(c, cape, 660, 800, 22, 16, 132, 24);
  grove(c, cape, 225, 520, 48, 24, 140, 23);
  for (let i = 0; i < 70; i++) {
    const x = between(230, 800);
    bush(c, x, crestAt(cape, x) + between(18, 90), between(7, 15), between(95, 130), between(20, 28));
  }
}

/** Bosque cercano bajo el porche. */
function paintNear(c: Ctx): void {
  const ground: Point[] = [[225, 440], [300, 428], [390, 446], [480, 436], [580, 462], [660, 450], [760, 474], [850, 458], [940, 476], [1040, 448], [1125, 455]];
  hill(c, ground, 640, vertical(c, 430, 640, hsl(112, 28, 23), hsl(125, 30, 12)));
  grove(c, ground, 560, 1000, 26, 52, 136, 19);
  for (const [x, base, h] of [[272, 468, 176], [252, 462, 112], [318, 470, 96], [424, 462, 118], [458, 470, 78], [622, 488, 66],
    [868, 492, 98], [902, 486, 72], [1052, 508, 142], [1094, 500, 130], [1022, 500, 82]]) pine(c, x, base, h, 140, 18);
  for (let i = 0; i < 260; i++) {
    const x = between(225, 1125);
    const y = crestAt(ground, x) + between(8, 175);
    bush(c, x, y, between(10, 24), between(88, 130), 16 + (640 - y) * 0.055);
  }
  // flores menudas en los arbustos de la derecha
  for (let i = 0; i < 150; i++) {
    c.fillStyle = hsl(45, 30, 88, between(0.5, 0.9));
    c.beginPath();
    c.arc(between(620, 1115), between(530, 630), between(0.8, 1.8), 0, Math.PI * 2);
    c.fill();
  }
}

// ------------------------------------------------------------------ porche

const wood = (l: number) => hsl(29, 33, l);

/** Viga o poste entre dos puntos, con dos caras y vetas continuas. */
function beam(c: Ctx, a: Point, b: Point, width: number, light: number): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  c.save();
  c.translate(a[0], a[1]);
  c.rotate(Math.atan2(dy, dx));
  const h = width / 2;
  c.fillStyle = vertical(c, -h, h, wood(light + 10), wood(light + 2), wood(light - 8));
  c.fillRect(0, -h, len, width);
  c.fillStyle = hsl(20, 40, light - 13, 0.55);
  c.fillRect(0, h * 0.45, len, h * 0.55);
  for (let i = 0; i < Math.max(3, width / 4); i++) {
    const y = between(-h * 0.85, h * 0.8);
    c.strokeStyle = rnd() < 0.65 ? hsl(18, 40, light - 14, 0.45) : hsl(34, 45, light + 18, 0.3);
    c.lineWidth = between(0.4, 1.3);
    c.beginPath();
    c.moveTo(0, y);
    c.bezierCurveTo(len * 0.3, y + between(-2, 2), len * 0.65, y + between(-2, 2), len, y + between(-1.5, 1.5));
    c.stroke();
  }
  c.restore();
}

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Barandilla en perspectiva: pasamanos, larguero y balaustres. */
function railing(c: Ctx, topA: Point, topB: Point, lowA: Point, lowB: Point, count: number, width: number): void {
  for (let i = 1; i < count; i++) {
    const t = i / count;
    beam(c, lerp(topA, topB, t), lerp(lowA, lowB, t), width * (0.85 + t * 0.3), 33);
  }
  beam(c, [topA[0], topA[1] + 14], [topB[0], topB[1] + 16], width * 0.8, 30);
  beam(c, [lowA[0], lowA[1] - 8], [lowB[0], lowB[1] - 9], width, 28);
  beam(c, topA, topB, width * 1.6, 42);
}

const POSTS: Array<[Point, Point, number]> = [
  [[356, 252], [354, 530], 19], [[537, 228], [537, 578], 32], [[949, 142], [951, 636], 49],
];

function paintRailings(c: Ctx): void {
  railing(c, [228, 440], [346, 433], [228, 548], [346, 527], 8, 6);
  railing(c, [364, 432], [522, 452], [364, 522], [522, 563], 9, 8);
  railing(c, [553, 455], [926, 491], [553, 570], [926, 627], 14, 11);
  railing(c, [972, 494], [1122, 510], [972, 640], [1122, 668], 5, 13);
}

function paintPosts(c: Ctx): void {
  for (const [top, bottom, width] of POSTS) {
    beam(c, top, bottom, width, 34);
    beam(c, [bottom[0] - width * 0.7, bottom[1] - 3], [bottom[0] + width * 0.7, bottom[1] - 3], width * 0.28, 29);
  }
}

/** Trepadora: manchas suaves de follaje siguiendo un tallo. */
function vine(c: Ctx, points: Point[], spread: number): void {
  c.strokeStyle = hsl(75, 25, 22);
  c.lineWidth = 1.6;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
  for (let i = 1; i < points.length; i++) {
    for (let k = 0; k < 22; k++) {
      const [x, y] = lerp(points[i - 1], points[i], k / 22);
      mass(c, x + between(-spread, spread), y + between(-spread, spread) * 0.7, between(3, 7), between(2.5, 5),
        between(80, 118), 34, between(23, 38));
      // alguna flor blanca
      if (rnd() < 0.05) mass(c, x + between(-spread, spread), y + between(-4, 4), 2.6, 2.6, 60, 20, 80);
    }
  }
}

function pot(c: Ctx, x: number, y: number, w: number, h: number): void {
  const g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, hsl(14, 48, 27));
  g.addColorStop(0.65, hsl(18, 52, 48));
  g.addColorStop(1, hsl(16, 45, 35));
  c.fillStyle = hsl(20, 30, 10, 0.4);
  c.beginPath();
  c.ellipse(x, y + h, w * 0.66, h * 0.13, 0, 0, Math.PI * 2);
  c.fill();
  poly(c, [[x - w / 2, y], [x + w / 2, y], [x + w * 0.36, y + h], [x - w * 0.36, y + h]], g);
  c.fillStyle = g;
  c.fillRect(x - w * 0.57, y - 5, w * 1.14, 9);
  bush(c, x, y - w * 0.28, w * 0.55, 112, 27);
}

function lantern(c: Ctx): void {
  c.strokeStyle = hsl(30, 10, 14);
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(505, 236);
  c.lineTo(504, 272);
  c.stroke();
  poly(c, [[488, 284], [504, 270], [520, 284]], hsl(30, 12, 15));
  c.fillStyle = hsl(40, 25, 62, 0.85);
  c.fillRect(492, 285, 24, 37);
  c.strokeStyle = hsl(30, 12, 14);
  c.lineWidth = 2.6;
  c.strokeRect(492, 284, 24, 39);
  c.beginPath();
  c.moveTo(504, 284);
  c.lineTo(504, 323);
  c.stroke();
  c.fillStyle = hsl(30, 12, 13);
  c.fillRect(489, 322, 30, 6);
}

const DECK: Point[] = [[228, 548], [354, 527], [537, 568], [700, 600], [930, 627], [1122, 668], [228, 668]];

function paintPorch(c: Ctx): void {
  // tarima: tablas en perspectiva
  c.save();
  poly(c, DECK, vertical(c, 530, 632, wood(37), wood(46)));
  c.clip();
  for (let i = -6; i < 30; i++) {
    const x = 228 + i * 34;
    beam(c, [x, 640], [x + 250, 505], 1.6, 24);
    for (let k = 0; k < 2; k++) {
      c.strokeStyle = hsl(30, 45, 58, 0.25);
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(x + between(8, 28), 640);
      c.lineTo(x + between(250, 280), 505);
      c.stroke();
    }
  }
  c.restore();

  paintRailings(c);
  paintPosts(c);

  // techo: entablado y pares
  const ceiling: Point[] = [[228, 122], [1122, 122], [1122, 128], [940, 150], [400, 240], [228, 232]];
  c.save();
  poly(c, ceiling, vertical(c, 128, 240, wood(20), wood(28)));
  c.clip();
  for (let i = -8; i < 26; i++) beam(c, [228 + i * 42, 122], [228 + i * 42 + 330, 252], 1.4, 17);
  c.restore();
  for (const [a, b, w] of [[[228, 186], [352, 236], 11], [[228, 140], [452, 230], 13], [[298, 122], [566, 212], 14],
    [[402, 122], [690, 192], 15], [[522, 122], [785, 176], 15], [[650, 122], [872, 162], 16], [[800, 122], [975, 144], 16]] as Array<[Point, Point, number]>) {
    beam(c, a, b, w, 28);
    beam(c, b, [b[0] + 26, b[1] + 10], w * 0.85, 24);
  }
  beam(c, [228, 241], [404, 252], 19, 30);
  beam(c, [396, 249], [1124, 124], 27, 34);

  // jabalcones
  const braces: Array<[Point, Point, number]> = [
    [[349, 322], [303, 254], 9], [[364, 318], [402, 254], 9], [[524, 292], [483, 238], 13], [[550, 296], [599, 219], 13],
    [[930, 238], [842, 170], 19], [[968, 236], [1064, 138], 19],
  ];
  for (const [a, b, w] of braces) beam(c, a, b, w, 32);

  vine(c, [[262, 240], [300, 252], [338, 244], [380, 250], [420, 236]], 9);
  vine(c, [[308, 268], [345, 300], [358, 345], [350, 395], [362, 440]], 8);
  vine(c, [[532, 300], [548, 360], [530, 425], [542, 500], [530, 560]], 10);
  vine(c, [[918, 298], [930, 350], [912, 410], [940, 455], [925, 530], [935, 600]], 11);
  vine(c, [[976, 305], [992, 345], [970, 380], [985, 440]], 9);
  vine(c, [[364, 436], [430, 446], [500, 462]], 7);
  vine(c, [[760, 484], [840, 482], [915, 494], [975, 500], [1010, 498]], 8);

  lantern(c);
  pot(c, 335, 508, 44, 36);
  pot(c, 489, 552, 46, 40);
}

/** Máscara: rojo = lo que proyecta sombra, verde = tarima que la recibe. */
function paintMask(c: Ctx): void {
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#000';
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.restore();
  poly(c, DECK, '#00ff00');
  const shapes = document.createElement('canvas');
  shapes.width = c.canvas.width;
  shapes.height = c.canvas.height;
  const s = shapes.getContext('2d')!;
  s.setTransform(c.getTransform());
  paintRailings(s);
  paintPosts(s);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#ff0000';
  s.fillRect(0, 0, 2000, 1000);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'lighter';
  c.filter = 'blur(3px)';
  c.drawImage(shapes, 0, 0);
  c.restore();
}

// ------------------------------------------------------------------ shaders

/** Horizonte del mar (v) y centro del farol (u, v). */
const SEA = '0.528';
const LAMP = 'vec2(0.307, 0.651)';

const backgroundFragment = commonGlsl + skyGlsl + /* glsl */ `
varying vec2 vUv;
const float SEA = ${SEA};
void main() {
  vec2 p = toLayer(vUv, 0.0);
  float shift = SEA - HORIZON;
  vec3 col;
  if (p.y >= SEA) {
    col = sky(vec2(p.x, p.y - shift));
    col = mix(col, uHaze, max(uFog * 0.85, exp(-(p.y - SEA) / 0.035) * 0.45));
  } else {
    float depth = (SEA - p.y) / SEA;
    float persp = 1.0 / (depth + 0.045);
    float waves = noise(vec2(p.x * uAspect * persp * 0.07 + uTime * 0.005, persp * 0.36 - uTime * 0.016));
    float ripple = noise(vec2(p.x * uAspect * persp * 0.2 - uTime * 0.01, persp * 0.9 - uTime * 0.03));
    float swell = (waves - 0.5) * (0.5 + uWind) + (ripple - 0.5) * 0.4;
    vec3 reflected = skyGradient(vec2(p.x + swell * 0.02, HORIZON + depth * 0.45 + 0.03 + swell * 0.03));
    vec3 deep = vec3(0.12, 0.33, 0.45) * (uLightLit * 0.7 + uLightShade * 0.3);
    col = mix(reflected * 0.95, deep, smoothstep(0.0, 0.55, depth) * 0.75);
    float glint = exp(-pow((p.x - uSunPos.x) * uAspect / (0.03 + depth * 0.4), 2.0)) * smoothstep(0.5, 0.82, waves * 0.55 + ripple * 0.45);
    col += mix(uSun, vec3(1.0), 0.2) * glint * uSunUp * (1.0 - uCover) * 0.75;
    col += vec3(0.4, 0.48, 0.66) * glint * uNight * (1.0 - uCover) * 0.3;
    col = mix(col, uCloudShade, uCover * 0.4);
    col = mix(col, uHaze, max(exp(-depth * 14.0) * 0.7, uFog * 0.8));
  }
  col = col * (1.0 - uStorm * 0.2) + vec3(0.2, 0.22, 0.32) * uFlash * 0.3;
  gl_FragColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}
`;

const landFragment = commonGlsl + /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap;
uniform float uNear, uFar, uSway, uMist, uMistY;

void main() {
  vec2 uv = toLayer(vUv, uNear);
  float bend = sin(uTime * (0.8 + uWind * 1.6) + uv.x * 19.0 + uv.y * 7.0) * 0.6 + 0.4;
  uv.x += bend * uWind * uSway * 0.0035;
  vec4 t = texture2D(uMap, uv);

  // bancos de niebla baja que se desplazan despacio
  float drift = noise(vec2(uv.x * 0.9 + uTime * 0.0045 * (1.0 + uNear), uv.y * 2.4 + uNear));
  float band = exp(-pow((uv.y - uMistY + (drift - 0.5) * 0.09) / 0.05, 2.0));
  float mist = band * smoothstep(0.35, 0.75, drift) * clamp(uMist + uFog * 0.6, 0.0, 0.9) * (1.0 - uStorm * 0.4);
  float alpha = max(t.a, mist * 0.85);
  if (alpha < 0.004) discard;

  float side = clamp(0.5 + (uv.x - 0.5) * uSunSide + (uv.y - 0.35) * 0.7, 0.0, 1.0);
  vec3 light = mix(uLightShade, uLightLit, mix(side, 0.5, uCover));
  vec3 col = wetten(t.rgb * uTint * light * 1.28);
  float low = uSunUp * (1.0 - smoothstep(0.03, 0.25, uSunPos.y - HORIZON));
  col += uSun * exp(-abs(uv.x - uSunPos.x) * 2.6) * low * (1.0 - uCover) * 0.1;
  if (uSnowpack > 0.01) {
    float top = 1.0 - texture2D(uMap, uv + vec2(0.0, 0.014)).a;
    col = mix(col, mix(uLightShade, uLightLit, 0.8) * vec3(0.9, 0.93, 0.98),
      clamp(top + smoothstep(0.5, 0.8, drift) * 0.45, 0.0, 0.85) * uSnowpack);
  }
  col = mix(col, uHaze, clamp(uFar * (0.6 + uFog * 0.5) + uFog * (1.0 - uNear) * 0.6, 0.0, 0.97));
  vec3 mistColor = mix(uHaze, uCloudLit, 0.45);
  col = mix(mistColor, col, clamp(t.a * (1.0 - mist) / alpha, 0.0, 1.0));
  col = col * (1.0 - uStorm * 0.25) + vec3(0.2, 0.22, 0.32) * uFlash * (0.8 - uNear * 0.5);
  gl_FragColor = vec4(col, alpha);
}
`;

const porchFragment = commonGlsl + /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap, uMask;
const vec2 LAMP = ${LAMP};

void main() {
  vec2 uv = vUv;
  vec4 t = texture2D(uMap, uv);
  vec2 mask = texture2D(uMask, uv).rg;
  float elevation = (uSunPos.y - 0.47) / 0.0095;
  // el farol se enciende al caer la tarde (o con tormenta)
  float lamp = clamp(max(1.0 - smoothstep(1.0, 7.0, elevation), uStorm * 0.7), 0.0, 1.0);
  vec2 d = (uv - LAMP) * vec2(uAspect, 1.0);
  float flicker = 0.96 + 0.04 * sin(uTime * 7.0) * sin(uTime * 2.3);
  vec3 warm = vec3(1.0, 0.64, 0.28) * lamp * flicker;

  // goteo desde la viga delantera
  float drip = 0.0;
  if (uRain > 0.02 && uv.x > 0.19) {
    float column = uv.x * uAspect * 40.0;
    float h = hash(vec2(floor(column), 3.0));
    float eave = mix(0.76, 1.0, clamp((uv.x - 0.19) / 0.81, 0.0, 1.0)) - 0.035;
    float fall = fract(uTime * (0.4 + h * 0.5) + h * 7.0);
    float y = eave - fall * fall * 0.55;
    drip = smoothstep(0.09, 0.02, abs(fract(column) - 0.5)) * smoothstep(0.018, 0.0, abs(uv.y - y)) * step(0.5, h) * uRain;
  }

  float halo = exp(-length(d) * 11.0) * lamp;
  if (t.a < 0.004) {
    float glow = max(drip * 0.7, halo * 0.35);
    if (glow < 0.004) discard;
    gl_FragColor = vec4(drip > halo * 0.5 ? mix(uHorizon, vec3(0.85, 0.9, 0.97), 0.6) : warm, glow);
    return;
  }

  // luz ambiente bajo techo: el techo recibe menos cielo que la tarima
  float open = mix(1.0, 0.55, smoothstep(0.55, 0.95, uv.y));
  vec3 ambient = mix(uLightShade, uLightLit, 0.42) * open;
  vec3 col = t.rgb * ambient * 1.15;

  // sol en la tarima con la sombra suave de barandilla y postes
  float reach = clamp(0.9 / max(elevation, 3.0), 0.012, 0.13);
  float shade = texture2D(uMask, uv + vec2(uSunSide * reach, reach * 0.55)).r;
  float direct = uSunUp * (1.0 - uCover * 0.95);
  col += t.rgb * mix(uSun, vec3(1.0), 0.25) * mask.g * (1.0 - shade) * direct * 0.55;
  // canto iluminado de la madera por el lado del sol
  float edge = 1.0 - texture2D(uMap, uv + vec2(uSunSide * 0.004, 0.001)).a;
  col += uSun * edge * direct * 0.3;

  // madera envejecida: algo menos saturada, incluso con la luz naranja del ocaso
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))), 0.2);
  col = wetten(col);
  // tarima mojada: refleja el cielo en bandas
  float sheen = mask.g * uWet * (0.18 + 0.3 * smoothstep(0.45, 0.75, noise(vec2(uv.x * 2.0, uv.y * 11.0))));
  col = mix(col, mix(uHorizon, uCloudLit, uCover), sheen);
  col += warm * mask.g * uWet * exp(-pow((uv.x - LAMP.x) * 14.0, 2.0)) * 0.3;
  // nieve en el pasamanos
  float railTop = (1.0 - texture2D(uMap, uv + vec2(0.0, 0.009)).a) * step(uv.y, 0.45);
  col = mix(col, vec3(0.9, 0.93, 0.98) * uLightLit, railTop * uSnowpack * 0.8);

  // luz cálida del farol sobre la madera y brillo del cristal
  col += (t.rgb * 1.6 + 0.04) * warm * (exp(-length(d) * 4.2) * 1.7);
  float glass = step(abs(uv.x - LAMP.x), 0.0125) * step(abs(uv.y - LAMP.y), 0.033) * step(0.45, t.r);
  col = mix(col, vec3(1.0, 0.82, 0.5) * flicker, glass * lamp);
  col += warm * halo * 0.6;

  col += vec3(0.2, 0.22, 0.32) * uFlash * 0.3;
  col = vignette(col, vUv);
  gl_FragColor = vec4(col, t.a);
}
`;

const PLANES = [
  { paint: paintFar, near: 0.05, far: 0.55, sway: 0, mist: 0.35, mistY: 0.50 },
  { paint: paintMid, near: 0.2, far: 0.22, sway: 0.4, mist: 0.75, mistY: 0.43 },
  { paint: paintNear, near: 0.4, far: 0.04, sway: 1, mist: 0.2, mistY: 0.30 },
];

export function createPorch(
  uniforms: Record<string, THREE.IUniform>,
  defines: Record<string, number>,
  width: number,
): { group: THREE.Group; dispose: () => void } {
  seed = 20261227;
  const height = Math.round((width * 9) / 16);
  const geometry = new THREE.PlaneGeometry(2, 2);
  const group = new THREE.Group();
  const made: Array<{ dispose: () => void }> = [geometry];

  const texture = (paint: (c: Ctx) => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext('2d')!;
    const sx = width / VIEW.w, sy = height / VIEW.h;
    c.setTransform(sx, 0, 0, sy, -VIEW.x * sx, -VIEW.y * sy);
    paint(c);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.NoColorSpace;
    map.minFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    made.push(map);
    return map;
  };
  const add = (fragmentShader: string, extra: Record<string, THREE.IUniform>, order: number, transparent: boolean) => {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...extra }, defines, vertexShader: screenVertex, fragmentShader,
      transparent, depthTest: false, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    group.add(mesh);
    made.push(material);
  };

  add(backgroundFragment, {}, 0, false);
  PLANES.forEach((plane, i) => add(landFragment, {
    uMap: { value: texture(plane.paint) }, uNear: { value: plane.near }, uFar: { value: plane.far },
    uSway: { value: plane.sway }, uMist: { value: plane.mist }, uMistY: { value: plane.mistY },
  }, 1 + i * 0.1, true));
  // Orden 3: por delante de la lluvia y la nieve (2), que caen solo fuera del porche.
  add(porchFragment, { uMap: { value: texture(paintPorch) }, uMask: { value: texture(paintMask) } }, 3, true);
  return { group, dispose: () => made.forEach((m) => m.dispose()) };
}
