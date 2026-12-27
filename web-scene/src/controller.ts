/** Controlador de clima y hora: combina servidor, prueba local y transiciones suaves. */
import { sunAt } from '../../shared/solar';
import type { Place } from './places';
import { WEATHER_TYPES, type Weather, type WeatherType, type WindowState } from '../../shared/types';

export interface Climate { cloud: number; wind: number; fog: number; rain: number; snow: number; storm: number }

const TARGETS: Record<WeatherType, { cloud: number; precip: number; wind: number; fog: number }> = {
  clear: { cloud: 0.12, precip: 0, wind: 0.15, fog: 0 },
  cloudy: { cloud: 0.75, precip: 0, wind: 0.3, fog: 0 },
  fog: { cloud: 0.5, precip: 0, wind: 0.05, fog: 0.95 },
  rain: { cloud: 0.9, precip: 0.65, wind: 0.4, fog: 0.15 },
  snow: { cloud: 0.8, precip: 0.65, wind: 0.2, fog: 0.2 },
  storm: { cloud: 1, precip: 1, wind: 0.8, fog: 0.15 },
};

/** Instante de hoy a la hora dada, en la zona de la ubicación elegida (o la del aparato). */
function todayAt(hour: number, tz?: string): number {
  const now = Date.now();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(now);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const offset = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(now / 1000) * 1000;
  return Date.UTC(g('year'), g('month') - 1, g('day')) + hour * 3600_000 - offset;
}

export class Controller {
  state: WindowState | null = null;
  clockOffset = 0;
  readonly climate: Climate = { cloud: 0.12, wind: 0.15, fog: 0, rain: 0, snow: 0, storm: 0 };
  /** Cubierta, arena mojada y nieve cuajada van más despacio que el clima. */
  cover = 0;
  wet = 0;
  snowpack = 0;
  elevation = 20;
  azimuth = 180;
  sunSmoothing = 3;
  private previewWeather: WeatherType | null = null;
  private previewHour: number | null = null;
  /** Ubicación elegida en esta pantalla; null = la del servidor. */
  place: Place | null = null;
  placeWeather: Weather | null = null;

  setPreview(weather: string | null, hour: number | null): void {
    this.previewWeather = WEATHER_TYPES.includes(weather as WeatherType) ? (weather as WeatherType) : null;
    this.previewHour = hour !== null && hour >= 0 && hour < 24 ? hour : null;
  }

  /** Hora local (0-24) de la escena, respetando la hora manual. */
  get hour(): number {
    if (this.previewHour !== null) return this.previewHour;
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: this.place?.tz, hourCycle: 'h23', hour: 'numeric' })
      .format(Date.now() + this.clockOffset);
    return Number(parts);
  }

  get bearing(): number {
    return this.state?.location.bearing ?? 180;
  }

  private target(): Climate {
    const w = this.place ? this.placeWeather : this.state?.weather;
    const type = this.previewWeather ?? w?.weatherType ?? 'clear';
    const t = this.previewWeather || !w
      ? TARGETS[type]
      : { cloud: w.cloudCover, precip: w.precipitation, wind: w.windSpeed, fog: w.fogDensity };
    return {
      cloud: t.cloud, wind: t.wind, fog: t.fog,
      rain: type === 'rain' || type === 'storm' ? t.precip : 0,
      snow: type === 'snow' ? t.precip : 0,
      storm: type === 'storm' ? 1 : 0,
    };
  }

  private sunTarget(): { elevation: number; azimuth: number } {
    const loc = this.place ?? this.state?.location ?? { lat: 40.4, lon: -3.7 };
    if (this.previewHour !== null) {
      return sunAt(todayAt(this.previewHour, this.place?.tz), loc.lat, loc.lon);
    }
    const now = Date.now() + this.clockOffset;
    const o = this.state?.override;
    const forced = o?.active && (o.expiresAt === null || o.expiresAt > now);
    const sun = sunAt(forced && o.fixedTime !== null ? o.fixedTime : now, loc.lat, loc.lon);
    return forced && o.sunElevation !== null ? { ...sun, elevation: o.sunElevation } : sun;
  }

  /** `dt` grande (p. ej. 1e6) salta directamente al objetivo. */
  update(dt: number): void {
    const ease = (seconds: number) => 1 - Math.exp(-dt / seconds);
    const goal = this.target();
    for (const key of Object.keys(goal) as Array<keyof Climate>) {
      this.climate[key] += (goal[key] - this.climate[key]) * ease(5);
    }
    const c = this.climate;
    const smooth = (a: number, b: number, v: number) => {
      const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const cover = Math.max(smooth(0.35, 1, c.cloud), smooth(0.02, 0.4, c.rain + c.snow), c.fog * 0.6);
    this.cover += (cover - this.cover) * ease(5);
    this.wet += ((c.rain > 0.05 ? 1 : 0) - this.wet) * ease(c.rain > 0.05 ? 12 : 180);
    this.snowpack += ((c.snow > 0.05 ? 1 : 0) - this.snowpack) * ease(c.snow > 0.05 ? 40 : 240);
    const sun = this.sunTarget();
    this.elevation += (sun.elevation - this.elevation) * ease(this.sunSmoothing);
    this.azimuth = (this.azimuth + ((((sun.azimuth - this.azimuth + 540) % 360) - 180) * ease(this.sunSmoothing)) + 360) % 360;
  }
}

/** Destellos de tormenta suaves y espaciados. */
export class Lightning {
  x = 0.5;
  private next = 4;
  private age = 10;

  constructor(private readonly onStrike: () => void) {}

  update(dt: number, storm: number): number {
    this.age += dt;
    if (storm > 0.6 && (this.next -= dt) <= 0) {
      this.next = 8 + Math.random() * 14;
      this.age = 0;
      this.x = 0.1 + Math.random() * 0.8;
      this.onStrike();
    }
    const pulse = (t: number) => (t < 0 ? 0 : Math.min(1, t * 25) * Math.exp(-t * 7));
    return (pulse(this.age) * 0.55 + pulse(this.age - 0.28) * 0.35) * storm;
  }
}
