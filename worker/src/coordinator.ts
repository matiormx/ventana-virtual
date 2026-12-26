import { DurableObject } from 'cloudflare:workers';
import type { BiomeParams, Weather, WindowState } from '../../shared/types';
import type { Env } from './env';
import { buildState, type ActiveOverride, type WindowConfig } from './state';
import type { ConfigPatch, OverrideRequest } from './validate';
import { CACHE_MS, STALE_MS, coordKey, fetchWeather, presetWeather } from './weather';

const TICK_MS = 60_000;
const CONFIG_TTL_MS = 60_000;
const RETRY_MS = 60_000;

/** Los errores de validación vuelven como valor: no cruzan RPC como excepción. */
export type WriteResult = WindowState | { error: string } | null;

interface CachedWeather { key: string; weather: Weather }
interface Loaded {
  cfg: WindowConfig;
  biomes: Record<string, BiomeParams>;
  override: ActiveOverride | null;
  at: number;
}

export class WindowCoordinatorDO extends DurableObject<Env> {
  private loaded: Loaded | null = null;
  private cached: CachedWeather | null = null;
  private retryAfter = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.cached = (await ctx.storage.get<CachedWeather>('weather')) ?? null;
      this.loaded = (await ctx.storage.get<Loaded>('loaded')) ?? null;
    });
  }

  /** Configuración desde D1; si D1 falla se usa la última copia persistida. */
  private async load(windowId: string, force = false): Promise<Loaded | null> {
    const now = Date.now();
    if (!force && this.loaded && now - this.loaded.at < CONFIG_TTL_MS) return this.loaded;
    try {
      const [win, biomes, ov] = await this.env.DB.batch<Record<string, unknown>>([
        this.env.DB.prepare('SELECT * FROM windows WHERE id = ?').bind(windowId),
        this.env.DB.prepare('SELECT id, params FROM biomes'),
        this.env.DB.prepare('SELECT payload, expires_at, created_at FROM overrides WHERE window_id = ?').bind(windowId),
      ]);
      const w = win.results[0];
      if (!w) {
        this.loaded = null;
        await this.ctx.storage.delete('loaded');
        return null;
      }
      const o = ov.results[0];
      this.loaded = {
        cfg: {
          id: String(w.id), name: String(w.name),
          latitude: Number(w.latitude), longitude: Number(w.longitude),
          timezone: String(w.timezone), bearing: Number(w.bearing),
          biomeId: String(w.biome_id), volume: Number(w.volume), active: Number(w.active) === 1,
        },
        biomes: Object.fromEntries(biomes.results.map((b) => [String(b.id), JSON.parse(String(b.params)) as BiomeParams])),
        override: o ? {
          payload: JSON.parse(String(o.payload)),
          expiresAt: o.expires_at === null ? null : Number(o.expires_at),
          createdAt: Number(o.created_at),
        } : null,
        at: now,
      };
      await this.ctx.storage.put('loaded', this.loaded);
    } catch (err) {
      console.error('D1 no disponible', err);
      if (!this.loaded) throw err;
    }
    return this.loaded;
  }

  private async weather(cfg: WindowConfig): Promise<Weather> {
    const now = Date.now();
    const key = coordKey(cfg.latitude, cfg.longitude);
    const c = this.cached?.key === key ? this.cached.weather : null;
    if (c && now - c.fetchedAt < CACHE_MS) return c;
    if (now >= this.retryAfter) {
      try {
        const weather = await fetchWeather(cfg.latitude, cfg.longitude);
        this.cached = { key, weather };
        await this.ctx.storage.put('weather', this.cached);
        return weather;
      } catch (err) {
        console.warn('Fallo al consultar Open-Meteo', err);
        this.retryAfter = now + RETRY_MS;
      }
    }
    if (c && now - c.fetchedAt < STALE_MS) return { ...c, source: 'stale' };
    return presetWeather('clear', 'fallback', now);
  }

  async getState(windowId: string, force = false): Promise<WindowState | null> {
    const l = await this.load(windowId, force);
    if (!l) return null;
    const weather = await this.weather(l.cfg);
    return buildState(l.cfg, l.biomes, weather, l.override, Date.now());
  }

  private broadcast(state: WindowState): void {
    const msg = JSON.stringify({ type: 'state', state });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        // socket ya cerrado: el runtime lo eliminará
      }
    }
  }

  /** Recalcula y notifica. Lo usan el cron y los cambios manuales. */
  async refresh(windowId: string): Promise<WindowState | null> {
    const state = await this.getState(windowId, true);
    if (state) this.broadcast(state);
    return state;
  }

  async setOverride(windowId: string, req: OverrideRequest): Promise<WriteResult> {
    const l = await this.load(windowId, true);
    if (!l) return null;
    const now = Date.now();
    const db = this.env.DB;
    let write: D1PreparedStatement;
    if (req.mode === 'auto') {
      write = db.prepare('DELETE FROM overrides WHERE window_id = ?').bind(windowId);
    } else {
      if (req.payload.biomeId && !l.biomes[req.payload.biomeId]) return { error: 'biomeId desconocido' };
      const expires = req.ttlMinutes === null ? null : now + req.ttlMinutes * 60_000;
      write = db.prepare(
        'INSERT INTO overrides (window_id, payload, expires_at, created_at) VALUES (?, ?, ?, ?) '
        + 'ON CONFLICT(window_id) DO UPDATE SET payload = excluded.payload, expires_at = excluded.expires_at, created_at = excluded.created_at',
      ).bind(windowId, JSON.stringify(req.payload), expires, now);
    }
    await db.batch([write, this.audit(windowId, `override:${req.mode}`, req, now)]);
    return this.refresh(windowId);
  }

  async setConfig(windowId: string, patch: ConfigPatch): Promise<WriteResult> {
    const l = await this.load(windowId, true);
    if (patch.biomeId) {
      const exists = await this.env.DB.prepare('SELECT 1 FROM biomes WHERE id = ?').bind(patch.biomeId).first();
      if (!exists) return { error: 'biomeId desconocido' };
    }
    const base: WindowConfig = l?.cfg ?? {
      id: windowId, name: windowId, latitude: NaN, longitude: NaN, timezone: 'UTC',
      bearing: 180, biomeId: 'dunes', volume: 0.4, active: true,
    };
    const c = { ...base, ...patch };
    if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) {
      return { error: 'Una ventana nueva necesita latitude y longitude' };
    }
    const now = Date.now();
    await this.env.DB.batch([
      this.env.DB.prepare(
        'INSERT INTO windows (id, name, latitude, longitude, timezone, bearing, biome_id, volume, active) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, '
        + 'latitude = excluded.latitude, longitude = excluded.longitude, timezone = excluded.timezone, '
        + 'bearing = excluded.bearing, biome_id = excluded.biome_id, volume = excluded.volume, '
        + 'active = excluded.active, updated_at = unixepoch()',
      ).bind(windowId, c.name, c.latitude, c.longitude, c.timezone, c.bearing, c.biomeId, c.volume, c.active ? 1 : 0),
      this.audit(windowId, 'config', patch, now),
    ]);
    this.retryAfter = 0;
    return this.refresh(windowId);
  }

  private audit(windowId: string, action: string, detail: unknown, now: number): D1PreparedStatement {
    return this.env.DB.prepare('INSERT INTO audit_events (window_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
      .bind(windowId, action, JSON.stringify(detail), now);
  }

  async fetch(request: Request): Promise<Response> {
    const windowId = new URL(request.url).searchParams.get('windowId') ?? '';
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Se esperaba WebSocket', { status: 426 });
    }
    const state = await this.getState(windowId);
    if (!state) return new Response('Ventana no encontrada', { status: 404 });
    if (this.ctx.getWebSockets().length >= 32) return new Response('Demasiadas conexiones', { status: 429 });

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ windowId });
    server.send(JSON.stringify({ type: 'state', state }));
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Tick por minuto solo mientras haya TVs conectadas. */
  async alarm(): Promise<void> {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;
    await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
    const { windowId } = sockets[0].deserializeAttachment() as { windowId: string };
    const state = await this.getState(windowId);
    if (state) this.broadcast(state);
  }

  async webSocketMessage(): Promise<void> {
    // El canal es de solo lectura; 'ping' se responde automáticamente.
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // ya estaba cerrado
    }
  }
}
