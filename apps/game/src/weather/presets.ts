import type { PresetName, WeatherState } from './types.ts';

/** The four chosen skies (the Live mode takes the real one). */
export const PRESETS: Record<PresetName, WeatherState> = {
  clear: { tempC: 22, cloud: 8, precipMm: 0, code: 0, visibilityM: 40000, windKmh: 6, isDay: true, pm25: 9, aqi: 38 },
  overcast: { tempC: 18, cloud: 92, precipMm: 0, code: 3, visibilityM: 14000, windKmh: 9, isDay: true, pm25: 28, aqi: 85 },
  rain: { tempC: 17, cloud: 97, precipMm: 3.2, code: 63, visibilityM: 6000, windKmh: 14, isDay: true, pm25: 14, aqi: 57 },
  mist: { tempC: 12, cloud: 55, precipMm: 0, code: 45, visibilityM: 700, windKmh: 2, isDay: true, pm25: 45, aqi: 124 },
};

/** The dry-season valley as it usually is: warm, dusty, a little cloud. Used when live data never arrived. */
export const FALLBACK: WeatherState = { tempC: 20, cloud: 25, precipMm: 0, code: 1, visibilityM: 26000, windKmh: 7, isDay: true, pm25: 60, aqi: 154 };
