/**
 * Open-Meteo, the live weather and air quality for Kathmandu (CC BY 4.0, no key; credited in docs/credits.md).
 * Parsing is strict and never throws: anything malformed is treated as "no data".
 */
import type { WeatherState } from './types.ts';

export const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=27.7172&longitude=85.324&current=temperature_2m,cloud_cover,precipitation,weather_code,visibility,wind_speed_10m,is_day';
export const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=27.7172&longitude=85.324&current=pm2_5,us_aqi';

function currentOf(json: unknown): Record<string, unknown> | undefined {
  if (typeof json !== 'object' || json === null) return undefined;
  const cur = (json as { current?: unknown }).current;
  return typeof cur === 'object' && cur !== null ? (cur as Record<string, unknown>) : undefined;
}

/** A finite number, or undefined (null and strings are "missing"). */
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** The fields of a forecast response's `current` block; undefined unless every weather field is present. */
export function parseWeather(json: unknown): Partial<WeatherState> | undefined {
  const c = currentOf(json);
  if (!c) return undefined;
  const tempC = num(c.temperature_2m), cloud = num(c.cloud_cover), precipMm = num(c.precipitation), code = num(c.weather_code);
  const visibilityM = num(c.visibility), windKmh = num(c.wind_speed_10m), isDay = num(c.is_day);
  if (tempC === undefined || cloud === undefined || precipMm === undefined || code === undefined || windKmh === undefined || isDay === undefined) return undefined;
  const out: Partial<WeatherState> = { tempC, cloud: Math.min(100, Math.max(0, cloud)), precipMm: Math.max(0, precipMm), code, windKmh: Math.max(0, windKmh), isDay: isDay > 0 };
  if (visibilityM !== undefined) out.visibilityM = Math.max(0, visibilityM);
  return out;
}

/** PM2.5 and the US index from an air quality response; null fields are skipped, nothing usable is undefined. */
export function parseAir(json: unknown): Partial<WeatherState> | undefined {
  const c = currentOf(json);
  if (!c) return undefined;
  const pm25 = num(c.pm2_5), aqi = num(c.us_aqi);
  if (pm25 === undefined && aqi === undefined) return undefined;
  const out: Partial<WeatherState> = {};
  if (pm25 !== undefined) out.pm25 = Math.max(0, pm25);
  if (aqi !== undefined) out.aqi = Math.max(0, aqi);
  return out;
}
