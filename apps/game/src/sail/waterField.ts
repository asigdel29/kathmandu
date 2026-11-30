/**
 * The valley's water as a lookup: the water polygons the pipeline writes per tile (a triangle soup at the water's
 * level), hashed into a coarse grid. Answers "is this point water", "at what level", "where is the nearest water" and
 * "which way does it flow": a river has a long axis with a downstream end, a lake or a pond has no current.
 * Pure data and maths: no three.js, no DOM.
 */
export interface XZ { x: number; z: number }

interface Tri { ax: number; az: number; bx: number; bz: number; cx: number; cz: number; y: number; mx: number; mz: number; area: number }

const CELL_M = 16;
/** Radius round a boat over which the local shape of the water is read to find a river's axis, m. */
const AXIS_RADIUS_M = 70;
/** The long axis must be this many times the short one before the water counts as a river (a lake is roundish). */
export const RIVER_ANISOTROPY = 2.2;
/** Peak current of a river, m/s. */
export const RIVER_SPEED_MS = 0.8;

const key = (i: number, j: number) => `${i},${j}`;
const cellOf = (v: number) => Math.floor(v / CELL_M);

/** What a boat asks of the water. */
export interface WaterQuery {
  contains(x: number, z: number): boolean;
  levelAt(x: number, z: number): number | undefined;
  /** Current at a point, m/s (zero in still water). */
  flowAt(x: number, z: number): XZ;
}

export class WaterField implements WaterQuery {
  private grid = new Map<string, Tri[]>();
  private owned = new Map<string, string[]>();
  private tileTris = new Map<string, Set<Tri>>();
  /** Where a river drains to (world XZ): the downstream end of every river's axis points toward it. */
  outlet: XZ = { x: 0, z: 0 };

  /** Register a tile's water: 9 floats per triangle (x, y, z of each corner), in world coordinates. Replaces the tile's earlier triangles. */
  setTile(id: string, tris: Float32Array): void {
    this.removeTile(id);
    const keys = new Set<string>();
    const mine = new Set<Tri>();
    for (let t = 0; t + 8 < tris.length; t += 9) {
      const ax = tris[t]!, ay = tris[t + 1]!, az = tris[t + 2]!, bx = tris[t + 3]!, bz = tris[t + 5]!, cx = tris[t + 6]!, cz = tris[t + 8]!;
      const area = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
      if (area < 1e-6) continue;
      const tri: Tri = { ax, az, bx, bz, cx, cz, y: (ay + tris[t + 4]! + tris[t + 7]!) / 3, mx: (ax + bx + cx) / 3, mz: (az + bz + cz) / 3, area };
      mine.add(tri);
      for (let i = cellOf(Math.min(ax, bx, cx)); i <= cellOf(Math.max(ax, bx, cx)); i++) {
        for (let j = cellOf(Math.min(az, bz, cz)); j <= cellOf(Math.max(az, bz, cz)); j++) {
          const k = key(i, j);
          let cell = this.grid.get(k);
          if (!cell) { cell = []; this.grid.set(k, cell); }
          cell.push(tri);
          keys.add(k);
        }
      }
    }
    this.owned.set(id, [...keys]);
    this.tileTris.set(id, mine);
  }

  removeTile(id: string): void {
    const set = this.tileTris.get(id);
    if (!set) return;
    for (const k of this.owned.get(id) ?? []) {
      const cell = this.grid.get(k);
      if (!cell) continue;
      const rest = cell.filter((t) => !set.has(t));
      if (rest.length) this.grid.set(k, rest); else this.grid.delete(k);
    }
    this.owned.delete(id); this.tileTris.delete(id);
  }

  get tileCount(): number { return this.tileTris.size; }

  private triAt(x: number, z: number): Tri | undefined {
    const cell = this.grid.get(key(cellOf(x), cellOf(z)));
    if (!cell) return undefined;
    for (const t of cell) {
      const d = (t.bz - t.cz) * (t.ax - t.cx) + (t.cx - t.bx) * (t.az - t.cz);
      if (Math.abs(d) < 1e-9) continue;
      const a = ((t.bz - t.cz) * (x - t.cx) + (t.cx - t.bx) * (z - t.cz)) / d;
      const b = ((t.cz - t.az) * (x - t.cx) + (t.ax - t.cx) * (z - t.cz)) / d;
      const c = 1 - a - b;
      if (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) return t;
    }
    return undefined;
  }

  contains(x: number, z: number): boolean { return this.triAt(x, z) !== undefined; }

  levelAt(x: number, z: number): number | undefined { return this.triAt(x, z)?.y; }

  /** The centroid of the water triangle nearest to a point within `maxDist` m, with that distance. */
  nearest(x: number, z: number, maxDist: number): (XZ & { y: number; d: number }) | undefined {
    const r = Math.ceil(maxDist / CELL_M);
    const ci = cellOf(x), cj = cellOf(z);
    let best: (XZ & { y: number; d: number }) | undefined;
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      for (const t of this.grid.get(key(i, j)) ?? []) {
        const d = Math.hypot(t.mx - x, t.mz - z);
        if (d <= maxDist && (!best || d < best.d)) best = { x: t.mx, z: t.mz, y: t.y, d };
      }
    }
    return best;
  }

  /** Shape of the water round a point: its long axis (unit, sign arbitrary) and how many times longer than wide it is (1 when there is too little water to say). */
  axisAt(x: number, z: number, radius = AXIS_RADIUS_M): { axis: XZ; ratio: number; n: number } {
    const r = Math.ceil(radius / CELL_M);
    const ci = cellOf(x), cj = cellOf(z);
    const seen = new Set<Tri>();
    let w = 0, mx = 0, mz = 0;
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      for (const t of this.grid.get(key(i, j)) ?? []) {
        if (seen.has(t) || Math.hypot(t.mx - x, t.mz - z) > radius) continue;
        seen.add(t); w += t.area; mx += t.mx * t.area; mz += t.mz * t.area;
      }
    }
    if (seen.size < 3 || w <= 0) return { axis: { x: 0, z: 1 }, ratio: 1, n: seen.size };
    mx /= w; mz /= w;
    let sxx = 0, sxz = 0, szz = 0;
    for (const t of seen) {
      // each triangle counts by its area at its corners, so a long thin sliver shows its length
      for (const [px, pz] of [[t.ax, t.az], [t.bx, t.bz], [t.cx, t.cz]] as const) {
        const dx = px - mx, dz = pz - mz, k = t.area / 3;
        sxx += dx * dx * k; sxz += dx * dz * k; szz += dz * dz * k;
      }
    }
    sxx /= w; sxz /= w; szz /= w;
    const tr = sxx + szz, det = sxx * szz - sxz * sxz, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const l1 = tr / 2 + disc, l2 = Math.max(tr / 2 - disc, 1);
    const theta = 0.5 * Math.atan2(2 * sxz, sxx - szz);
    return { axis: { x: Math.cos(theta), z: Math.sin(theta) }, ratio: Math.sqrt(Math.max(l1, 1) / l2), n: seen.size };
  }

  /** The current at a point: along the river's axis toward the outlet, strongest where the water is longest and thinnest; zero in lakes and ponds and off the water. */
  flowAt(x: number, z: number): XZ {
    if (!this.contains(x, z)) return { x: 0, z: 0 };
    const { axis, ratio } = this.axisAt(x, z);
    if (ratio < RIVER_ANISOTROPY) return { x: 0, z: 0 };
    const toOut = { x: this.outlet.x - x, z: this.outlet.z - z };
    const s = Math.sign(axis.x * toOut.x + axis.z * toOut.z) || 1;
    const speed = RIVER_SPEED_MS * Math.min(1, (ratio - RIVER_ANISOTROPY) / 2);
    return { x: axis.x * s * speed, z: axis.z * s * speed };
  }
}
