import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';

await build({ entryPoints: ['test/core.test.ts'], bundle: true, platform: 'node', format: 'esm', outfile: '.test-dist/core.test.mjs' });
const r = spawnSync(process.execPath, ['--test', '.test-dist/core.test.mjs'], { stdio: 'inherit' });
process.exit(r.status ?? 1);
