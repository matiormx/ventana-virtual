import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { makeAudio } from './scripts/make-audio.mjs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/audio', { recursive: true });
makeAudio('dist/audio');
for (const f of readdirSync('assets/birds').filter((n) => n.endsWith('.mp3'))) copyFileSync(`assets/birds/${f}`, `dist/audio/${f}`);

const result = await build({
  entryPoints: ['src/main.ts'], bundle: true, minify: true, format: 'iife',
  target: ['chrome87'], entryNames: 'app-[hash]', outdir: 'dist', metafile: true,
});
const js = basename(Object.keys(result.metafile.outputs)[0]);
const html = readFileSync('src/index.html', 'utf8').replace('__APP_JS__', js);
writeFileSync('dist/index.html', html);

const files = ['/', `/${js}`, ...readdirSync('dist/audio').map((f) => `/audio/${f}`)];
const hash = createHash('sha256').update(html);
for (const f of files.slice(1)) hash.update(readFileSync(`dist${f}`));
const sw = readFileSync('src/sw.js', 'utf8')
  .replace('__VERSION__', hash.digest('hex').slice(0, 12))
  .replace('__FILES__', JSON.stringify(files));
writeFileSync('dist/sw.js', sw);
// Visor autocontenido: se abre con doble clic, sin servidor (script y sonidos incrustados).
const audio = Object.fromEntries(readdirSync('dist/audio').map((f) =>
  [f, `data:audio/${f.endsWith('.mp3') ? 'mpeg' : 'wav'};base64,${readFileSync(`dist/audio/${f}`).toString('base64')}`]));
const code = readFileSync(`dist/${js}`, 'utf8').replaceAll('</script', '<\\/script');
const inline = `<script>window.VENTANA_PREVIEW=true;window.VENTANA_AUDIO=${JSON.stringify(audio)}</script>\n<script>${code}</script>`;
writeFileSync('preview.html', readFileSync('src/index.html', 'utf8')
  .replace('<script src="/__APP_JS__"></script>', () => inline));
console.log('Escena compilada:', js, '· visor: web-scene/preview.html');
