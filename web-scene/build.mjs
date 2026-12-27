import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/audio', { recursive: true });
const photos = ['porch', 'garden'].flatMap((folder) => {
  mkdirSync(`dist/${folder}`, { recursive: true });
  return readdirSync(`assets/${folder}`).filter((n) => /\.(jpg|png)$/.test(n)).map((n) => `${folder}/${n}`);
});
for (const f of photos) copyFileSync(`assets/${f}`, `dist/${f}`);
for (const f of readdirSync('assets/sounds').filter((n) => n.endsWith('.mp3'))) copyFileSync(`assets/sounds/${f}`, `dist/audio/${f}`);

const result = await build({
  entryPoints: ['src/main.ts'], bundle: true, minify: true, format: 'iife',
  target: ['chrome87'], entryNames: 'app-[hash]', outdir: 'dist', metafile: true,
});
const js = basename(Object.keys(result.metafile.outputs)[0]);
const html = readFileSync('src/index.html', 'utf8').replace('__APP_JS__', js);
writeFileSync('dist/index.html', html);

const files = ['/', `/${js}`, ...readdirSync('dist/audio').map((f) => `/audio/${f}`), ...photos.map((f) => `/${f}`)];
const hash = createHash('sha256').update(html);
for (const f of files.slice(1)) hash.update(readFileSync(`dist${f}`));
const sw = readFileSync('src/sw.js', 'utf8')
  .replace('__VERSION__', hash.digest('hex').slice(0, 12))
  .replace('__FILES__', JSON.stringify(files));
writeFileSync('dist/sw.js', sw);
// Visor autocontenido: se abre con doble clic, sin servidor (script y sonidos incrustados).
const audio = Object.fromEntries(readdirSync('dist/audio').map((f) =>
  [f.replace('.mp3', ''), `data:audio/mpeg;base64,${readFileSync(`dist/audio/${f}`).toString('base64')}`]));
const images = Object.fromEntries(photos.map((f) =>
  [f, `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(`assets/${f}`).toString('base64')}`]));
const code = readFileSync(`dist/${js}`, 'utf8').replaceAll('</script', '<\\/script');
const inline = `<script>window.VENTANA_PREVIEW=true;window.VENTANA_AUDIO=${JSON.stringify(audio)};window.VENTANA_IMAGES=${JSON.stringify(images)}</script>\n<script>${code}</script>`;
writeFileSync('preview.html', readFileSync('src/index.html', 'utf8')
  .replace('<script src="/__APP_JS__"></script>', () => inline));
console.log('Escena compilada:', js, '· visor: web-scene/preview.html');
