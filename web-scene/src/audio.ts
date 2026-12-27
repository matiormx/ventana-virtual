type Track = 'rain' | 'wind' | 'day';

/** Mezclador ambiente: bucles siempre sonando y crossfade por ganancia. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly gains = new Map<Track, GainNode>();
  private thunderBuffer: AudioBuffer | null = null;
  private starting = false;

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
  }

  thunder(): void {
    if (!this.ctx || !this.master || !this.thunderBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.thunderBuffer;
    src.connect(this.master);
    src.start(this.ctx.currentTime + 0.4 + Math.random() * 1.6);
  }

  private async load(ctx: AudioContext, name: string): Promise<AudioBuffer> {
    // preview.html lleva las pistas incrustadas.
    const inline = (window as unknown as { VENTANA_AUDIO?: Record<string, string> }).VENTANA_AUDIO;
    const res = await fetch(inline?.[name] ?? `/audio/${name}.wav`);
    if (!res.ok) throw new Error(`audio ${name}: ${res.status}`);
    return ctx.decodeAudioData(await res.arrayBuffer());
  }

  private async start(): Promise<void> {
    this.starting = true;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const names: Track[] = ['rain', 'wind', 'day'];
      const buffers = await Promise.all(names.map((n) => this.load(ctx!, n)));
      this.thunderBuffer = await this.load(ctx, 'thunder');
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      names.forEach((name, i) => {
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
