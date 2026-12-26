// Sube web-scene/dist al bucket R2. index.html y sw.js van al final para que
// nunca apunten a ficheros que todavía no existen.
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = process.argv.includes('--remote') ? '--remote' : '--local';
const root = resolve(fileURLToPath(import.meta.url), '../..');
const dist = resolve(root, '../web-scene/dist');
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const last = (f) => (/(index\.html|sw\.js)$/.test(f) ? 1 : 0);
const wrangler = resolve(root, 'node_modules/wrangler/bin/wrangler.js');

for (const file of walk(dist).sort((a, b) => last(a) - last(b))) {
  const key = relative(dist, file).split('\\').join('/');
  console.log('R2 <-', key);
  execFileSync(process.execPath, [wrangler, 'r2', 'object', 'put', `ventana-virtual-assets/${key}`, '--file', file, target], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
}
