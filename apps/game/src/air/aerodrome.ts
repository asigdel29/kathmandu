/**
 * The fence of Tribhuvan International and the one question the valley page asks of it (is this point inside?), apart from the rest
 * of the airport's data (`tia.json`): every full tile asks it while its page is printed, the rest of the airport only when aircraft are shown.
 */
import fence from './aerodrome.json';

type Pt = [number, number];
/** The aerodrome fence, a ring in the game's local metres. */
export const AERODROME = fence as Pt[];

export function pointInRing(p: Pt, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

const FENCE_BOX = (() => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of AERODROME) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  return { x0, z0, x1, z1 };
})();

/** Inside the aerodrome fence (world metres). The valley page prints no contour hills there: an airfield is flat ground. */
export function inAerodrome(x: number, z: number): boolean {
  if (x < FENCE_BOX.x0 || x > FENCE_BOX.x1 || z < FENCE_BOX.z0 || z > FENCE_BOX.z1) return false;
  return pointInRing([x, z], AERODROME);
}
