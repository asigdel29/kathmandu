import type { GroundBox, WallGrid } from './walls.ts';

/** The body, as the hero has always had it: a capsule 0.35 m in radius whose centre is 0.9 m above the feet. */
export const WALKER = {
  radius: 0.35,
  /** Air kept between the body and a wall. */
  skin: 0.05,
  /** Centre of the body above the feet, m. */
  centre: 0.9,
  /** Standing height, m. */
  height: 1.8,
  /** The highest step a foot climbs without a jump. */
  step: 0.45,
  /** How far below the feet the ground may fall away and still be walked down rather than fallen from. */
  snap: 0.4,
  /** The steepest slope walked up, as rise over run (50 degrees). */
  slope: Math.tan((50 * Math.PI) / 180),
} as const;

/** Longest stretch walked in one go: well under the body's radius, so no wall is ever stepped over. */
const MAX_SUBSTEP_M = 0.12;
/** How far past a step the ground is looked at: a step is a step only when there is a landing behind it. */
const LANDING_M = 0.25;

/** A walker who can get this far from a place, past the walls, is not shut in there, m. */
export const WAY_OUT_M = 15;
/** Squares of the search for that way, m: less than twice the body's radius, so it never steps over a wall. */
const SQUARE_M = 0.6;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** World height of the surface under (x, z), or undefined where nothing is loaded. */
export type GroundFn = (x: number, z: number) => number | undefined;

/** The walls and the movers a walker meets: one grid per tile or hero, and the boxes of the vehicles. */
export class WalkWorld {
  readonly grids = new Map<string, WallGrid>();
  /** The vehicles near a point (parked ones and the traffic's): asked for at each push. */
  boxes?: (x: number, z: number, r: number) => readonly GroundBox[];

  set(key: string, grid: WallGrid): void { this.grids.set(key, grid); }
  remove(key: string): void { this.grids.delete(key); }
  has(key: string): boolean { return this.grids.has(key); }
  get size(): number { return this.grids.size; }

  /** Is (x, z) inside the outline of a building (or a hero's solid) for a body spanning [yLo, yHi]? */
  inside(x: number, z: number, yLo: number, yHi: number): boolean {
    for (const g of this.grids.values()) if (g.inside(x, z, yLo, yHi)) return true;
    return false;
  }

  /** Is the circle (x, z, r) clear of every wall that meets the body span [yLo, yHi]? */
  clear(x: number, z: number, r: number, yLo: number, yHi: number): boolean {
    for (const g of this.grids.values()) if (!g.clear(x, z, r, yLo, yHi)) return false;
    return true;
  }

  /**
   * Is a walker at (x, z) shut in: is there no way, past the walls and past what `solid` takes, to a place `WAY_OUT_M` away?
   * This asks what a player needs, where `inside` only reads outlines, which in the mapped city overlap and do not all close.
   * The search goes outwards first, so open ground is answered in a few dozen squares. A caller that asks of many places at one
   * time passes one `shut` set, so that each closed place is searched one time.
   */
  shutIn(x: number, z: number, feet: number, ground: GroundFn, solid?: (x: number, z: number) => boolean, shut?: Set<number>): boolean {
    // one number for the square of the world a place falls in
    const key = (px: number, pz: number) => Math.round(px / SQUARE_M) * 1e6 + Math.round(pz / SQUARE_M);
    if (shut?.has(key(x, z))) return true;
    const n = Math.ceil(WAY_OUT_M / SQUARE_M), w = 2 * n + 3, seen = new Uint8Array(w * w);
    // a body that overlaps a wall is first pushed to its side of it, as the walker is
    const from = { x, z };
    this.push(x, z, WALKER.radius, feet + WALKER.step, feet + WALKER.height, from);
    const open: [number, number][] = [[0, 0]], all: [number, number][] = [[0, 0]];
    seen[(n + 1) * w + n + 1] = 1;
    while (open.length) {
      const [i, j] = open.pop()!;
      if (i * i + j * j >= n * n) return false;
      // the squares that lead away go on the stack last, so they come off first
      for (const away of [false, true]) for (const [di, dj] of SIDES) {
        if (di * i + dj * j > 0 !== away) continue;
        const a = i + di, b = j + dj, k = (a + n + 1) * w + b + n + 1;
        if (seen[k]) continue;
        seen[k] = 1;
        const px = from.x + a * SQUARE_M, pz = from.z + b * SQUARE_M;
        if (solid?.(px, pz)) continue;
        const y = ground(px, pz) ?? feet;
        if (!this.clear(px, pz, WALKER.radius, y + WALKER.step, y + WALKER.height)) continue;
        open.push([a, b]);
        all.push([a, b]);
      }
    }
    if (shut) for (const [i, j] of all) shut.add(key(from.x + i * SQUARE_M, from.z + j * SQUARE_M));
    return true;
  }

  /** Push the circle (x, z, r) out of the walls and boxes that meet the body span [yLo, yHi]; the result is written to `out`. */
  push(x: number, z: number, r: number, yLo: number, yHi: number, out: { x: number; z: number }): boolean {
    out.x = x; out.z = z;
    let moved = false;
    const boxes = this.boxes?.(x, z, r + 0.5);
    for (let pass = 0; pass < 2; pass++) {
      let hit = false;
      for (const g of this.grids.values()) if (g.near(out.x, out.z, r + 0.5) && g.push(out.x, out.z, r, yLo, yHi, scratch)) { out.x = scratch.x; out.z = scratch.z; hit = true; }
      if (boxes) for (const b of boxes) if (yLo < b.top && pushOutOfBox(out, b, r)) hit = true;
      if (!hit) break;
      moved = true;
    }
    return moved;
  }
}
const scratch = { x: 0, z: 0 };

/** Push a circle out of an oriented box (forward = (sin yaw, cos yaw)). */
export function pushOutOfBox(p: { x: number; z: number }, b: GroundBox, r: number): boolean {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  const dx = p.x - b.x, dz = p.z - b.z;
  // local axes: right = (cos, -sin), forward = (sin, cos)
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const cx = Math.max(-b.halfWidth, Math.min(b.halfWidth, lx)), cz = Math.max(-b.halfLength, Math.min(b.halfLength, lz));
  let nx = lx - cx, nz = lz - cz;
  const d2 = nx * nx + nz * nz;
  let ox: number, oz: number;
  if (d2 >= r * r) return false;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    ox = (nx / d) * (r - d); oz = (nz / d) * (r - d);
  } else {
    // the centre is inside the box: leave by the nearest face
    const px = b.halfWidth - Math.abs(lx), pz = b.halfLength - Math.abs(lz);
    if (px < pz) { nx = lx < 0 ? -1 : 1; ox = nx * (px + r); oz = 0; } else { nz = lz < 0 ? -1 : 1; ox = 0; oz = nz * (pz + r); }
  }
  // back to the world: x = lx * c + lz * s, z = -lx * s + lz * c
  p.x += ox * c + oz * s; p.z += -ox * s + oz * c;
  return true;
}

/**
 * The hero on foot, without a physics engine: the ground under his feet (terrain and a hero's terraces and stairs), the walls of
 * the buildings (a 2D outline grid) and the boxes of the vehicles. He slides along a wall, steps up a kerb or a stair of up to
 * 0.45 m, climbs a slope up to 50 degrees, walks down what is within 0.4 m of his feet and falls from the rest.
 */
export class KinematicWalker {
  /** Body centre, world metres. */
  x = 0; y = 0; z = 0;
  private _grounded = false;
  /** Set down where he is shut in: walls let him through until he is on open ground. */
  private ghost = false;
  /** Where open ground was last looked for, so that a walk through walls does not search at every stretch. */
  private lookedX = 0; private lookedZ = 0;
  private out = { x: 0, z: 0 };

  constructor(private world: WalkWorld, private ground: GroundFn) {}

  get grounded(): boolean { return this._grounded; }
  /** Walking out of a place he was set down in and is shut in (walls do not stop him until he is out). */
  get inBuilding(): boolean { return this.ghost; }

  /**
   * Stand the body at (x, y, z). Set down where he is shut in (a house, a closed gap between houses) he walks through walls
   * until he is on open ground, and then they hold.
   */
  set(x: number, y: number, z: number): void {
    this.x = x; this.y = y; this.z = z; this._grounded = false;
    const feet = y - WALKER.centre;
    this.ghost = this.world.shutIn(x, z, feet, this.ground);
    this.lookedX = x; this.lookedZ = z;
  }

  /**
   * Move by (mx, dy, mz) as far as the world allows and return what was covered. `dy` is the wanted vertical move this frame
   * (gravity and a jump are the caller's); a downward one that ends within reach of the ground lands or walks down.
   */
  move(mx: number, dy: number, mz: number, into = { x: 0, y: 0, z: 0 }): { x: number; y: number; z: number } {
    const x0 = this.x, y0 = this.y, z0 = this.z;
    let feet = this.y - WALKER.centre;
    const dist = Math.hypot(mx, mz);
    const n = Math.max(1, Math.ceil(dist / MAX_SUBSTEP_M));
    const sx = mx / n, sz = mz / n;
    const walking = this._grounded && dy <= 0;
    for (let i = 0; i < n && dist > 0; i++) feet = this.stepAcross(sx, sz, feet, walking);
    // vertical: land, walk down, or be in the air
    const g = this.ground(this.x, this.z);
    let grounded: boolean;
    if (g === undefined) { grounded = false; } // no ground loaded here: hold the height
    else if (feet + dy <= g + 1e-4) { feet = g; grounded = dy <= 0; }
    else if (walking && feet - g <= WALKER.snap) { feet = g; grounded = true; }
    else { feet += dy; grounded = false; }
    this._grounded = grounded;
    this.y = feet + WALKER.centre;
    into.x = this.x - x0; into.y = this.y - y0; into.z = this.z - z0;
    return into;
  }

  /** One short horizontal stretch: the wanted step, else a slide along one axis. Returns the feet height after it. */
  private stepAcross(sx: number, sz: number, feet: number, walking: boolean): number {
    const x = this.x, z = this.z;
    const tries: [number, number][] = [[x + sx, z + sz]];
    if (Math.abs(sx) > Math.abs(sz)) tries.push([x + sx, z], [x, z + sz]); else tries.push([x, z + sz], [x + sx, z]);
    for (const [nx, nz] of tries) {
      if (nx === x && nz === z) continue;
      if (this.ghost) { this.out.x = nx; this.out.z = nz; } else this.world.push(nx, nz, WALKER.radius + WALKER.skin, feet + WALKER.step, feet + WALKER.height, this.out);
      const px = this.out.x, pz = this.out.z;
      const g = this.ground(px, pz);
      if (g === undefined) continue;
      const rise = g - feet;
      if (rise > 0 && !this.climbable(rise, x, z, px, pz, g)) continue;
      this.x = px; this.z = pz;
      if (this.ghost) this.lookForOpenGround(feet);
      // on foot the feet follow the ground up and down (a drop past `snap` is left to the fall); in the air they only rise onto a step
      if (walking) return -rise > WALKER.snap ? feet : g;
      return rise > 0 ? g : feet;
    }
    return feet;
  }

  /** End the walk through walls at the first place where the body is clear of them and not shut in. */
  private lookForOpenGround(feet: number): void {
    const { x, z } = this;
    if (Math.hypot(x - this.lookedX, z - this.lookedZ) < SQUARE_M || !this.world.clear(x, z, WALKER.radius + WALKER.skin, feet + WALKER.step, feet + WALKER.height)) return;
    this.lookedX = x; this.lookedZ = z;
    this.ghost = this.world.shutIn(x, z, feet, this.ground);
  }

  /** Is a rise of `rise` metres between (x0, z0) and (x1, z1) a slope or a step the body takes? */
  private climbable(rise: number, x0: number, z0: number, x1: number, z1: number, g: number): boolean {
    const run = Math.hypot(x1 - x0, z1 - z0);
    if (rise <= run * WALKER.slope + 1e-4) return true;
    if (rise > WALKER.step) return false;
    // a step needs a landing: ground that goes on level (or gently) behind its edge
    const k = run > 1e-6 ? LANDING_M / run : 0;
    const g2 = this.ground(x1 + (x1 - x0) * k, z1 + (z1 - z0) * k);
    return g2 === undefined || g2 - g <= LANDING_M * WALKER.slope + 1e-4;
  }
}
