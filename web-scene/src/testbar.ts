/** Barra de pruebas en vivo. Se muestra u oculta con H; no cambia nada hasta que se toca. */
export interface TestState { hour: number | null; weather: string | null; speed: number }

const WEATHERS: Array<[string, string]> = [['', 'Tiempo real'], ['clear', 'Despejado'], ['cloudy', 'Nublado'],
  ['fog', 'Niebla'], ['rain', 'Lluvia'], ['storm', 'Tormenta'], ['snow', 'Nieve']];
const SPEEDS = [1, 60, 600, 3600];
const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

export function createTestBar(onChange: () => void, start: Partial<TestState> & { open?: boolean }) {
  const state: TestState = { hour: start.hour ?? null, weather: start.weather ?? null, speed: start.speed ?? 1 };
  const bar = document.createElement('div');
  bar.id = 'bar';
  bar.hidden = !start.open;
  bar.innerHTML = '<label>Hora <input type="range" min="0" max="23.99" step="0.01"><output></output></label>'
    + '<button type="button">Real</button>'
    + `<select aria-label="Clima">${WEATHERS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`
    + `<select aria-label="Velocidad">${SPEEDS.map((v) => `<option value="${v}">×${v}</option>`).join('')}</select>`
    + '<label><input type="checkbox"> Marco</label><span>H oculta</span>';
  document.body.append(bar);
  const inputs = bar.querySelectorAll('input'), selects = bar.querySelectorAll('select');
  const range = inputs[0], frame = inputs[1];
  const weather = selects[0], speed = selects[1];
  const output = bar.querySelector('output')!;
  const now = () => new Date().getHours() + new Date().getMinutes() / 60;
  const paint = () => {
    const h = state.hour ?? now();
    range.value = String(h);
    output.textContent = clock(h);
  };
  weather.value = state.weather ?? '';
  speed.value = String(state.speed);
  frame.checked = document.body.dataset.frame !== 'none';
  paint();

  range.oninput = () => {
    state.hour = Number(range.value);
    paint();
    onChange();
  };
  bar.querySelector('button')!.onclick = () => {
    state.hour = null;
    state.speed = 1;
    speed.value = '1';
    paint();
    onChange();
  };
  weather.onchange = () => {
    state.weather = weather.value || null;
    onChange();
  };
  speed.onchange = () => {
    state.speed = Number(speed.value);
    if (state.speed > 1) state.hour ??= now();
    onChange();
  };
  let frameStyle = document.body.dataset.frame === 'none' ? 'wood' : document.body.dataset.frame!;
  frame.onchange = () => {
    if (!frame.checked) frameStyle = document.body.dataset.frame!;
    document.body.dataset.frame = frame.checked ? frameStyle : 'none';
  };

  // La barra no debe abrir el menú de la escena.
  for (const type of ['click', 'keydown']) bar.addEventListener(type, (e) => e.stopPropagation());
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'h') bar.hidden = !bar.hidden;
    document.body.style.cursor = bar.hidden ? '' : 'default';
  });
  if (!bar.hidden) document.body.style.cursor = 'default';

  let painted = 0;
  return {
    state,
    /** Avanza el reloj simulado. */
    tick(dt: number): void {
      if (state.hour !== null && state.speed > 1) {
        state.hour = (state.hour + (dt * state.speed) / 3600) % 24;
        onChange();
      }
      if (!bar.hidden && (painted += dt) > 0.2) {
        painted = 0;
        paint();
      }
    },
  };
}
