/**
 * Dead reckoning between ADS-B fixes: constant velocity from the last fix, and a blend that eases a new fix in over
 * 4 s so a correction never teleports a plane.
 */
import type { FeedAircraft } from './types.ts';

export const FT_M = 0.3048;
export const KT_MS = 0.514444;
export const BLEND_MS = 4000;
export const MAX_EXTRAPOLATE_S = 120;
/** Surface elevation of the aerodrome, metres above sea level (an on-ground fix has no usable barometric altitude). */
export const AERODROME_ELEVATION_M = 1338;

export interface Fix {
  /** Local metres (x east, z = -north). */
  x: number; z: number;
  /** Metres above sea level. */
  altM: number;
  /** Degrees true, clockwise from north. */
  headingDeg: number;
  speedMs: number;
  /** Vertical speed, m/s. */
  vsMs: number;
  onGround: boolean;
  /** Epoch ms the position was true. */
  atMs: number;
}
export interface State { x: number; z: number; altM: number; headingDeg: number }

const RAD = Math.PI / 180;
const wrap360 = (a: number) => ((a % 360) + 360) % 360;
/** Signed shortest turn from a to b, in (-180, 180]. */
export const shortestTurn = (a: number, b: number): number => { const d = wrap360(b - a); return d > 180 ? d - 360 : d; };
const smoothstep = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** The fix's position carried forward to `nowMs` at its own speed, heading and vertical rate. */
export function extrapolate(fix: Fix, nowMs: number): State {
  const dt = Math.min(MAX_EXTRAPOLATE_S, Math.max(0, (nowMs - fix.atMs) / 1000));
  const h = fix.headingDeg * RAD;
  let altM = fix.altM + fix.vsMs * dt;
  if (fix.onGround) altM = Math.max(altM, fix.altM);
  altM = Math.max(altM, fix.altM - 3000);
  return { x: fix.x + Math.sin(h) * fix.speedMs * dt, z: fix.z - Math.cos(h) * fix.speedMs * dt, altM, headingDeg: fix.headingDeg };
}

/** A feed record in local metres and SI units. `nowMs` is the game's clock, the time the fix is measured against. */
export function fixFromFeed(a: FeedAircraft, nowMs: number, toLocal: (lon: number, lat: number) => { x: number; z: number }): Fix {
  const p = toLocal(a.lon, a.lat);
  const ground = a.alt_baro === 'ground';
  return {
    x: p.x, z: p.z,
    altM: ground ? AERODROME_ELEVATION_M : (a.alt_baro as number) * FT_M,
    headingDeg: wrap360(a.track ?? 0),
    speedMs: (a.gs ?? 0) * KT_MS,
    vsMs: ((a.baro_rate ?? 0) * FT_M) / 60,
    onGround: ground,
    atMs: nowMs - (a.seen_pos ?? 0) * 1000,
  };
}

/** The displayed state of one aircraft: the latest fix extrapolated, plus the previous jump decaying away. */
export class Blend {
  private fix: Fix | undefined;
  private offset: State = { x: 0, z: 0, altM: 0, headingDeg: 0 };
  private pushedAt = 0;

  get latest(): Fix | undefined { return this.fix; }

  push(fix: Fix, nowMs: number): void {
    if (this.fix) {
      const shown = this.at(nowMs), next = extrapolate(fix, nowMs);
      this.offset = { x: shown.x - next.x, z: shown.z - next.z, altM: shown.altM - next.altM, headingDeg: shortestTurn(next.headingDeg, shown.headingDeg) };
      this.pushedAt = nowMs;
    }
    this.fix = fix;
  }

  at(nowMs: number): State {
    const fix = this.fix;
    if (!fix) throw new Error('Blend.at before the first fix');
    const base = extrapolate(fix, nowMs);
    const k = 1 - smoothstep((nowMs - this.pushedAt) / BLEND_MS);
    if (k <= 0) return base;
    return { x: base.x + this.offset.x * k, z: base.z + this.offset.z * k, altM: base.altM + this.offset.altM * k, headingDeg: wrap360(base.headingDeg + this.offset.headingDeg * k) };
  }
}
