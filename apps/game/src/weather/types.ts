/** What the game knows about the sky and the air over Kathmandu at one moment. */
export interface WeatherState {
  tempC: number;
  /** Cloud cover, percent 0-100. */
  cloud: number;
  /** Precipitation over the last interval, mm. */
  precipMm: number;
  /** WMO weather code. */
  code: number;
  visibilityM: number;
  windKmh: number;
  isDay: boolean;
  /** PM2.5, micrograms per cubic metre, and the US air quality index. */
  pm25: number;
  aqi: number;
}

export type WeatherMode = 'live' | 'clear' | 'overcast' | 'rain' | 'mist';
export type PresetName = Exclude<WeatherMode, 'live'>;

export const WEATHER_MODES: readonly WeatherMode[] = ['live', 'clear', 'overcast', 'rain', 'mist'];

/** A mode from a URL value (`?weather=`), or undefined. */
export function parseWeatherMode(v: string | null | undefined): WeatherMode | undefined {
  const s = v?.toLowerCase();
  return WEATHER_MODES.find((m) => m === s);
}
