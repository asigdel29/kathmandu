/**
 * Lift for the paraglider: seeded thermals (a bell of rising air with a ring of sink round it, topped by a puff of
 * paper cloud at its cloud base, 120-210 m over the ground: a diorama sky, low enough to sit in the frame) and ridge lift (wind pushed up a slope, strongest on slopes that face the sun). Pure
 * maths over plain numbers: the same seed always gives the same thermals, and the lift is a function of position,
 * height above ground, wind and sun only.
 */
export interface XZ { x: number; z: number }

export interface Thermal {
  x: number; z: number;
  /** Radius of the rising core, m. */
  radius: number;
  /** Peak rise at the centre, m/s. */
  strength: number;
  /** Cloud base above the ground, m: where the puff of cloud sits and the lift ends. */
  base: number;
}

/** Sink in the ring round a core, as a share of the core's peak (air coming down beside the rising column). */
export const SINK_RING = 0.18;
/** The ring runs out to this many core radii. */
export const RING_RADII = 1.7;

/**
 * Rise (positive) or sink (negative) of one thermal at a point, m/s: a smooth bell (1 - d^2/r^2)^2 in the core,
 * a gentle sink in the ring outside it, nothing beyond. Not height-dependent here: `thermalLiftAt` fades it near
 * the ground and at the cloud base.
 */
export function thermalLift(t: Thermal, x: number, z: number): number {
  const d = Math.hypot(x - t.x, z - t.z);
  if (d < t.radius) { const q = 1 - (d / t.radius) ** 2; return t.strength * q * q; }
  const out = RING_RADII * t.radius;
  if (d < out) { const u = (d - t.radius) / (out - t.radius); return -t.strength * SINK_RING * Math.sin(Math.PI * u); }
  return 0;
}

/** Height fade of thermal lift: a thermal needs some height to form (none on the ground) and dies at the cloud base. */
export function heightFade(agl: number, base: number): number {
  if (agl <= 0 || agl >= base) return 0;
  const lo = Math.min(1, agl / 25), hi = Math.min(1, (base - agl) / 60);
  return lo * hi;
}

/** Total thermal air motion at a point and height: the sum of the thermals in reach, faded by height, m/s. */
export function thermalLiftAt(thermals: readonly Thermal[], x: number, z: number, agl: number): number {
  let v = 0;
  for (const t of thermals) {
    if (Math.hypot(x - t.x, z - t.z) > RING_RADII * t.radius) continue;
    v += thermalLift(t, x, z) * heightFade(agl, t.base);
  }
  return v;
}

function hash2(seed: number, i: number, j: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(j + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** One cell of the seeded thermal grid: at most one thermal, placed inside the cell, or none. */
export function thermalInCell(seed: number, i: number, j: number, cell = 480, chance = 0.5): Thermal | undefined {
  if (hash2(seed, i, j) > chance) return undefined;
  const r = (k: number) => hash2(seed + k * 101, i, j);
  return {
    x: (i + 0.15 + 0.7 * r(1)) * cell, z: (j + 0.15 + 0.7 * r(2)) * cell,
    radius: 45 + 45 * r(3), strength: 1.6 + 1.8 * r(4), base: 120 + 90 * r(5),
  };
}

/** The seeded thermals within `reach` m of a point: a few, spread across the valley, the same on every run. */
export function seededThermals(seed: number, at: XZ, reach = 1400, cell = 480): Thermal[] {
  const out: Thermal[] = [];
  const i0 = Math.floor((at.x - reach) / cell), i1 = Math.floor((at.x + reach) / cell);
  const j0 = Math.floor((at.z - reach) / cell), j1 = Math.floor((at.z + reach) / cell);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const t = thermalInCell(seed, i, j, cell);
    if (t && Math.hypot(t.x - at.x, t.z - at.z) <= reach) out.push(t);
  }
  return out;
}

/**
 * Ridge lift, m/s: wind blowing up a slope rises with it. `grad` is the terrain gradient (rise per metre east and
 * south; uphill is along it), `wind` the unit direction the wind blows toward, `sunward` the unit horizontal direction
 * of the sun. Strongest on steep slopes the wind runs into and that face the sun (the warm side also feeds thermals
 * off it), fading with height above the slope.
 */
export function ridgeLift(grad: XZ, agl: number, wind: XZ, windSpeedMs: number, sunward: XZ): number {
  const slope = Math.hypot(grad.x, grad.z);
  if (slope < 0.03 || agl < 0) return 0;
  const up = { x: grad.x / slope, z: grad.z / slope };
  const into = Math.max(0, wind.x * up.x + wind.z * up.z);
  if (into === 0) return 0;
  // the slope faces downhill: toward the sun means a warm, sunlit face
  const warm = 0.55 + 0.45 * Math.max(0, -(up.x * sunward.x + up.z * sunward.z));
  const fade = Math.exp(-agl / 70);
  return windSpeedMs * Math.min(slope, 0.6) * 1.5 * into * warm * fade;
}

/** Whether a slope faces the sun (its downhill side points toward it). */
export function facesSun(grad: XZ, sunward: XZ): boolean {
  const slope = Math.hypot(grad.x, grad.z);
  return slope > 0.03 && -(grad.x * sunward.x + grad.z * sunward.z) / slope > 0.2;
}
