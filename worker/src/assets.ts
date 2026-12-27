import type { Env } from './env';

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json', wav: 'audio/wav',
  ogg: 'audio/ogg', mp3: 'audio/mpeg', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml',
};

export function cacheControl(key: string): string {
  if (key === 'index.html' || key === 'sw.js') return 'no-cache';
  if (/-[A-Z0-9]{8}\.(js|css)$/.test(key)) return 'public, max-age=31536000, immutable';
  return 'public, max-age=86400';
}

export async function serveAsset(request: Request, env: Env, pathname: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método no permitido', { status: 405 });
  const key = pathname === '/' ? 'index.html' : pathname.slice(1);
  const object = await env.ASSETS_BUCKET.get(key, { onlyIf: request.headers });
  if (!object) {
    return new Response(key === 'index.html' ? 'Falta subir la escena a R2 (npm run assets:remote)' : 'No encontrado', { status: 404 });
  }
  const ext = key.slice(key.lastIndexOf('.') + 1);
  const headers = new Headers({
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': cacheControl(key),
    etag: object.httpEtag,
    'x-content-type-options': 'nosniff',
  });
  if (!('body' in object)) return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : object.body, { headers });
}
