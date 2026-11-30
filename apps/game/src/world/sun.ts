/**
 * The sun over Kathmandu from date and place (NOAA solar-position equations): elevation and azimuth for an instant,
 * and sunrise, solar noon and sunset for a local day. The mood schedule shifts with these through the year.
 */
export const KATHMANDU = { lat: 27.7172, lon: 85.324, tzOffsetMin: 345, tz: 'Asia/Kathmandu' } as const;

export interface LocalDate { year: number; month: number; day: number }
export interface SunTimes { sunrise: number; sunset: number; solarNoon: number }

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const MS_PER_DAY = 86_400_000;
/** Apparent sunrise and sunset: the sun's upper limb at the horizon, with refraction. */
const HORIZON_DEG = -0.833;

function dayOfYearUtc(date: Date): number {
  return Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 1)) / MS_PER_DAY) + 1;
}

/** Equation of time (minutes) and declination (radians) for a fractional year angle. */
function solarTerms(gamma: number): { eqTime: number; decl: number } {
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  return { eqTime, decl };
}

const gammaAt = (doy: number, utcHours: number, daysInYear = 365): number => ((2 * Math.PI) / daysInYear) * (doy - 1 + (utcHours - 12) / 24);

/** Sun elevation (degrees above the horizon, no refraction), azimuth (degrees clockwise from north) and declination. */
export function sunPosition(date: Date, lat: number, lon: number): { elevationDeg: number; azimuthDeg: number; declinationDeg: number } {
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600 + date.getUTCMilliseconds() / 3_600_000;
  const { eqTime, decl } = solarTerms(gammaAt(dayOfYearUtc(date), utcHours));
  const trueSolarMin = utcHours * 60 + eqTime + 4 * lon;
  const ha = (trueSolarMin / 4 - 180) * RAD;
  const la = lat * RAD;
  const cosZen = Math.min(1, Math.max(-1, Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(ha)));
  const zen = Math.acos(cosZen);
  const sinZen = Math.sin(zen);
  let az = 180;
  if (sinZen > 1e-9) {
    const c = Math.min(1, Math.max(-1, (Math.sin(la) * cosZen - Math.sin(decl)) / (Math.cos(la) * sinZen)));
    const south = Math.acos(c) * DEG; // angle from south, 0..180
    az = ha > 0 ? (180 + south) % 360 : 180 - south; // afternoon: west of south
  }
  return { elevationDeg: 90 - zen * DEG, azimuthDeg: az, declinationDeg: decl * DEG };
}

/** Sunrise, solar noon and sunset for a local calendar day, in local decimal hours. Polar day or night clamp to 0 and 24. */
export function sunTimes(local: LocalDate, lat: number, lon: number, tzOffsetMin: number): SunTimes {
  const doy = dayOfYearUtc(new Date(Date.UTC(local.year, local.month - 1, local.day)));
  const at = (utcHoursOfDay: number) => solarTerms(gammaAt(doy, utcHoursOfDay));
  const tz = tzOffsetMin / 60;
  // Solar noon, refined once at the noon found; the declination moves too little over a day to need more.
  let noonUtcMin = 720 - 4 * lon - at(12).eqTime;
  noonUtcMin = 720 - 4 * lon - at(noonUtcMin / 60).eqTime;
  const { decl } = at(noonUtcMin / 60);
  const la = lat * RAD;
  const cosHa = (Math.cos((90 - HORIZON_DEG) * RAD) / (Math.cos(la) * Math.cos(decl))) - Math.tan(la) * Math.tan(decl);
  const solarNoon = noonUtcMin / 60 + tz;
  if (cosHa <= -1) return { sunrise: 0, sunset: 24, solarNoon };
  if (cosHa >= 1) return { sunrise: 12, sunset: 12, solarNoon };
  const haMin = Math.acos(cosHa) * DEG * 4;
  return { sunrise: solarNoon - haMin / 60, sunset: solarNoon + haMin / 60, solarNoon };
}
