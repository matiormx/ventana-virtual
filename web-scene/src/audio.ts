/** Mezclador de grabaciones reales (ver assets/sounds/CREDITS.md). */
export type Track = 'birds' | 'waves' | 'rain' | 'roofWood' | 'roofMetal' | 'wind' | 'leaves';
export type Levels = Record<Track, number>;

/** Varias grabaciones en un canal se alternan al azar, fundidas entre sí. */
const FILES: Record<Track, string[]> = {
  birds: ['birds-1', 'birds-2', 'birds-3', 'birds-4'],
  waves: ['waves-1', 'waves-2'],
  rain: ['rain-1', 'rain-2'],
  roofWood: ['roof-wood'],
  roofMetal: ['roof-metal'],
  wind: ['wind-1', 'wind-2'],
  leaves: ['leaves'],
};
const THUNDER = ['thunder-1', 'thunder-2', 'thunder-3'];
const CROSSFADE = 3;

interface Channel { gain: GainNode; next: number; last: number; playing: boolean }

export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly channels = new Map<Track, Channel>();
  private thunderLevel = 1;

  constructor() {
    // Sin sonido cuando la app de la TV pasa a segundo plano.
    document.addEventListener('visibilitychange', () => {
      if (this.ctx) void (document.hidden ? this.ctx.suspend() : this.ctx.resume());
    });
  }

  /** Con volumen 0 no se descarga ni se crea nada; cada canal se carga cuando hace falta. */
  update(volume: number, levels: Partial<Levels>, thunder = this.thunderLevel): void {
    this.thunderLevel = thunder;
    if (volume > 0 && !this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.ctx.destination);
      } catch (err) {
        console.warn('Audio no disponible', err);
        return;
      }
    }
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    this.master.gain.setTargetAtTime(volume, t, 0.5);
    for (const track of Object.keys(FILES) as Track[]) {
      const level = levels[track] ?? 0;
      let channel = this.channels.get(track);
      if (!channel) {
        if (level <= 0.005) continue;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(this.master);
        channel = { gain, next: 0, last: -1, playing: false };
        this.channels.set(track, channel);
      }
      channel.gain.gain.setTargetAtTime(level, t, 1.5);
      if (level > 0.005 && t >= channel.next) void this.play(track, channel);
    }
  }

  thunder(): void {
    if (!this.ctx || !this.master || this.thunderLevel <= 0) return;
    const ctx = this.ctx;
    const delay = 0.6 + Math.random() * 2;
    const file = THUNDER[Math.floor(Math.random() * THUNDER.length)];
    const asked = ctx.currentTime;
    void this.load(ctx, file).then((buffer) => {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = this.thunderLevel;
      src.buffer = buffer;
      src.connect(gain);
      gain.connect(this.master!);
      src.start(Math.max(ctx.currentTime, asked + delay));
    }).catch((err) => console.warn('Trueno no disponible', err));
  }

  private async load(ctx: AudioContext, name: string): Promise<AudioBuffer> {
    // preview.html lleva las pistas incrustadas.
    const inline = (window as unknown as { VENTANA_AUDIO?: Record<string, string> }).VENTANA_AUDIO;
    const res = await fetch(inline?.[name] ?? `/audio/${name}.mp3`);
    if (!res.ok) throw new Error(`audio ${name}: ${res.status}`);
    return ctx.decodeAudioData(await res.arrayBuffer());
  }

  private async play(track: Track, channel: Channel): Promise<void> {
    const ctx = this.ctx!;
    const files = FILES[track];
    channel.next = Infinity;
    // Cualquiera menos la que acaba de sonar.
    let pick = Math.floor(Math.random() * (files.length - (channel.last < 0 || files.length === 1 ? 0 : 1)));
    if (files.length > 1 && channel.last >= 0 && pick >= channel.last) pick++;
    channel.last = pick;
    try {
      const buffer = await this.load(ctx, files[pick]);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      if (files.length === 1) {
        // Una sola grabación: ya viene preparada para repetirse sin salto.
        src.loop = true;
        src.connect(channel.gain);
        src.start();
        return;
      }
      const fade = ctx.createGain();
      const start = ctx.currentTime;
      const end = start + buffer.duration;
      fade.gain.setValueAtTime(0, start);
      fade.gain.linearRampToValueAtTime(1, start + CROSSFADE);
      fade.gain.setValueAtTime(1, end - CROSSFADE);
      fade.gain.linearRampToValueAtTime(0, end);
      src.connect(fade);
      fade.connect(channel.gain);
      src.onended = () => fade.disconnect();
      src.start(start);
      channel.next = end - CROSSFADE;
    } catch (err) {
      console.warn(`Sonido ${track} no disponible, reintento en 30 s`, err);
      channel.next = ctx.currentTime + 30;
    }
  }
}
