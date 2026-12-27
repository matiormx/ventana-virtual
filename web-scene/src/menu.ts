import { locate, PLACES, searchPlaces, type Found, type Place } from './places';
import type { FrameStyle, Quality } from './config';

/** Preferencias de esta pantalla. Lo que falta sigue lo configurado en el servidor. */
export interface Prefs {
  biome?: string;
  place?: string;
  /** Pueblo buscado o ubicación del aparato; se usa cuando place es 'custom'. */
  custom?: Place;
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
    const c = saved?.custom as Place | undefined;
    const custom = c && typeof c.name === 'string' && Number.isFinite(c.lat) && Number.isFinite(c.lon) && typeof c.tz === 'string' ? c : null;
    if (custom) prefs.custom = custom;
    // Solo se aceptan valores que el menú sabe mostrar.
    for (const row of ROWS) {
      if (row.options.some(([v]) => v !== undefined && v === saved?.[row.key])) prefs[row.key] = saved[row.key];
    }
    if (custom && saved.place === 'custom') prefs.place = 'custom';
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
  const SEARCH = ROWS.length + 3, LOCATE = ROWS.length + 4;
  // orden en pantalla: las dos acciones de ubicación van justo debajo de "Ubicación"
  const ORDER = [...ROWS.keys()];
  ORDER.splice(ROWS.findIndex((r) => r.key === 'place') + 1, 0, SEARCH, LOCATE);
  ORDER.push(APPLY, RESET, CLOSE);

  /** La lista de ubicaciones incluye el pueblo buscado, si lo hay. */
  const optionsFor = (i: number): Option[] => {
    const { key, options } = ROWS[i];
    const custom = prefs.custom;
    return key === 'place' && custom ? [options[0], ['custom', custom.name], ...options.slice(1)] : options;
  };

  // --- buscador con teclado en pantalla, manejable con el mando ---
  const LETTERS = ['ABCDEFGHI', 'JKLMNÑOPQ', 'RSTUVWXYZ'].map((r) => [...r]);
  const BOTTOM = ['Espacio', 'Borrar', 'Buscar', 'Volver'];
  let search: { text: string; row: number; col: number; results: Found[]; note: string } | null = null;
  const grid = () => [...LETTERS, BOTTOM, ...(search?.results ?? []).map((r) => [r.name])];
  let selected = 0;
  let idle = 0;

  const show = (open: boolean) => {
    if (open && box.hidden) draft = { ...values };
    box.hidden = !open;
    if (!open) search = null;
    document.body.style.cursor = open ? 'default' : '';
    clearTimeout(idle);
    if (open) {
      idle = window.setTimeout(() => show(false), search ? 120_000 : 30_000);
      render();
    }
  };

  const change = (i: number, step: number) => {
    const { key } = ROWS[i];
    const options = optionsFor(i);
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

  /** Guarda el lugar encontrado y lo aplica al momento. */
  const choose = (found: Found) => {
    const { detail: _detail, ...place } = found;
    prefs.custom = place;
    prefs.place = 'custom';
    try {
      localStorage.setItem(STORAGE, JSON.stringify(prefs));
    } catch {
      // sin almacenamiento: dura hasta recargar
    }
    show(false);
    onChange('place');
  };

  const openSearch = () => {
    search = { text: '', row: 0, col: 0, results: [], note: 'Escribe el nombre del pueblo y pulsa Buscar.' };
    show(true);
  };

  const run = async () => {
    const s = search;
    if (!s || s.text.trim().length < 2) return;
    s.note = 'Buscando…';
    show(true);
    try {
      s.results = await searchPlaces(s.text.trim());
      s.note = s.results.length ? 'Elige uno de la lista.' : 'No hay ninguno con ese nombre.';
      if (s.results.length) [s.row, s.col] = [LETTERS.length + 1, 0];
    } catch {
      s.note = 'No se ha podido buscar. Comprueba la conexión.';
    }
    if (search === s) show(true);
  };

  const useLocation = async () => {
    search = { text: '', row: 0, col: 0, results: [], note: 'Buscando tu ubicación…' };
    const s = search;
    show(true);
    const found = await locate();
    if (search !== s) return;
    s.results = found ? [found] : [];
    s.note = found ? 'Pulsa OK para usarla. Si no es tu pueblo, escríbelo arriba.' : 'No se ha podido saber. Escribe el nombre del pueblo.';
    if (found) [s.row, s.col] = [LETTERS.length + 1, 0];
    show(true);
  };

  const type = (value: string) => {
    if (!search) return;
    if (value === 'Volver') search = null;
    else if (value === 'Buscar') return void run();
    else if (value === 'Borrar') search.text = search.text.slice(0, -1);
    else if (search.text.length < 30) search.text += value === 'Espacio' ? ' ' : value;
    show(true);
  };

  const press = () => {
    if (!search) return;
    const found = search.results[search.row - LETTERS.length - 1];
    if (found) choose(found);
    else type(grid()[search.row][search.col]);
  };

  const moveSearch = (k: Key) => {
    const s = search!;
    const rows = grid();
    if (k === 'up' || k === 'down') s.row = (s.row + (k === 'down' ? 1 : -1) + rows.length) % rows.length;
    s.col = Math.min(s.col, rows[s.row].length - 1);
    if (k === 'left' || k === 'right') s.col = (s.col + (k === 'right' ? 1 : -1) + rows[s.row].length) % rows[s.row].length;
    show(true);
  };

  const activate = (i: number, step = 1) => {
    if (i === SEARCH) return openSearch();
    if (i === LOCATE) return void useLocation();
    if (i === APPLY) return apply();
    if (i === CLOSE) return show(false);
    if (i === RESET) draft = {};
    else change(i, step);
    show(true);
  };

  const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

  function renderSearch(s: NonNullable<typeof search>): void {
    const rows = grid();
    const button = (r: number, c: number, label: string) =>
      `<button class="k${r === s.row && c === s.col ? ' on' : ''}" data-r="${r}" data-c="${c}">${label}</button>`;
    box.innerHTML = '<h1>Buscar pueblo</h1>'
      + `<div class="query">${escape(s.text) || '&nbsp;'}▏</div>`
      + rows.slice(0, LETTERS.length + 1).map((keys, r) => `<div class="keys">${keys.map((k, c) => button(r, c, k)).join('')}</div>`).join('')
      + s.results.map((f, i) => {
        const r = LETTERS.length + 1 + i;
        return `<div class="row${r === s.row ? ' on' : ''}" data-r="${r}" data-c="0"><span>${escape(f.name)}</span><small>${escape(f.detail)}</small></div>`;
      }).join('')
      + `<p>${s.note}</p>`;
    box.querySelector('.row.on')?.scrollIntoView({ block: 'nearest' });
  }

  function render(): void {
    if (search) return renderSearch(search);
    const row = (i: number, label: string, value: string) =>
      `<div class="row${i === selected ? ' on' : ''}" data-i="${i}"><span>${label}</span>${value}</div>`;
    box.innerHTML = '<h1>Ventana Virtual</h1>'
      + ORDER.map((i) => {
        if (i === APPLY) return row(i, '<strong>Aplicar</strong>', '');
        if (i === RESET) return row(i, 'Restablecer todo', '');
        if (i === CLOSE) return row(i, 'Cancelar', '');
        if (i === SEARCH) return row(i, 'Buscar pueblo…', '');
        if (i === LOCATE) return row(i, 'Usar mi ubicación', '');
        const options = optionsFor(i);
        const [, label] = options.find(([v]) => v === draft[ROWS[i].key]) ?? options[0];
        return row(i, ROWS[i].label, `<b><button data-step="-1">‹</button>${escape(label)}<button data-step="1">›</button></b>`);
      }).join('')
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
    if (search) {
      if (k === 'back') type('Volver');
      else if (k === 'ok') press();
      else moveSearch(k);
    } else if (k === 'back') show(false);
    else if (k === 'ok') {
      // OK aplica desde cualquier ajuste; en Restablecer y Cancelar hace lo que dicen.
      activate(selected < ROWS.length ? APPLY : selected);
    } else if (k === 'left' || k === 'right') {
      if (selected < ROWS.length) activate(selected, k === 'right' ? 1 : -1);
    } else {
      selected = ORDER[(ORDER.indexOf(selected) + (k === 'down' ? 1 : -1) + ORDER.length) % ORDER.length];
      show(true);
    }
    return true;
  };

  const KEYS: Record<string, Key> = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    Enter: 'ok', ' ': 'ok', Escape: 'back', m: 'ok',
  };
  addEventListener('keydown', (e) => {
    // con un teclado de verdad se escribe directamente
    if (search && !e.ctrlKey && !e.metaKey && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter')) {
      e.preventDefault();
      if (e.key === 'Backspace') type('Borrar');
      else if (e.key !== 'Enter') type(e.key === ' ' ? 'Espacio' : e.key.toUpperCase());
      else if (search.row > LETTERS.length) press();
      else void run();
      return;
    }
    const k = KEYS[e.key];
    if (k && key(k)) e.preventDefault();
  });
  addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('#bar')) return;
    const item = target.closest<HTMLElement>('.row, .k');
    if (item && search) {
      [search.row, search.col] = [Number(item.dataset.r), Number(item.dataset.c)];
      press();
    } else if (item) {
      selected = Number(item.dataset.i);
      activate(selected, Number(target.dataset.step ?? 1));
    } else if (box.hidden) show(true);
    else if (!box.contains(target) && target.isConnected) show(false);
  });

  return { key, isOpen: () => !box.hidden };
}
