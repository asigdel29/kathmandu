/**
 * The far range as stepped contour card, drawn on a smooth surface. The height field of the range rings
 * (packages/geo/src/range.ts) is resampled with a bicubic curve to a grid three times finer, so ridges and valleys are
 * smooth curves and not DEM cells; the mesh built here is that surface and nothing else. The cutting into layers
 * happens per pixel in the range shader (`Backdrop.ts`): the height is quantised to the layer's step, each level is a
 * flat card, and the cut edge falls exactly where the smooth surface crosses a level. So every layer has a smooth
 * silhouette on the screen and a crisp edge, at any distance, whatever the grid.
 *
 * The step grows with distance from the valley (docs/paper-spec.md SKY and RANGE); the shader reads the same `ZONES`.
 * The outer edges of each ring, and the hole where a finer ring covers a coarser one, get a skirt, so no crack ever
 * shows the sky through the model; a fine ring's height blends into the coarser ring's over its last few cells, so
 * there is no step at the seam either.
 *
 * Pure geometry, no three.js: `ContourBuilder` produces flat typed arrays and can run in slices so a frame is never
 * held up.
 */
import { BASE_ELEVATION_M, type RangeRing } from '@ktm/geo';

export interface Zone { /** zone covers ground nearer than this (m from the projection origin) */ to: number; /** layer step, m */ step: number }
/** 8 m in the valley as the valley page has it, then 40, 80 and 160 m going out: each a multiple of the one before. */
export const ZONES: readonly Zone[] = [{ to: 9_000, step: 8 }, { to: 18_000, step: 40 }, { to: 36_000, step: 80 }, { to: Infinity, step: 160 }];
/** How far a skirt hangs below the surface at an open edge of a ring, m. */
export const SKIRT_M = 900;
/** Each ring cell is cut into this many (per side) smooth sub-cells. */
export const REFINE = 3;
/** A fine ring's height blends into the coarser ring's over this many of its own cells at its border. */
export const BLEND_CELLS = 5;

export function stepAt(distance: number, zones: readonly Zone[] = ZONES): number {
  for (const z of zones) if (distance < z.to) return z.step;
  return zones[zones.length - 1]!.step;
}

/** The snow line (m): about 5,000 on a south face, 4,800 on a north one (spec: 4,800-5,200, lower on north faces). */
export function snowLine(north: number): number { return 5100 - 300 * Math.max(-1, Math.min(1, north)); }

/** Catmull-Rom through p1 (t = 0) and p2 (t = 1). */
const cr = (p0: number, p1: number, p2: number, p3: number, t: number): number =>
  p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));

/**
 * Smooth height (m a.s.l.) of a ring at a fractional sample position (`fx` columns, `fz` rows from sample 0, 0): a
 * bicubic through the samples, held between the lowest and highest of the cell's four corners so it never overshoots
 * (a summit keeps the height the pipeline gave it; no ripples beside a cliff).
 */
export function cubicAt(r: RangeRing, fx: number, fz: number): number {
  const cx = Math.max(0, Math.min(r.cols - 1, fx)), cz = Math.max(0, Math.min(r.rows - 1, fz));
  const c = Math.min(Math.floor(cx), r.cols - 2), q = Math.min(Math.floor(cz), r.rows - 2), tx = cx - c, tz = cz - q;
  // beyond the ring the curve carries on in a straight line, so the border cells are no flatter than the rest
  const S = (rr: number, cc: number): number => r.heights[rr * r.cols + cc]!;
  const H = (rr: number, cc: number): number => (cc < 0 ? 2 * S(rr, 0) - S(rr, 1) : cc > r.cols - 1 ? 2 * S(rr, r.cols - 1) - S(rr, r.cols - 2) : S(rr, cc));
  const row = (rr: number): number => {
    const at = (k: number): number => cr(H(k, c - 1), H(k, c), H(k, c + 1), H(k, c + 2), tx);
    return rr < 0 ? 2 * at(0) - at(1) : rr > r.rows - 1 ? 2 * at(r.rows - 1) - at(r.rows - 2) : at(rr);
  };
  const v = cr(row(q - 1), row(q), row(q + 1), row(q + 2), tz);
  const a = H(q, c), b = H(q, c + 1), d = H(q + 1, c), e = H(q + 1, c + 1);
  return Math.max(Math.min(a, b, d, e), Math.min(Math.max(a, b, d, e), v));
}

/** The smooth surface at a world point: the finest ring that holds it, undefined beyond all of them. */
export function surfaceAt(rings: readonly RangeRing[], x: number, z: number): number | undefined {
  for (const r of rings) {
    const fx = (x - r.x0) / r.spacing, fz = (z - r.z0) / r.spacing;
    if (fx >= 0 && fz >= 0 && fx <= r.cols - 1 && fz <= r.rows - 1) return cubicAt(r, fx, fz);
  }
  return undefined;
}

/** A growable typed array of fixed-size items (vertices, triangles). */
class Grow<A extends Float32Array | Uint32Array> {
  private a: A;
  n = 0;
  constructor(private readonly make: (len: number) => A, readonly stride: number, cap = 1 << 16) { this.a = make(cap * stride); }
  /** The offset of the next item's first element, growing the array when it is full. */
  room(): number {
    if ((this.n + 1) * this.stride > this.a.length) { const b = this.make(this.a.length * 2); b.set(this.a as never); this.a = b; }
    return this.n++ * this.stride;
  }
  set(o: number, k: number, v: number): void { this.a[o + k] = v; }
  get(o: number, k: number): number { return this.a[o + k]!; }
  take(): A { return this.a.slice(0, this.n * this.stride) as A; }
}

export interface Contour {
  /** world positions, 3 per vertex: x, y up from the valley datum, z */
  positions: Float32Array;
  /** per vertex: the true height (m above sea level) and the gradient (dh/dx, dh/dz): the shader cuts the layers from these */
  info: Float32Array;
  /** triangle list into the vertices, 3 per triangle */
  indices: Uint32Array;
  vertices: number;
  triangles: number;
  /** the highest point of the surface, m above the datum */
  maxY: number;
}

export interface ContourOptions {
  /** sub-cells per ring cell per side, for each ring (default `REFINE`) */
  refine?: readonly number[];
  blendCells?: number;
}

interface Grid { spacing: number; x0: number; z0: number; cols: number; rows: number; k: number; h: Float32Array; vbase: number }
type Phase = 'heights' | 'vertices' | 'cells' | 'skirts';
const PHASES: readonly Phase[] = ['heights', 'vertices', 'cells', 'skirts'];

/**
 * Builds the smooth surface of every ring in slices. `step(ms)` works for about that many milliseconds and returns true
 * when everything is built; `result()` then gives the arrays.
 */
export class ContourBuilder {
  private readonly pos = new Grow((n) => new Float32Array(n), 3, 1 << 18);
  private readonly inf = new Grow((n) => new Float32Array(n), 3, 1 << 18);
  private readonly idx = new Grow((n) => new Uint32Array(n), 3, 1 << 18);
  private maxY = 0;
  private ringIdx = 0;
  private phase = 0;
  private row = 0;
  private finished = false;
  private grid?: Grid;
  private readonly blend: number;

  constructor(private readonly rings: readonly RangeRing[], private readonly o: ContourOptions = {}) {
    this.blend = o.blendCells ?? BLEND_CELLS;
  }

  get done(): boolean { return this.finished; }
  private refineOf(ri: number): number { return Math.max(1, Math.round(this.o.refine?.[ri] ?? REFINE)); }
  /** 0..1 */
  get progress(): number {
    if (this.finished) return 1;
    const share = (ri: number) => { const r = this.rings[ri]!, k = this.refineOf(ri); return (r.cols - 1) * k * ((r.rows - 1) * k); };
    const total = this.rings.reduce((n, _, i) => n + share(i), 0);
    let at = 0;
    for (let i = 0; i < this.ringIdx; i++) at += share(i);
    if (this.grid) at += share(this.ringIdx) * (this.phase + this.row / Math.max(1, this.grid.rows)) / PHASES.length;
    return Math.min(1, at / total);
  }

  step(budgetMs: number, now: () => number = () => performance.now()): boolean {
    const end = now() + budgetMs;
    while (!this.finished) {
      const ri = this.ringIdx, r = this.rings[ri];
      if (!r) { this.finished = true; break; }
      const g = (this.grid ??= this.newGrid(ri, r));
      const ph = PHASES[this.phase]!;
      if (ph === 'heights') this.heightsRow(ri, r, g, this.row);
      else if (ph === 'vertices') this.verticesRow(g, this.row);
      else if (ph === 'cells') this.cellsRow(ri, g, this.row);
      else this.skirtsRow(ri, g, this.row);
      if (++this.row >= g.rows) {
        this.row = 0;
        if (ph === 'vertices') g.vbase = this.pos.n - g.cols * g.rows;
        if (++this.phase >= PHASES.length) { this.phase = 0; this.grid = undefined; this.ringIdx++; }
      }
      if (now() > end) return false;
    }
    return true;
  }

  buildAll(): Contour { this.step(Infinity); return this.result(); }

  result(): Contour {
    return { positions: this.pos.take(), info: this.inf.take(), indices: this.idx.take(), vertices: this.pos.n, triangles: this.idx.n, maxY: this.maxY };
  }

  // ---- grids ----------------------------------------------------------------------------------------------------

  private newGrid(ri: number, r: RangeRing): Grid {
    const k = this.refineOf(ri), cols = (r.cols - 1) * k + 1, rows = (r.rows - 1) * k + 1;
    return { spacing: r.spacing / k, x0: r.x0, z0: r.z0, cols, rows, k, h: new Float32Array(cols * rows), vbase: 0 };
  }

  /** One row of smooth heights. Near the border of a ring with a coarser one outside it, the height blends into the coarse one. */
  private heightsRow(ri: number, r: RangeRing, g: Grid, j: number): void {
    const coarse = this.rings[ri + 1], fz = j / g.k;
    for (let i = 0; i < g.cols; i++) {
      const fx = i / g.k;
      let h = cubicAt(r, fx, fz);
      if (coarse) {
        const d = Math.min(fx, r.cols - 1 - fx, fz, r.rows - 1 - fz) / this.blend;
        if (d < 1) {
          const cx = (r.x0 + fx * r.spacing - coarse.x0) / coarse.spacing, cz = (r.z0 + fz * r.spacing - coarse.z0) / coarse.spacing;
          if (cx >= 0 && cz >= 0 && cx <= coarse.cols - 1 && cz <= coarse.rows - 1) {
            const w = d * d * (3 - 2 * d), c = cubicAt(coarse, cx, cz);
            h = c + (h - c) * w;
          }
        }
      }
      g.h[j * g.cols + i] = h;
    }
  }

  private verticesRow(g: Grid, j: number): void {
    const s = g.spacing, H = (i: number, jj: number) => g.h[jj * g.cols + i]!;
    const j0 = Math.max(0, j - 1), j1 = Math.min(g.rows - 1, j + 1);
    for (let i = 0; i < g.cols; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(g.cols - 1, i + 1);
      this.vertex(g.x0 + i * s, H(i, j), g.z0 + j * s, H(i, j), (H(i1, j) - H(i0, j)) / ((i1 - i0) * s), (H(i, j1) - H(i, j0)) / ((j1 - j0) * s));
    }
  }

  /** One vertex at height `y` (m a.s.l.) whose surface is at true height `h`. */
  private vertex(x: number, y: number, z: number, h: number, gx: number, gz: number): number {
    const o = this.pos.room(), p = this.pos, yy = y - BASE_ELEVATION_M;
    p.set(o, 0, x); p.set(o, 1, yy); p.set(o, 2, z);
    const q = this.inf.room(); this.inf.set(q, 0, h); this.inf.set(q, 1, gx); this.inf.set(q, 2, gz);
    if (yy > this.maxY) this.maxY = yy;
    return this.pos.n - 1;
  }

  // ---- cells ----------------------------------------------------------------------------------------------------

  /** A sub-cell is left out when a finer ring covers it. */
  private covered(ri: number, g: Grid, i: number, j: number): boolean {
    const ax = g.x0 + i * g.spacing, bx = ax + g.spacing, az = g.z0 + j * g.spacing, bz = az + g.spacing;
    for (let f = 0; f < ri; f++) {
      const q = this.rings[f]!;
      const x0 = q.x0, x1 = q.x0 + (q.cols - 1) * q.spacing, z0 = q.z0, z1 = q.z0 + (q.rows - 1) * q.spacing;
      if (ax >= x0 - 1e-3 && bx <= x1 + 1e-3 && az >= z0 - 1e-3 && bz <= z1 + 1e-3) return true;
    }
    return false;
  }

  private included(ri: number, g: Grid, i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < g.cols - 1 && j < g.rows - 1 && !this.covered(ri, g, i, j);
  }

  private cellsRow(ri: number, g: Grid, j: number): void {
    if (j >= g.rows - 1) return;
    for (let i = 0; i < g.cols - 1; i++) {
      if (this.covered(ri, g, i, j)) continue;
      const a = g.vbase + j * g.cols + i, b = a + 1, c = a + g.cols, d = c + 1;
      // the diagonal alternates, so no direction is favoured
      if ((i + j) % 2 === 0) { this.tri(a, d, b); this.tri(a, c, d); } else { this.tri(a, c, b); this.tri(b, c, d); }
    }
  }

  private tri(a: number, b: number, c: number): void {
    const o = this.idx.room(); this.idx.set(o, 0, a); this.idx.set(o, 1, b); this.idx.set(o, 2, c);
  }

  /** A skirt under every edge of a row of cells that has no neighbour cell (the outer border, and the hole a finer ring covers). */
  private skirtsRow(ri: number, g: Grid, j: number): void {
    if (j >= g.rows - 1) return;
    const drop = (v: number): number => {
      const h = this.inf.get(v * 3, 0);
      return this.vertex(this.pos.get(v * 3, 0), h - SKIRT_M, this.pos.get(v * 3, 2), h, this.inf.get(v * 3, 1), this.inf.get(v * 3, 2));
    };
    const edge = (di: number, dj: number, i: number, a: [number, number], b: [number, number]): void => {
      if (this.included(ri, g, i + di, j + dj)) return;
      const va = g.vbase + (j + a[1]) * g.cols + i + a[0], vb = g.vbase + (j + b[1]) * g.cols + i + b[0];
      const sa = drop(va), sb = drop(vb);
      this.tri(va, vb, sb); this.tri(va, sb, sa);
    };
    for (let i = 0; i < g.cols - 1; i++) {
      if (this.covered(ri, g, i, j)) continue;
      edge(0, -1, i, [0, 0], [1, 0]);
      edge(0, 1, i, [0, 1], [1, 1]);
      edge(-1, 0, i, [0, 0], [0, 1]);
      edge(1, 0, i, [1, 0], [1, 1]);
    }
  }
}
