import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { makeAudio } from './scripts/make-audio.mjs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/audio', { recursive: true });
makeAudio('dist/audio');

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
console.log('Escena compilada:', js);
