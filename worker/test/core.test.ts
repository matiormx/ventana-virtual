import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solarPosition, sunAt } from '../../shared/solar';
import { normalize, weatherTypeFromCode, presetWeather } from '../src/weather';
import { instantForLocalHour, parseOverride, parseConfig } from '../src/validate';
import { buildState, type WindowConfig } from '../src/state';

const cfg: WindowConfig = {
  id: 'sotano', name: 'S', latitude: 40.4168, longitude: -3.7038, timezone: 'Europe/Madrid',
  bearing: 180, biomeId: 'dunes', volume: 0.4, active: true,
};

test('mediodía solar de Madrid en el solsticio de junio', () => {
  const p = solarPosition(Date.UTC(2026, 5, 21, 12, 17), 40.4168, -3.7038);
  assert.ok(Math.abs(p.elevation - 73) < 1, String(p.elevation));
  assert.ok(Math.abs(p.azimuth - 180) < 5, String(p.azimuth));
});

test('fases: noche, amanecer y atardecer', () => {
  assert.equal(sunAt(Date.UTC(2026, 11, 26, 0, 0), 40.4, -3.7).phase, 'NIGHT');
  assert.equal(sunAt(Date.UTC(2026, 11, 26, 7, 40), 40.4, -3.7).phase, 'DAWN');
  assert.equal(sunAt(Date.UTC(2026, 11, 26, 16, 45), 40.4, -3.7).phase, 'SUNSET');
});

test('códigos WMO y normalización', () => {
  assert.equal(weatherTypeFromCode(0), 'clear');
  assert.equal(weatherTypeFromCode(48), 'fog');
  assert.equal(weatherTypeFromCode(81), 'rain');
  assert.equal(weatherTypeFromCode(86), 'snow');
  assert.equal(weatherTypeFromCode(99), 'storm');
  const w = normalize({ weather_code: 61, cloud_cover: 90, precipitation: 9, wind_speed_10m: 120 }, 1);
  assert.deepEqual([w.cloudCover, w.precipitation, w.windSpeed], [0.9, 1, 1]);
  assert.throws(() => normalize({}, 1));
});

test('hora local con horario de invierno y verano', () => {
  assert.equal(instantForLocalHour(12, 'Europe/Madrid', Date.UTC(2026, 0, 15, 9)), Date.UTC(2026, 0, 15, 11));
  assert.equal(instantForLocalHour(12, 'Europe/Madrid', Date.UTC(2026, 6, 15, 9)), Date.UTC(2026, 6, 15, 10));
});

test('validación de entradas', () => {
  assert.throws(() => parseOverride({ mode: 'manual' }));
  assert.throws(() => parseOverride({ mode: 'manual', weather: 'hail' }));
  assert.throws(() => parseConfig({ timezone: 'Marte/Olimpo' }));
  assert.deepEqual(parseOverride({ mode: 'auto' }), { mode: 'auto' });
});

test('el override se aplica y caduca', () => {
  const ov = { payload: { weather: 'snow' as const, hour: 23 }, expiresAt: 2000, createdAt: Date.UTC(2026, 0, 1, 12) };
  const real = presetWeather('clear', 'open-meteo', 0);
  const on = buildState(cfg, {}, real, ov, 1000);
  assert.equal(on.weather.weatherType, 'snow');
  assert.equal(on.sun.phase, 'NIGHT');
  const off = buildState(cfg, {}, real, ov, 3000);
  assert.equal(off.weather.weatherType, 'clear');
  assert.equal(off.override.active, false);
});
