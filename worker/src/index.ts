import { serveAsset } from './assets';
import type { Env } from './env';
import { isAuthorized, json } from './http';
import { BadRequest, parseConfig, parseOverride } from './validate';

export { WindowCoordinatorDO } from './coordinator';

const ROUTE = /^\/api\/v1\/window\/([a-z0-9][a-z0-9_-]{0,31})\/(state|override|stream|config)$/;

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > 4096) throw new BadRequest('Cuerpo demasiado grande');
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequest('JSON no válido');
  }
}

async function handleApi(request: Request, env: Env, windowId: string, action: string): Promise<Response> {
  const method = action === 'override' ? 'POST' : action === 'config' ? 'PUT' : 'GET';
  if (request.method !== method) return json({ error: `Usa ${method}` }, 405);
  if ((action === 'override' || action === 'config') && !(await isAuthorized(request, env.ADMIN_TOKEN))) {
    return json({ error: 'No autorizado' }, 401);
  }
  // No crear Durable Objects para identificadores que no existen en D1.
  if (action !== 'config') {
    const exists = await env.DB.prepare('SELECT 1 FROM windows WHERE id = ?').bind(windowId).first();
    if (!exists) return json({ error: 'Ventana no encontrada' }, 404);
  }
  const stub = env.COORDINATOR.get(env.COORDINATOR.idFromName(windowId));

  if (action === 'stream') {
    const url = new URL(request.url);
    url.searchParams.set('windowId', windowId);
    return stub.fetch(new Request(url, request));
  }
  if (action === 'state') return json(await stub.getState(windowId));

  // La validación se hace aquí para que BadRequest no cruce la frontera RPC.
  const body = await readJson(request);
  const result = action === 'override'
    ? await stub.setOverride(windowId, parseOverride(body))
    : await stub.setConfig(windowId, parseConfig(body));
  return json(result, result && 'error' in result ? 400 : 200);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      const m = ROUTE.exec(pathname);
      if (m) return await handleApi(request, env, m[1], m[2]);
      // Ubicación aproximada de quien pregunta (la deduce Cloudflare de la conexión). No se guarda.
      if (pathname === '/api/v1/here' && request.method === 'GET') {
        const { city, latitude, longitude, timezone } = (request.cf ?? {}) as IncomingRequestCfProperties;
        if (!latitude || !longitude) return json({ error: 'Ubicación desconocida' }, 404);
        return json({ city, lat: Number(latitude), lon: Number(longitude), tz: timezone });
      }
      if (pathname.startsWith('/api/')) return json({ error: 'Ruta no encontrada' }, 404);
      if (pathname === '/apk') {
        return Response.redirect('https://github.com/matiormx/ventana-virtual/releases/latest/download/ventana-virtual.apk', 302);
      }
      return await serveAsset(request, env, pathname);
    } catch (err) {
      if (err instanceof BadRequest) return json({ error: err.message }, 400);
      console.error(err);
      return json({ error: 'Error interno' }, 500);
    }
  },

  async scheduled(_controller, env, ctx): Promise<void> {
    const { results } = await env.DB.prepare('SELECT id FROM windows WHERE active = 1 LIMIT 500').all<{ id: string }>();
    ctx.waitUntil(Promise.allSettled(
      results.map((w) => env.COORDINATOR.get(env.COORDINATOR.idFromName(w.id)).refresh(w.id)),
    ));
  },
} satisfies ExportedHandler<Env>;
