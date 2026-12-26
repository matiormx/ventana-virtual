// Pistas ambiente sintetizadas por código (deterministas), sin ficheros externos.
import { writeFileSync } from 'node:fs';

const SR = 22050;
let seed = 1234;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = () => rnd() * 2 - 1;

function wav(path, samples) {
  let peak = 1e-6;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => b.writeInt16LE(Math.round((s / peak) * 0.7 * 32767), 44 + i * 2));
  writeFileSync(path, b);
}

/** Funde la cola sobre el inicio para que el bucle no haga "clic". */
function loop(seconds, gen) {
  const n = SR * seconds, fade = SR;
  const raw = new Float64Array(n + fade);
  for (let i = 0; i < raw.length; i++) raw[i] = gen(i / SR, i);
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const k = (i / fade) * Math.PI / 2;
    out[i] = raw[i] * Math.sin(k) + raw[n + i] * Math.cos(k);
  }
  return out;
}

function events(total, count, render) {
  const buf = new Float64Array(total);
  for (let e = 0; e < count; e++) render(buf, Math.floor(rnd() * total));
  return buf;
}

export function makeAudio(dir) {
  seed = 1234;
  const len = SR * 13;

  let lp = 0;
  const drops = events(len, 900, (b, s) => {
    const a = 0.2 + rnd() * 0.5;
    for (let i = 0; i < 150 && s + i < b.length; i++) b[s + i] += noise() * a * Math.exp(-i / 25);
  });
  wav(`${dir}/rain.wav`, loop(12, (_t, i) => { lp += (noise() - lp) * 0.35; return lp * 0.6 + drops[i] * 0.35; }));

  let w1 = 0, w2 = 0;
  wav(`${dir}/wind.wav`, loop(12, (t) => {
    const k = 0.025 + 0.02 * (1 + Math.sin((t * Math.PI * 2) / 6));
    w1 += (noise() - w1) * k; w2 += (w1 - w2) * k;
    return w2 * (0.7 + 0.3 * Math.sin((t * Math.PI * 2) / 4));
  }));

  const birds = events(len, 14, (b, s) => {
    const f = 2200 + rnd() * 2200, notes = 2 + Math.floor(rnd() * 4), amp = 0.15 + rnd() * 0.4;
    for (let n = 0; n < notes; n++) {
      let ph = 0;
      const start = s + Math.floor(n * SR * 0.13), dur = Math.floor(SR * 0.08);
      for (let i = 0; i < dur && start + i < b.length; i++) {
        ph += (2 * Math.PI * (f + (i / dur) * 700)) / SR;
        b[start + i] += Math.sin(ph) * amp * Math.sin((Math.PI * i) / dur);
      }
    }
  });
  let d = 0;
  wav(`${dir}/day.wav`, loop(12, (_t, i) => { d += (noise() - d) * 0.08; return birds[i] + d * 0.08; }));

  wav(`${dir}/night.wav`, loop(12, (t) => {
    const chirp = (rate, f, offset) => {
      const p = (t * rate + offset) % 1;
      return p < 0.4 ? Math.sin(2 * Math.PI * f * t) * Math.max(0, Math.sin(p * 2 * Math.PI * 8)) : 0;
    };
    return chirp(1.5, 4300, 0) * 0.5 + chirp(1.25, 3900, 0.45) * 0.3 + noise() * 0.015;
  }));

  let t1 = 0, t2 = 0;
  const thunder = new Float64Array(SR * 5);
  for (let i = 0; i < thunder.length; i++) {
    const t = i / SR;
    t1 += (noise() - t1) * 0.03; t2 += (t1 - t2) * 0.03;
    thunder[i] = t2 * Math.min(1, t * 8) * Math.exp(-t * 0.9) * (0.7 + 0.3 * Math.sin(t * 17));
  }
  wav(`${dir}/thunder.wav`, thunder);
}
