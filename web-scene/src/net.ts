import type { WindowState } from '../../shared/types';
import { config } from './config';

const base = `/api/v1/window/${config.windowId}`;
const STORAGE = `ventana:${config.windowId}`;

/** Estado remoto: última copia local, WebSocket con reconexión y sondeo de respaldo. */
export function connect(onState: (s: WindowState, live: boolean) => void): void {
  try {
    const saved = localStorage.getItem(STORAGE);
    if (saved) onState(JSON.parse(saved) as WindowState, false);
  } catch {
    // copia corrupta o almacenamiento no disponible
  }

  let newest = 0;
  const accept = (s: WindowState) => {
    if (!s || typeof s.timestamp !== 'number' || s.timestamp <= newest) return;
    newest = s.timestamp;
    // Una respuesta cacheada por el Service Worker no sirve para ajustar el reloj.
    onState(s, Math.abs(Date.now() - s.timestamp) < 12 * 3600_000);
    try {
      localStorage.setItem(STORAGE, JSON.stringify(s));
    } catch {
      // sin almacenamiento
    }
  };

  const poll = async () => {
    try {
      const res = await fetch(`${base}/state`, { cache: 'no-store' });
      if (res.ok) accept((await res.json()) as WindowState);
    } catch {
      // sin red: se sigue con el último estado
    }
  };

  let attempts = 0;
  let socket: WebSocket | null = null;
  let lastMessage = 0;
  const open = () => {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${base}/stream`);
    socket = ws;
    lastMessage = Date.now();
    ws.onopen = () => (attempts = 0);
    ws.onmessage = (ev) => {
      lastMessage = Date.now();
      if (ev.data === 'pong') return;
      try {
        const msg = JSON.parse(String(ev.data)) as { type: string; state: WindowState };
        if (msg.type === 'state') accept(msg.state);
      } catch {
        // mensaje inesperado
      }
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      setTimeout(open, Math.min(60_000, 1000 * 2 ** attempts++) * (0.8 + Math.random() * 0.4));
    };
  };

  setInterval(() => {
    if (!socket) return;
    // Conexión medio abierta (router reiniciado): cerrarla para reconectar.
    if (Date.now() - lastMessage > 90_000) socket.close();
    else if (socket.readyState === WebSocket.OPEN) socket.send('ping');
  }, 30_000);
  setInterval(() => void poll(), 5 * 60_000);
  addEventListener('online', () => void poll());
  void poll();
  open();
}
