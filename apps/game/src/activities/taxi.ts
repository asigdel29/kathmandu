import { Tariff } from '@ktm/schema';
import tariffJson from './taxi.json';

export { Tariff };
/** The meter's tariff and the taxi activity's radii, from taxi.json (its sources, and what in it is historic, are named in that file). */
export const TARIFF: Tariff = Tariff.parse(tariffJson);

/** Whether the night surcharge applies at a game-clock hour: from `fromH` (inclusive) to `toH` (exclusive), wrapping midnight. */
export function isNight(tariff: Tariff, timeOfDay: number): boolean {
  const t = ((timeOfDay % 24) + 24) % 24;
  const { fromH, toH } = tariff.night;
  return fromH <= toH ? t >= fromH && t < toH : t >= fromH || t < toH;
}

export interface MeterReading { distanceM: number; waitS: number; night: boolean }

/**
 * The fare in whole NPR: the flag fall, plus `perStep` for every started `stepM` of distance (a started step is charged:
 * 1 m costs the same as 200 m), plus the waiting rate for the minutes spent crawling or standing, the sum raised by the
 * night surcharge and rounded to the nearest rupee (halves up).
 */
export function meterFare(tariff: Tariff, r: MeterReading): number {
  const steps = Math.ceil(Math.max(0, r.distanceM) / tariff.stepM - 1e-9);
  const raw = tariff.flagFall + steps * tariff.perStep + (Math.max(0, r.waitS) / 60) * tariff.waitingPerMin;
  return Math.round(raw * (r.night ? 1 + tariff.night.surchargePct / 100 : 1) + 1e-9);
}

/** The price offered instead of the meter: the metered fare for the straight-line distance plus a detour, times the multiplier. */
export function fixedOffer(tariff: Tariff, straightM: number, night: boolean): number {
  const est = meterFare(tariff, { distanceM: straightM * tariff.haggle.detourFactor, waitS: 0, night });
  return Math.round(est * tariff.haggle.fixedMultiplier + 1e-9);
}

/** A running meter: distance from the vehicle's real movement, waiting time while it crawls or stands. */
export class Meter {
  distanceM = 0;
  waitS = 0;
  constructor(private tariff: Tariff, readonly night: boolean) {}

  /** Advance by dt seconds, having moved `movedM` metres at `speedMs`. */
  update(dt: number, movedM: number, speedMs: number): void {
    if (movedM > 0) this.distanceM += movedM;
    if (speedMs * 3.6 < this.tariff.waitingBelowKmh) this.waitS += Math.max(0, dt);
  }

  get fare(): number { return meterFare(this.tariff, { distanceM: this.distanceM, waitS: this.waitS, night: this.night }); }
}
