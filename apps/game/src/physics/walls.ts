/**
 * Walls for the walker: the outline of every building (and of a paper hero's solids) as 2D segments with a height span,
 * bucketed in a coarse grid, one grid per tile or hero. No physics engine: the hero on foot pushes out of these.
 *
 * A segment is `ax, az, bx, bz, yLo, yHi` (world metres). It blocks a walker whose body spans [feet + step, feet + height]
 * when `yHi` is above the low end and `yLo` below the high end: the kerb a foot clears is no wall, a roof over the head is none either.
 */

/** Metres per grid cell: a body is under a metre across, a wall a few metres long. */
const CELL_M = 6;

/** Floats per segment. */
const STRIDE = 6;

/** A triangle counts as a wall when its normal is this close to horizontal (|n.y| below). */
const WALL_NORMAL_Y = 0.3;
/** Quantum of the de-duplication key, metres. */
const DEDUPE_M = 0.05;

/** Do the segments a-b and c-d cross (touching counts)? */
function crosses(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = side(ax, az, bx, bz, cx, cz), d2 = side(ax, az, bx, bz, dx, dz), d3 = side(cx, cz, dx, dz, ax, az), d4 = side(cx, cz, dx, dz, bx, bz);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** A grid's index as plain arrays: what a worker builds and hands over, so the main thread does not index the walls again. */
export interface GridParts { minX: number; minZ: number; maxX: number; maxZ: number; cols: number; rows: number; start: Uint32Array; items: Uint32Array }

export class WallGrid {
  readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number;
  private readonly cols: number; private readonly rows: number;
  private readonly start: Uint32Array; private readonly items: Uint32Array;

  /**
   * `segs`: `STRIDE` floats per segment. `outline`: the walls this grid was cut from, which still tell the inside of a building from the outside.
   * `parts`: the index of these very segments, built elsewhere (`parts()` of a grid made in a worker): it is taken as it is.
   */
  constructor(readonly segs: Float32Array, private readonly outline?: WallGrid, parts?: GridParts) {
    if (parts) {
      this.minX = parts.minX; this.minZ = parts.minZ; this.maxX = parts.maxX; this.maxZ = parts.maxZ;
      this.cols = parts.cols; this.rows = parts.rows; this.start = parts.start; this.items = parts.items;
      return;
    }
    const n = segs.length / STRIDE;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      x0 = Math.min(x0, segs[o]!, segs[o + 2]!); x1 = Math.max(x1, segs[o]!, segs[o + 2]!);
      z0 = Math.min(z0, segs[o + 1]!, segs[o + 3]!); z1 = Math.max(z1, segs[o + 1]!, segs[o + 3]!);
    }
    if (n === 0) { x0 = z0 = 0; x1 = z1 = -1; }
    this.minX = x0; this.minZ = z0; this.maxX = x1; this.maxZ = z1;
    this.cols = n === 0 ? 0 : Math.floor((x1 - x0) / CELL_M) + 1;
    this.rows = n === 0 ? 0 : Math.floor((z1 - z0) / CELL_M) + 1;
    const counts = new Uint32Array(this.cols * this.rows + 1);
    const each = (fn: (cell: number, i: number) => void) => {
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE;
        const c0 = Math.floor((Math.min(segs[o]!, segs[o + 2]!) - x0) / CELL_M), c1 = Math.floor((Math.max(segs[o]!, segs[o + 2]!) - x0) / CELL_M);
        const r0 = Math.floor((Math.min(segs[o + 1]!, segs[o + 3]!) - z0) / CELL_M), r1 = Math.floor((Math.max(segs[o + 1]!, segs[o + 3]!) - z0) / CELL_M);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fn(r * this.cols + c, i);
      }
    };
    each((cell) => { counts[cell + 1]!++; });
    for (let k = 1; k < counts.length; k++) counts[k]! += counts[k - 1]!;
    this.start = counts;
    this.items = new Uint32Array(counts[counts.length - 1]!);
    const fill = counts.slice(0, counts.length - 1);
    each((cell, i) => { this.items[fill[cell]!++] = i; });
  }

  get count(): number { return this.segs.length / STRIDE; }

  /** These walls with none left out for a street: what the rigid-body world collides with. */
  get full(): WallGrid { return this.outline ?? this; }

  /** The index of this grid, to hand to a `WallGrid` built over the same segments elsewhere. */
  parts(): GridParts { return { minX: this.minX, minZ: this.minZ, maxX: this.maxX, maxZ: this.maxZ, cols: this.cols, rows: this.rows, start: this.start, items: this.items }; }

  /**
   * The same walls without those a street runs through: `streets` is 4 floats per street (ax, az, bx, bz, world metres) and a wall
   * that crosses one is dropped. The footprints and the roads are mapped separately and overlap where a lane runs under a house or
   * through a gate; a hero who walks the lane must not meet a wall in it.
   */
  without(streets: ArrayLike<number>): WallGrid {
    const n = this.count, drop = new Uint8Array(n);
    let dropped = 0;
    const s = this.segs;
    for (let e = 0; e + 3 < streets.length; e += 4) {
      const ax = streets[e]!, az = streets[e + 1]!, bx = streets[e + 2]!, bz = streets[e + 3]!;
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - this.minX) / CELL_M)), c1 = Math.min(this.cols - 1, Math.floor((Math.max(ax, bx) - this.minX) / CELL_M));
      const r0 = Math.max(0, Math.floor((Math.min(az, bz) - this.minZ) / CELL_M)), r1 = Math.min(this.rows - 1, Math.floor((Math.max(az, bz) - this.minZ) / CELL_M));
      for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
        const cell = row * this.cols + col;
        for (let k = this.start[cell]!; k < this.start[cell + 1]!; k++) {
          const i = this.items[k]!;
          if (drop[i]) continue;
          const o = i * STRIDE;
          if (crosses(ax, az, bx, bz, s[o]!, s[o + 1]!, s[o + 2]!, s[o + 3]!)) { drop[i] = 1; dropped++; }
        }
      }
    }
    if (dropped === 0) return this;
    const kept = new Float32Array((n - dropped) * STRIDE);
    for (let i = 0, j = 0; i < n; i++) if (!drop[i]) { kept.set(s.subarray(i * STRIDE, i * STRIDE + STRIDE), j); j += STRIDE; }
    return new WallGrid(kept, this.outline ?? this);
  }

  /** Does the circle (x, z, r) reach this grid's box at all? */
  near(x: number, z: number, r: number): boolean { return this.cols > 0 && x + r >= this.minX && x - r <= this.maxX && z + r >= this.minZ && z - r <= this.maxZ; }

  /**
   * Push the circle (x, z, r) out of every wall whose span meets [yLo, yHi]. Writes the result into `out` and returns true when it moved.
   * A few passes settle a corner where two walls meet.
   */
  push(x: number, z: number, r: number, yLo: number, yHi: number, out: { x: number; z: number }): boolean {
    out.x = x; out.z = z;
    if (!this.near(x, z, r + 0.5)) return false;
    let moved = false;
    const s = this.segs;
    for (let pass = 0; pass < 4; pass++) {
      let hit = false;
      const c0 = Math.max(0, Math.floor((out.x - r - this.minX) / CELL_M)), c1 = Math.min(this.cols - 1, Math.floor((out.x + r - this.minX) / CELL_M));
      const r0 = Math.max(0, Math.floor((out.z - r - this.minZ) / CELL_M)), r1 = Math.min(this.rows - 1, Math.floor((out.z + r - this.minZ) / CELL_M));
      for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
        const cell = row * this.cols + col;
        for (let k = this.start[cell]!; k < this.start[cell + 1]!; k++) {
          const o = this.items[k]! * STRIDE;
          if (s[o + 5]! <= yLo || s[o + 4]! >= yHi) continue;
          const ax = s[o]!, az = s[o + 1]!, ex = s[o + 2]! - ax, ez = s[o + 3]! - az;
          const len2 = ex * ex + ez * ez;
          let t = len2 > 1e-12 ? ((out.x - ax) * ex + (out.z - az) * ez) / len2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = out.x - (ax + ex * t), dz = out.z - (az + ez * t);
          const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          const d = Math.sqrt(d2);
          // on the line itself (a wall slipped through): leave by the wall's own normal
          const nx = d > 1e-6 ? dx / d : len2 > 1e-12 ? -ez / Math.sqrt(len2) : 1;
          const nz = d > 1e-6 ? dz / d : len2 > 1e-12 ? ex / Math.sqrt(len2) : 0;
          out.x += nx * (r - d); out.z += nz * (r - d);
          hit = moved = true;
        }
      }
      if (!hit) break;
    }
    return moved;
  }

  /**
   * Is (x, z) inside a closed outline of walls whose span meets [yLo, yHi]? Even-odd count of the walls a ray along +x crosses; a wall
   * is counted in the one cell its crossing falls in, so a wall that spans several cells is counted once.
   */
  inside(x: number, z: number, yLo: number, yHi: number): boolean {
    if (this.outline) return this.outline.inside(x, z, yLo, yHi);
    if (this.cols === 0 || z < this.minZ || z > this.maxZ || x > this.maxX) return false;
    const s = this.segs;
    const row = Math.min(this.rows - 1, Math.floor((z - this.minZ) / CELL_M));
    let crossings = 0;
    for (let col = Math.max(0, Math.floor((x - this.minX) / CELL_M)); col < this.cols; col++) {
      const cell = row * this.cols + col;
      for (let k = this.start[cell]!; k < this.start[cell + 1]!; k++) {
        const o = this.items[k]! * STRIDE;
        if (s[o + 5]! <= yLo || s[o + 4]! >= yHi) continue;
        const az = s[o + 1]!, bz = s[o + 3]!;
        if ((az > z) === (bz > z)) continue;
        const ix = s[o]! + ((z - az) / (bz - az)) * (s[o + 2]! - s[o]!);
        if (ix <= x || Math.min(this.cols - 1, Math.floor((ix - this.minX) / CELL_M)) !== col) continue;
        crossings++;
      }
    }
    return (crossings & 1) === 1;
  }

  /**
   * In how many of the four directions does a ray from (x, z) cross an odd number of walls: 4 well inside a drawn building, 0 well
   * outside. For choosing where to put a player, where one ray (`inside`) is not enough: the outlines of a tile's buildings do
   * not all close, and a ray that passes such a gap far away reads an open road as a house.
   */
  oddSides(x: number, z: number, yLo: number, yHi: number): number {
    if (this.outline) return this.outline.oddSides(x, z, yLo, yHi);
    if (this.cols === 0 || x < this.minX || x > this.maxX || z < this.minZ || z > this.maxZ) return 0;
    const [east, west] = this.crossings(0, x, z, yLo, yHi), [south, north] = this.crossings(1, z, x, yLo, yHi);
    return (east & 1) + (west & 1) + (south & 1) + (north & 1);
  }

  /**
   * The walls crossed past `u` and before it on the line at `v`, along x (`axis` 0, `u` is x) or along z (`axis` 1). A wall is
   * counted in the one cell its crossing falls in, so a wall that spans several cells is counted once.
   */
  private crossings(axis: 0 | 1, u: number, v: number, yLo: number, yHi: number): [number, number] {
    const s = this.segs, other = 1 - axis;
    const minU = axis ? this.minZ : this.minX, minV = axis ? this.minX : this.minZ;
    const cells = axis ? this.rows : this.cols, lines = axis ? this.cols : this.rows;
    const line = Math.min(lines - 1, Math.floor((v - minV) / CELL_M));
    let past = 0, before = 0;
    for (let c = 0; c < cells; c++) {
      const cell = axis ? c * this.cols + line : line * this.cols + c;
      for (let k = this.start[cell]!; k < this.start[cell + 1]!; k++) {
        const o = this.items[k]! * STRIDE;
        if (s[o + 5]! <= yLo || s[o + 4]! >= yHi) continue;
        const av = s[o + other]!, bv = s[o + 2 + other]!;
        if ((av > v) === (bv > v)) continue;
        const iu = s[o + axis]! + ((v - av) / (bv - av)) * (s[o + 2 + axis]! - s[o + axis]!);
        if (Math.floor((iu - minU) / CELL_M) !== c) continue;
        if (iu > u) past++; else before++;
      }
    }
    return [past, before];
  }

  /** Is the circle (x, z, r) clear of every wall whose span meets [yLo, yHi]? */
  clear(x: number, z: number, r: number, yLo: number, yHi: number): boolean {
    if (!this.near(x, z, r)) return true;
    const s = this.segs;
    const c0 = Math.max(0, Math.floor((x - r - this.minX) / CELL_M)), c1 = Math.min(this.cols - 1, Math.floor((x + r - this.minX) / CELL_M));
    const r0 = Math.max(0, Math.floor((z - r - this.minZ) / CELL_M)), r1 = Math.min(this.rows - 1, Math.floor((z + r - this.minZ) / CELL_M));
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
      const cell = row * this.cols + col;
      for (let k = this.start[cell]!; k < this.start[cell + 1]!; k++) {
        const o = this.items[k]! * STRIDE;
        if (s[o + 5]! <= yLo || s[o + 4]! >= yHi) continue;
        const ax = s[o]!, az = s[o + 1]!, ex = s[o + 2]! - ax, ez = s[o + 3]! - az;
        const len2 = ex * ex + ez * ez;
        let t = len2 > 1e-12 ? ((x - ax) * ex + (z - az) * ez) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - (ax + ex * t), dz = z - (az + ez * t);
        if (dx * dx + dz * dz < r * r) return false;
      }
    }
    return true;
  }
}

/** An oriented box on the ground, for what moves: a parked vehicle, a car of the traffic. */
export interface GroundBox { x: number; z: number; yaw: number; halfWidth: number; halfLength: number; top: number }

/**
 * Collects wall segments: `triangle` takes world-space triangles and keeps the upright ones, `ring` takes a closed outline.
 * `grid()` freezes the lot into a WallGrid.
 */
export class WallBuilder {
  private out: number[] = [];
  private seen = new Set<string>();

  segment(ax: number, az: number, bx: number, bz: number, yLo: number, yHi: number): void {
    if (Math.abs(ax - bx) + Math.abs(az - bz) < 1e-4) return;
    const q = (v: number) => Math.round(v / DEDUPE_M);
    const a = `${q(ax)},${q(az)}`, b = `${q(bx)},${q(bz)}`;
    const key = `${a < b ? a : b}|${a < b ? b : a}|${q(yLo)}|${q(yHi)}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.out.push(ax, az, bx, bz, yLo, yHi);
  }

  /** A triangle in world coordinates (9 floats from `at`). Kept when it stands upright: its horizontal extent becomes the segment. */
  triangle(p: ArrayLike<number>, at: number): void {
    const ux = p[at + 3]! - p[at]!, uy = p[at + 4]! - p[at + 1]!, uz = p[at + 5]! - p[at + 2]!;
    const vx = p[at + 6]! - p[at]!, vy = p[at + 7]! - p[at + 1]!, vz = p[at + 8]! - p[at + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9 || Math.abs(ny) / len > WALL_NORMAL_Y) return;
    // the two corners farthest apart on the ground carry the wall; the third lies on or above that line
    let best = -1, i0 = 0, j0 = 1;
    for (const [i, j] of [[0, 1], [1, 2], [0, 2]] as const) {
      const d = (p[at + i * 3]! - p[at + j * 3]!) ** 2 + (p[at + i * 3 + 2]! - p[at + j * 3 + 2]!) ** 2;
      if (d > best) { best = d; i0 = i; j0 = j; }
    }
    const yLo = Math.min(p[at + 1]!, p[at + 4]!, p[at + 7]!), yHi = Math.max(p[at + 1]!, p[at + 4]!, p[at + 7]!);
    this.segment(p[at + i0 * 3]!, p[at + i0 * 3 + 2]!, p[at + j0 * 3]!, p[at + j0 * 3 + 2]!, yLo, yHi);
  }

  /** A closed outline of (x, z) points, a solid from `yLo` to `yHi`. */
  ring(points: readonly (readonly [number, number])[], yLo: number, yHi: number): void {
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!, b = points[(i + 1) % points.length]!;
      this.segment(a[0], a[1], b[0], b[1], yLo, yHi);
    }
  }

  get count(): number { return this.out.length / STRIDE; }

  grid(): WallGrid { return new WallGrid(new Float32Array(this.out)); }
}
