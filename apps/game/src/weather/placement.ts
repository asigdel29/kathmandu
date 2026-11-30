/**
 * Where the paper weather goes: the strokes of tissue rain around the camera's focus and the cells that hold a mist
 * sail. Pure and seeded, so a fixed-clock capture repeats and tests can check it.
 */

/** A hash of two integers and a salt to [0, 1). */
export function hash01(a: number, b: number, salt = 0): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(salt | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export interface RainBox { w: number; d: number; h: number }
/** The air the rain falls through around the focus, metres: wide enough to fill the diorama frame, tall enough to leave the top edge. */
export const RAIN_BOX: RainBox = { w: 46, d: 40, h: 22 };
/** Strokes at full rain; fewer as the rain thins. */
export const RAIN_MAX = 1500;
/** How fast a stroke falls, m/s: paper falls slowly. */
export const RAIN_FALL_MS = 7.5;

/** Position of rain stroke i at `time`, wrapped into the box around (fx, fz); y is metres above the ground reference. */
export function rainStroke(i: number, time: number, fx: number, fz: number, box: RainBox = RAIN_BOX): { x: number; y: number; z: number; tilt: number; len: number; pal: number } {
  const u = hash01(i, 1, 11), v = hash01(i, 2, 11), p = hash01(i, 3, 11), s = hash01(i, 4, 11);
  const wrap = (x: number, c: number, w: number) => c + ((((x - c + w / 2) % w) + w) % w) - w / 2;
  const y = box.h - ((p * box.h + time * RAIN_FALL_MS * (0.85 + 0.3 * s)) % box.h);
  return {
    x: wrap(u * box.w * 4, fx, box.w) , y, z: wrap(v * box.d * 4, fz, box.d),
    tilt: 0.12 + 0.1 * s, len: 0.8 + 0.5 * hash01(i, 5, 11), pal: hash01(i, 6, 11),
  };
}

export const MIST_CELL_M = 13;
export const MIST_RADIUS_M = 56;
/** Sails keep this far from the hero: they fold flat when he comes closer and stand again once he is past MIST_CLEAR_M. */
export const MIST_KEEP_OUT_M = 4.5;
export const MIST_CLEAR_M = 7;
export interface MistCell { key: string; x: number; z: number; yaw: number; height: number; layers: number; seed: number }

/**
 * The mist sails around (fx, fz): each cell of the world grid holds at most one, placed and turned by its hash, so a
 * sail stays where it stands as the hero walks and a thicker mist only adds sails (never moves them).
 */
export function mistCellsNear(fx: number, fz: number, amount: number, radius = MIST_RADIUS_M): MistCell[] {
  const out: MistCell[] = [];
  if (amount < 0.05) return out;
  const density = Math.min(0.8, 0.18 + amount * 0.62);
  const i0 = Math.floor((fx - radius) / MIST_CELL_M), i1 = Math.floor((fx + radius) / MIST_CELL_M);
  const j0 = Math.floor((fz - radius) / MIST_CELL_M), j1 = Math.floor((fz + radius) / MIST_CELL_M);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    if (hash01(i, j, 21) > density) continue;
    const x = (i + 0.15 + 0.7 * hash01(i, j, 22)) * MIST_CELL_M, z = (j + 0.15 + 0.7 * hash01(i, j, 23)) * MIST_CELL_M;
    if (Math.hypot(x - fx, z - fz) > radius) continue;
    out.push({
      key: `${i},${j}`, x, z, yaw: hash01(i, j, 24) * Math.PI * 2,
      height: 2.6 + 1.6 * hash01(i, j, 25), layers: hash01(i, j, 26) > 0.55 ? 3 : 2, seed: Math.floor(hash01(i, j, 27) * 1000),
    });
  }
  return out;
}
