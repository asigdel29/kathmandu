/**
 * Aircraft classification from the ICAO type designator, wingspans by type, and the arriving / departing / passing
 * call relative to Tribhuvan International.
 */
import { KTM } from './types.ts';

export type AircraftClass = 'airliner' | 'turboprop' | 'helicopter';
export type Phase = 'ground' | 'arriving' | 'departing' | 'passing';

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
const TURBOPROPS = set(`AT43 AT44 AT45 AT46 AT72 AT73 AT75 AT76 DH8A DH8B DH8C DH8D DHC6 DHC7 DHC5 PC12 PC6T BE20 BE9L B190 L410
  AN24 AN26 AN28 D228 D328 J31 J32 J41 SF34 SB20 F27 F50 E120 C208 C212 CN35 SW4 SH36 MA60 Y12`);
const HELICOPTERS = set(`AS32 AS50 AS55 AS65 AS3B EC20 EC30 EC35 EC45 EC55 EC75 H125 H130 H135 H145 H160 H175 B06 B06T B407 B412 B427
  B429 B430 B505 R22 R44 R66 S76 S92 S61 S70 MI8 MI17 MI26 MI24 KA32 A109 A119 A139 A169 A189 AW09 EXPL EN28 BK17 B105`);

/** Airliner, turboprop or helicopter: the explicit type tables first, then the ADS-B emitter category (A7 = rotorcraft). */
export function classifyType(t: string | undefined, category?: string): AircraftClass {
  const type = (t ?? '').trim().toUpperCase();
  if (HELICOPTERS.has(type)) return 'helicopter';
  if (TURBOPROPS.has(type)) return 'turboprop';
  if (category === 'A7' && !(type in WINGSPAN_M)) return 'helicopter'; // a known fixed-wing type wins over a wrong category
  return 'airliner';
}

/** Real wingspans (metres; rotor diameter for helicopters) by ICAO type. */
export const WINGSPAN_M: Readonly<Record<string, number>> = {
  A318: 34.1, A319: 34.1, A19N: 35.8, A320: 35.8, A20N: 35.8, A321: 35.8, A21N: 35.8, A332: 60.3, A333: 60.3, A338: 64, A339: 64,
  A359: 64.8, A35K: 64.8, A388: 79.8, B732: 28.4, B733: 28.9, B734: 28.9, B735: 28.9, B736: 34.3, B737: 34.3, B738: 35.8, B739: 35.8,
  B37M: 35.9, B38M: 35.9, B39M: 35.9, B744: 64.4, B748: 68.4, B752: 38, B763: 47.6, B772: 60.9, B773: 60.9, B77L: 64.8, B77W: 64.8,
  B788: 60.1, B789: 60.1, B78X: 60.1, E170: 26, E175: 26, E190: 28.7, E195: 28.7, CRJ2: 21.2, CRJ7: 23.2, CRJ9: 24.9, A306: 44.8,
  AT43: 24.6, AT45: 24.6, AT72: 27.1, AT75: 27.1, AT76: 27.1, DH8D: 28.4, DH8C: 27.4, DHC6: 19.8, PC12: 16.3, L410: 19.5, D228: 16.97,
  B190: 16.6, C208: 15.9, AS50: 10.7, AS55: 10.7, EC35: 10.2, EC45: 10.2, H125: 10.7, B407: 10.7, B412: 14.0, B06: 10.2, R44: 10.1,
  R22: 7.7, S76: 13.4, S92: 17.2, MI17: 21.3, MI8: 21.3, MI26: 32.0, A109: 11.0,
};
export const DEFAULT_WINGSPAN_M: Readonly<Record<AircraftClass, number>> = { airliner: 36, turboprop: 27, helicopter: 11 };

export function wingspanM(t: string | undefined, cls: AircraftClass): number {
  return WINGSPAN_M[(t ?? '').trim().toUpperCase()] ?? DEFAULT_WINGSPAN_M[cls];
}

/** The ICAO airline prefix of a callsign (BHA953 -> BHA), or '' when it does not start with three letters and a digit. */
export function airlinePrefix(callsign: string): string {
  const m = /^([A-Za-z]{3})\d/.exec(callsign.trim());
  return m ? m[1]!.toUpperCase() : '';
}

const DEG = Math.PI / 180;
/** Great-circle distance in km and the initial bearing (degrees true) from a to b. */
export function distanceBearing(aLat: number, aLon: number, bLat: number, bLon: number): { km: number; bearing: number } {
  const p1 = aLat * DEG, p2 = bLat * DEG, dl = (bLon - aLon) * DEG, dp = p2 - p1;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const km = 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return { km, bearing: (Math.atan2(y, x) / DEG + 360) % 360 };
}

/** Smallest angle between two bearings, 0..180. */
export const angleDiff = (a: number, b: number): number => { const d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d; };

/**
 * Arriving, departing or passing, relative to the reference airport.
 *
 *   alt_baro is 'ground'                                   -> ground
 *   no track                                               -> passing
 *   delta = angle between the track and the bearing to the airport
 *   delta <= 50 (heading toward it), within 80 km, below 25,000 ft, not climbing (<= 300 ft/min) -> arriving
 *   delta >= 130 (heading away), within 80 km, climbing (>= 300 ft/min) or below 9,000 ft -> departing
 *   within 5 km and climbing (>= 500 ft/min), whatever the heading                    -> departing
 *   anything else (crossing the circle, a long way out, high and level)               -> passing
 */
export function flightPhase(ac: { lat: number; lon: number; alt_baro: number | 'ground'; track?: number; baro_rate?: number }, ref: { lat: number; lon: number } = KTM): Phase {
  if (ac.alt_baro === 'ground') return 'ground';
  if (ac.track === undefined) return 'passing';
  const { km, bearing } = distanceBearing(ac.lat, ac.lon, ref.lat, ref.lon);
  const delta = angleDiff(ac.track, bearing);
  const rate = ac.baro_rate ?? 0;
  if (km <= 80 && delta <= 50 && rate <= 300 && ac.alt_baro <= 25000) return 'arriving';
  if (km <= 5 && rate >= 500) return 'departing'; // lifted off and climbing right at the field, whichever way it is turning
  if (km <= 80 && delta >= 130 && (rate >= 300 || ac.alt_baro <= 9000)) return 'departing';
  return 'passing';
}
