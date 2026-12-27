import { PLACES } from './places';
import type { FrameStyle, Quality } from './config';

/** Preferencias de esta pantalla. Lo que falta sigue lo configurado en el servidor. */
export interface Prefs {
  biome?: string;
  place?: string;
  weather?: string;
  hour?: number;
  volume?: number;
  nightLight?: number;
  rain?: number;
  wind?: number;
  birds?: number;
  waves?: number;
  leaves?: number;
  thunder?: number;
  roof?: 'wood' | 'metal';
  lantern?: 'on' | 'off';
  frame?: FrameStyle;
  quality?: Quality;
  film?: 'off';
}

export type Key = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back';

const STORAGE = 'ventana:prefs';
type Option = [value: string | number | undefined, label: string];
const levels = (first: string): Option[] => [[undefined, first], ...[0, 25, 50, 75].map((v): Option => [v, v ? `${v} %` : 'Apagado'])];

const ROWS: Array<{ key: keyof Prefs; label: string; options: Option[] }> = [
  { key: 'biome', label: 'Paisaje', options: [[undefined, 'Automático'], ['dunes', 'Bahía'], ['coast', 'Acantilados'], ['porch', 'Porche y costa'], ['garden', 'Ventana al jardín']] },
  { key: 'place', label: 'Ubicación', options: [[undefined, 'Automática'], ...PLACES.map((p): Option => [p.id, p.name])] },
  { key: 'weather', label: 'Tiempo', options: [[undefined, 'Real'], ['clear', 'Despejado'], ['cloudy', 'Nublado'],
    ['fog', 'Niebla'], ['rain', 'Lluvia'], ['storm', 'Tormenta'], ['snow', 'Nieve']] },
  { key: 'hour', label: 'Hora', options: [[undefined, 'Real'],
    ...Array.from({ length: 24 }, (_, h): Option => [h, `${String(h).padStart(2, '0')}:00`])] },
  { key: 'nightLight', label: 'Brillo de noche', options: [[undefined, '30 %'],
    ...[5, 10, 20, 45, 60, 80, 100].map((v): Option => [v, `${v} %`])] },
  { key: 'volume', label: 'Volumen', options: [[undefined, 'Automático'], ...Array.from({ length: 11 }, (_, i): Option => [i * 10, `${i * 10} %`])] },
  { key: 'rain', label: 'Sonido de lluvia', options: levels('100 %') },
  { key: 'wind', label: 'Sonido de viento', options: levels('100 %') },
  { key: 'birds', label: 'Pájaros', options: levels('100 %') },
  { key: 'waves', label: 'Olas', options: levels('100 %') },
  { key: 'leaves', label: 'Hojas', options: levels('100 %') },
  { key: 'thunder', label: 'Truenos', options: levels('100 %') },
  { key: 'roof', label: 'Tejado del porche', options: [[undefined, 'Madera'], ['metal', 'Chapa']] },
  { key: 'lantern', label: 'Luz de noche', options: [[undefined, 'Automático'], ['on', 'Encendido'], ['off', 'Apagado']] },
  { key: 'frame', label: 'Marco', options: [[undefined, 'Automático'], ['wood', 'Madera'], ['metal', 'Metal'], ['none', 'Sin marco']] },
  { key: 'film', label: 'Filtro de cine', options: [[undefined, 'Sí'], ['off', 'No']] },
  { key: 'quality', label: 'Calidad', options: [[undefined, 'Automática'], ['low', 'Baja'], ['medium', 'Media'], ['high', 'Alta']] },
];

export function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as Record<string, unknown>;
    const prefs: Record<string, unknown> = {};
    // Solo se aceptan valores que el menú sabe mostrar.
    for (const row of ROWS) {
      if (row.options.some(([v]) => v !== undefined && v === saved?.[row.key])) prefs[row.key] = saved[row.key];
    }
    return prefs as Prefs;
  } catch {
    return {};
  }
}

export function createMenu(prefs: Prefs, onChange: (changed?: keyof Prefs) => void) {
  const box = document.createElement('div');
  box.id = 'menu';
  box.hidden = true;
  document.body.append(box);
  const values = prefs as Record<string, unknown>;
  // Se edita un borrador: la escena no cambia (ni se redibuja) hasta pulsar Aplicar.
  let draft: Record<string, unknown> = {};
  const APPLY = ROWS.length, RESET = ROWS.length + 1, CLOSE = ROWS.length + 2;
  let selected = 0;
  let idle = 0;

  const show = (open: boolean) => {
    if (open && box.hidden) draft = { ...values };
    box.hidden = !open;
    document.body.style.cursor = open ? 'default' : '';
    clearTimeout(idle);
    if (open) {
      idle = window.setTimeout(() => show(false), 30_000);
      render();
    }
  };

  const change = (i: number, step: number) => {
    const { key, options } = ROWS[i];
    const at = Math.max(0, options.findIndex(([v]) => v === draft[key]));
    draft[key] = options[(at + step + options.length) % options.length][0];
    if (draft[key] === undefined) delete draft[key];
  };

  const apply = () => {
    const changed = ROWS.map((r) => r.key).filter((k) => values[k] !== draft[k]);
    show(false);
    if (!changed.length) return;
    for (const k of changed) {
      if (draft[k] === undefined) delete values[k];
      else values[k] = draft[k];
    }
    try {
      localStorage.setItem(STORAGE, JSON.stringify(prefs));
    } catch {
      // sin almacenamiento: dura hasta recargar
    }
    // Un fotograma de margen para que el menú desaparezca antes de repintar la escena.
    requestAnimationFrame(() => setTimeout(() => onChange(changed.includes('quality') ? 'quality' : undefined)));
  };

  const activate = (i: number, step = 1) => {
    if (i === APPLY) return apply();
    if (i === CLOSE) return show(false);
    if (i === RESET) draft = {};
    else change(i, step);
    show(true);
  };

  function render(): void {
    const row = (i: number, label: string, value: string) =>
      `<div class="row${i === selected ? ' on' : ''}" data-i="${i}"><span>${label}</span>${value}</div>`;
    box.innerHTML = '<h1>Ventana Virtual</h1>'
      + ROWS.map((r, i) => row(i, r.label, `<b><button data-step="-1">‹</button>${
        (r.options.find(([v]) => v === draft[r.key]) ?? r.options[0])[1]}<button data-step="1">›</button></b>`)).join('')
      + row(APPLY, '<strong>Aplicar</strong>', '') + row(RESET, 'Restablecer todo', '') + row(CLOSE, 'Cancelar', '')
      + '<p>Izquierda y derecha para cambiar, OK para aplicar, Atrás para cancelar.</p>';
    box.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }

  /** Devuelve true si la tecla se ha usado (la app de TV la necesita para "Atrás"). */
  const key = (k: Key): boolean => {
    if (box.hidden) {
      if (k !== 'ok') return false;
      show(true);
      return true;
    }
    if (k === 'back') show(false);
    else if (k === 'ok') {
      // OK aplica desde cualquier ajuste; en Restablecer y Cancelar hace lo que dicen.
      activate(selected < ROWS.length ? APPLY : selected);
    } else if (k === 'left' || k === 'right') {
      if (selected < ROWS.length) activate(selected, k === 'right' ? 1 : -1);
    } else {
      selected = (selected + (k === 'down' ? 1 : -1) + CLOSE + 1) % (CLOSE + 1);
      show(true);
    }
    return true;
  };

  const KEYS: Record<string, Key> = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    Enter: 'ok', ' ': 'ok', Escape: 'back', m: 'ok',
  };
  addEventListener('keydown', (e) => {
    const k = KEYS[e.key];
    if (k && key(k)) e.preventDefault();
  });
  addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('#bar')) return;
    const item = target.closest<HTMLElement>('.row');
    if (item) {
      selected = Number(item.dataset.i);
      activate(selected, Number(target.dataset.step ?? 1));
    } else if (box.hidden) show(true);
    else if (!box.contains(target) && target.isConnected) show(false);
  });

  return { key, isOpen: () => !box.hidden };
}
