type Track = 'rain' | 'wind' | 'day';

/** Grabaciones reales (ver assets/birds/CREDITS.md). Suenan al azar, fundidas entre sí. */
const BIRDS = ['birds-1.mp3', 'birds-2.mp3', 'birds-3.mp3', 'birds-4.mp3'];
const CROSSFADE = 4;

/** Mezclador ambiente: bucles siempre sonando y crossfade por ganancia. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly gains = new Map<Track, GainNode>();
  private thunderBuffer: AudioBuffer | null = null;
  private starting = false;
  private lastBird = -1;
  /** Instante del reloj de audio en que debe entrar la siguiente grabación. */
  private nextBird = 0;

  constructor() {
    // Sin sonido cuando la app de la TV pasa a segundo plano.
    document.addEventListener('visibilitychange', () => {
      if (this.ctx) void (document.hidden ? this.ctx.suspend() : this.ctx.resume());
    });
  }

  /** Con volumen 0 no se descarga ni se crea nada. */
  update(volume: number, levels: Record<Track, number>): void {
    if (volume > 0 && !this.ctx && !this.starting) void this.start();
    if (!this.ctx || !this.master) return;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(volume, t, 0.5);
    for (const [name, gain] of this.gains) gain.gain.setTargetAtTime(levels[name], t, 2.5);
    // De noche o con los pájaros apagados no se carga nada.
    if (levels.day > 0.005 && t >= this.nextBird) void this.playBird();
  }

  private async playBird(): Promise<void> {
    const ctx = this.ctx!;
    const out = this.gains.get('day')!;
    this.nextBird = Infinity;
    // Cualquiera menos la que acaba de sonar.
    let pick = Math.floor(Math.random() * (BIRDS.length - (this.lastBird < 0 ? 0 : 1)));
    if (this.lastBird >= 0 && pick >= this.lastBird) pick++;
    this.lastBird = pick;
    try {
      const buffer = await this.load(ctx, BIRDS[pick]);
      const src = ctx.createBufferSource();
      const fade = ctx.createGain();
      const start = ctx.currentTime;
      const end = start + buffer.duration;
      src.buffer = buffer;
      fade.gain.setValueAtTime(0, start);
      fade.gain.linearRampToValueAtTime(1, start + CROSSFADE);
      fade.gain.setValueAtTime(1, end - CROSSFADE);
      fade.gain.linearRampToValueAtTime(0, end);
      src.connect(fade);
      fade.connect(out);
      src.onended = () => fade.disconnect();
      src.start(start);
      this.nextBird = end - CROSSFADE;
    } catch (err) {
      console.warn('Pájaros no disponibles, reintento en 30 s', err);
      this.nextBird = ctx.currentTime + 30;
    }
  }

  thunder(): void {
    if (!this.ctx || !this.master || !this.thunderBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.thunderBuffer;
    src.connect(this.master);
    src.start(this.ctx.currentTime + 0.4 + Math.random() * 1.6);
  }

  private async load(ctx: AudioContext, file: string): Promise<AudioBuffer> {
    // preview.html lleva las pistas incrustadas.
    const inline = (window as unknown as { VENTANA_AUDIO?: Record<string, string> }).VENTANA_AUDIO;
    const res = await fetch(inline?.[file] ?? `/audio/${file}`);
    if (!res.ok) throw new Error(`audio ${file}: ${res.status}`);
    return ctx.decodeAudioData(await res.arrayBuffer());
  }

  private async start(): Promise<void> {
    this.starting = true;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const loops = ['rain', 'wind'] as const;
      const buffers = await Promise.all(loops.map((n) => this.load(ctx!, `${n}.wav`)));
      this.thunderBuffer = await this.load(ctx, 'thunder.wav');
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const birds = ctx.createGain();
      birds.gain.value = 0;
      birds.connect(master);
      this.gains.set('day', birds);
      loops.forEach((name, i) => {
        const gain = ctx!.createGain();
        gain.gain.value = 0;
        gain.connect(master);
        const src = ctx!.createBufferSource();
        src.buffer = buffers[i];
        src.loop = true;
        src.connect(gain);
        src.start();
        this.gains.set(name, gain);
      });
      this.ctx = ctx;
      this.master = master;
      this.starting = false;
    } catch (err) {
      console.warn('Audio no disponible, reintento en 30 s', err);
      void ctx?.close();
      setTimeout(() => (this.starting = false), 30_000);
    }
  }
}
