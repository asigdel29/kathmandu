/**
 * The far range as stepped contour card: the height field of the range rings (packages/geo/src/range.ts) cut into flat
 * layers. Every triangle of the grid is a plane, so its contour lines are straight and exact; each band between two
 * levels becomes one flat polygon at the lower level (the top of a card), and each level it crosses one vertical wall
 * one step high (the card's cut edge). Nothing is smoothed and nothing is a slope: it is nested cut card.
 *
 * The step grows with distance from the valley (docs/paper-spec.md SKY and RANGE). Steps are multiples of each other, so
 * where a finer zone meets a coarser one the finer side drops a short wall over the gap, and the two outer edges of each
 * ring get a skirt: no crack ever shows the sky through the model.
 *
 * Pure geometry, no three.js: `ContourBuilder` produces flat arrays and can run in slices so a frame is never held up.
 */
import { BASE_ELEVATION_M, type RangeRing } from '@ktm/geo';

export interface Zone { /** zone covers cells whose centre is nearer than this (m from the projection origin) */ to: number; /** layer step, m */ step: number }
/** 8 m in the valley as the valley page has it, then 40, 120 and 240 m going out: each a multiple of the one before. */
export const ZONES: readonly Zone[] = [{ to: 9_000, step: 8 }, { to: 18_000, step: 40 }, { to: 36_000, step: 120 }, { to: Infinity, step: 240 }];
/** How far a skirt hangs below the top at a ring's open edge, m. */
export const SKIRT_M = 900;

export function stepAt(distance: number, zones: readonly Zone[] = ZONES): number {
  for (const z of zones) if (distance < z.to) return z.step;
  return zones[zones.length - 1]!.step;
}

/** A growable typed array of fixed-size items (vertices). */
class Grow<A extends Float32Array | Int8Array | Uint8Array | Uint16Array> {
  private a: A;
  n = 0;
  constructor(private readonly make: (len: number) => A, readonly stride: number, cap = 1 << 16) { this.a = make(cap * stride); }
  /** The offset of the next item's first element, growing the array when it is full. */
  room(): number {
    if ((this.n + 1) * this.stride > this.a.length) { const b = this.make(this.a.length * 2); b.set(this.a as never); this.a = b; }
    return this.n++ * this.stride;
  }
  set(o: number, k: number, v: number): void { this.a[o + k] = v; }
  take(): A { return this.a.slice(0, this.n * this.stride) as A; }
}

/** `aux.x` of a top face: more than any wall's distance below its top edge, so no cut edge is drawn on it. */
export const TOP_AUX = 65535;
/** Wall distances and heights are stored in quarter metres. */
export const AUX_PER_M = 4;

export interface Contour {
  /** world positions (x, y up from the valley datum, z), 3 vertices per triangle */
  positions: Float32Array;
  /** flat normals, 4 normalised bytes per vertex (x, y, z, 0) */
  normals: Int8Array;
  /** the card's colour, 4 normalised bytes per vertex: the square root of the linear value (r, g, b, 255) */
  colors: Uint8Array;
  /** per vertex: quarter metres below the wall's top edge and the wall's height, same unit; on a top face TOP_AUX and the layer's step in quarter metres doubled, plus 1 on every other layer */
  aux: Uint16Array;
  triangles: number;
  /** the highest layer top, m above the datum */
  maxY: number;
}

/** What colours a layer: its top elevation (m above sea level), the share of the slope that faces north (-1..1) and a parity for neighbouring layers. */
export type LayerColor = (elevation: number, north: number, parity: number) => [number, number, number];

interface Vtx { x: number; z: number; h: number }

export interface ContourOptions {
  zones?: readonly Zone[];
  color: LayerColor;
  /** Level at which a layer counts as snow, by north-facing share (see `snowLine`). */
  snow?: (elevation: number, north: number) => boolean;
  snowColor?: (elevation: number, parity: number) => [number, number, number];
}

/** The snow line (m): about 5,000 on a south face, 4,800 on a north one (spec: 4,800-5,200, lower on north faces). */
export function snowLine(north: number): number { return 5100 - 300 * Math.max(-1, Math.min(1, north)); }

/**
 * Builds the contour of every ring cell in slices. `step(ms)` works for about that many milliseconds and returns true
 * when everything is built; `result()` then gives the arrays.
 */
export class ContourBuilder {
  private readonly pos = new Grow((n) => new Float32Array(n), 3, 1 << 18);
  private readonly nrm = new Grow((n) => new Int8Array(n), 4, 1 << 18);
  private readonly col = new Grow((n) => new Uint8Array(n), 4, 1 << 18);
  private readonly aux = new Grow((n) => new Uint16Array(n), 2, 1 << 18);
  /** One vertex of every attribute. */
  private vertex_(x: number, y: number, z: number, nx: number, ny: number, nz: number, rgb: readonly number[], a: number, b: number): void {
    let o = this.pos.room(); const P = this.pos; P.set(o, 0, x); P.set(o, 1, y); P.set(o, 2, z);
    o = this.nrm.room(); this.nrm.set(o, 0, Math.round(nx * 127)); this.nrm.set(o, 1, Math.round(ny * 127)); this.nrm.set(o, 2, Math.round(nz * 127)); this.nrm.set(o, 3, 0);
    o = this.col.room(); this.col.set(o, 0, Math.round(Math.sqrt(Math.max(0, rgb[0]!)) * 255)); this.col.set(o, 1, Math.round(Math.sqrt(Math.max(0, rgb[1]!)) * 255)); this.col.set(o, 2, Math.round(Math.sqrt(Math.max(0, rgb[2]!)) * 255)); this.col.set(o, 3, 255);
    o = this.aux.room(); this.aux.set(o, 0, a); this.aux.set(o, 1, b);
  }
  private maxY = 0;
  private ringIdx = 0;
  private cell = 0;
  private finished = false;
  private readonly zones: readonly Zone[];

  constructor(private readonly rings: readonly RangeRing[], private readonly o: ContourOptions) {
    this.zones = o.zones ?? ZONES;
  }

  get done(): boolean { return this.finished; }
  /** 0..1 */
  get progress(): number {
    const total = this.rings.reduce((n, r) => n + (r.cols - 1) * (r.rows - 1), 0);
    let at = 0;
    for (let i = 0; i < this.ringIdx; i++) at += (this.rings[i]!.cols - 1) * (this.rings[i]!.rows - 1);
    return Math.min(1, (at + this.cell) / total);
  }

  step(budgetMs: number, now: () => number = () => performance.now()): boolean {
    const end = now() + budgetMs;
    let n = 0;
    while (!this.finished) {
      const r = this.rings[this.ringIdx];
      if (!r) { this.finished = true; break; }
      const nc = r.cols - 1, total = nc * (r.rows - 1);
      while (this.cell < total) {
        this.doCell(this.ringIdx, this.cell % nc, Math.floor(this.cell / nc));
        this.cell++;
        if ((++n & 63) === 0 && now() > end) return false;
      }
      this.ringIdx++; this.cell = 0;
    }
    return true;
  }

  buildAll(): Contour { this.step(Infinity); return this.result(); }

  result(): Contour {
    return { positions: this.pos.take(), normals: this.nrm.take(), colors: this.col.take(), aux: this.aux.take(), triangles: this.pos.n / 3, maxY: this.maxY };
  }

  // ---- cells ----------------------------------------------------------------------------------------------------

  /** A ring cell is left out when a finer ring covers it. */
  private covered(ri: number, i: number, j: number): boolean {
    for (let f = 0; f < ri; f++) {
      const q = this.rings[f]!;
      const x0 = q.x0, x1 = q.x0 + (q.cols - 1) * q.spacing, z0 = q.z0, z1 = q.z0 + (q.rows - 1) * q.spacing;
      const r = this.rings[ri]!;
      const ax = r.x0 + i * r.spacing, bx = ax + r.spacing, az = r.z0 + j * r.spacing, bz = az + r.spacing;
      if (ax >= x0 - 1e-6 && bx <= x1 + 1e-6 && az >= z0 - 1e-6 && bz <= z1 + 1e-6) return true;
    }
    return false;
  }

  private stepOfCell(ri: number, i: number, j: number): number {
    const r = this.rings[ri]!, cx = r.x0 + (i + 0.5) * r.spacing, cz = r.z0 + (j + 0.5) * r.spacing;
    return stepAt(Math.hypot(cx, cz), this.zones);
  }

  private vertex(ri: number, i: number, j: number): Vtx {
    const r = this.rings[ri]!;
    return { x: r.x0 + i * r.spacing, z: r.z0 + j * r.spacing, h: r.heights[j * r.cols + i]! };
  }

  private doCell(ri: number, i: number, j: number): void {
    if (this.covered(ri, i, j)) return;
    const r = this.rings[ri]!, s = this.stepOfCell(ri, i, j);
    const a = this.vertex(ri, i, j), b = this.vertex(ri, i + 1, j), c = this.vertex(ri, i, j + 1), d = this.vertex(ri, i + 1, j + 1);
    // the diagonal alternates, so no direction is favoured
    if ((i + j) % 2 === 0) { this.triangle(a, d, b, s); this.triangle(a, c, d, s); } else { this.triangle(a, c, b, s); this.triangle(b, c, d, s); }
    // open edges: toward a missing neighbour cell (outside the ring or under a finer ring) a skirt, toward a coarser zone a wall over the gap
    const nb = (di: number, dj: number): { step: number } | 'open' => {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= r.cols - 1 || nj >= r.rows - 1 || this.covered(ri, ni, nj)) return 'open';
      return { step: this.stepOfCell(ri, ni, nj) };
    };
    this.edgeWall(a, b, s, nb(0, -1), 0, -1);  // north edge, outward normal -z
    this.edgeWall(c, d, s, nb(0, 1), 0, 1);    // south edge
    this.edgeWall(a, c, s, nb(-1, 0), -1, 0);  // west edge
    this.edgeWall(b, d, s, nb(1, 0), 1, 0);    // east edge
  }

  /** The wall that closes an edge of this cell: a skirt over an open edge, a wall over the gap to a coarser neighbour. */
  private edgeWall(p: Vtx, q: Vtx, s: number, other: { step: number } | 'open', nx: number, nz: number): void {
    const open = other === 'open';
    if (!open && other.step <= s) return;
    const so = open ? 0 : other.step;
    // breakpoints along the edge where the height crosses a level of this (finer) step
    const ts: number[] = [0, 1];
    const lo = Math.min(p.h, q.h), hi = Math.max(p.h, q.h);
    if (hi > lo) for (let k = Math.floor(lo / s) + 1; k * s < hi; k++) ts.push((k * s - p.h) / (q.h - p.h));
    ts.sort((u, v) => u - v);
    for (let m = 0; m + 1 < ts.length; m++) {
      const t0 = ts[m]!, t1 = ts[m + 1]!;
      if (t1 - t0 < 1e-9) continue;
      const hm = p.h + (q.h - p.h) * (t0 + t1) / 2, top = Math.floor(hm / s) * s;
      const bottom = open ? top - SKIRT_M : Math.floor(hm / so) * so;
      if (top <= bottom) continue;
      this.wall(p.x + (q.x - p.x) * t0, p.z + (q.z - p.z) * t0, p.x + (q.x - p.x) * t1, p.z + (q.z - p.z) * t1, bottom, top, nx, nz, top, s);
    }
  }

  // ---- triangles ------------------------------------------------------------------------------------------------

  private triangle(a: Vtx, b: Vtx, c: Vtx, s: number): void {
    // a plane through three points: its gradient (dh/dx, dh/dz) says which way the slope faces
    const det = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    if (Math.abs(det) < 1e-9) return;
    const gx = ((b.h - a.h) * (c.z - a.z) - (c.h - a.h) * (b.z - a.z)) / det;
    const gz = ((c.h - a.h) * (b.x - a.x) - (b.h - a.h) * (c.x - a.x)) / det;
    const gl = Math.hypot(gx, gz);
    // downhill is -gradient; the slope faces north (-z) when its downhill points to -z, i.e. gz > 0
    const north = gl > 1e-9 ? Math.min(1, gl / 0.15) * (gz / gl) : 0;
    const hmin = Math.min(a.h, b.h, c.h), hmax = Math.max(a.h, b.h, c.h);
    const k0 = Math.floor(hmin / s), k1 = Math.floor(hmax / s);
    for (let k = k0; k <= k1; k++) {
      const lo = k * s, hi = lo + s;
      // clip the triangle to lo <= h < hi (a convex polygon: Sutherland-Hodgman against two half planes)
      let poly: Vtx[] = [a, b, c];
      poly = clipH(poly, lo, true);
      poly = clipH(poly, hi, false);
      if (poly.length >= 3) this.top(poly, lo, k, north, s);
      // the contour at this level: a vertical wall one step high, facing downhill
      if (k > k0 && gl > 1e-9) {
        const seg = levelSegment(a, b, c, lo);
        if (seg) this.wall(seg[0], seg[1], seg[2], seg[3], lo - s, lo, -gx / gl, -gz / gl, lo, s, north);
      }
    }
  }

  private top(poly: readonly Vtx[], level: number, k: number, north: number, s: number): void {
    const y = level - BASE_ELEVATION_M, parity = ((k % 2) + 2) % 2;
    const snow = this.o.snow?.(level, north) ?? false;
    const rgb = snow && this.o.snowColor ? this.o.snowColor(level, parity) : this.o.color(level, north, parity);
    for (let i = 1; i + 1 < poly.length; i++) {
      for (const v of [poly[0]!, poly[i]!, poly[i + 1]!]) this.vertex_(v.x, y, v.z, 0, 1, 0, rgb, TOP_AUX, ((Math.round(s * AUX_PER_M) << 1) | parity));
    }
    if (y > this.maxY) this.maxY = y;
  }

  /** A vertical quad between two ground points from `bottom` to `top` (m above sea level), facing (nx, nz). `colorLevel` is the layer the card belongs to. */
  private wall(x0: number, z0: number, x1: number, z1: number, bottom: number, top: number, nx: number, nz: number, colorLevel: number, step: number, north = 0): void {
    const yb = bottom - BASE_ELEVATION_M, yt = top - BASE_ELEVATION_M;
    const parity = ((Math.round(colorLevel / step) % 2) + 2) % 2;
    const snow = this.o.snow?.(colorLevel, north) ?? false;
    const rgb = snow && this.o.snowColor ? this.o.snowColor(colorLevel, parity) : this.o.color(colorLevel, north, parity);
    if (Math.hypot(x1 - x0, z1 - z0) < 1e-4) return;
    // the material draws both faces and takes the normal from the attribute, so the winding does not matter
    const quad: number[][] = [[x0, yb, z0, 0], [x1, yt, z1, 1], [x1, yb, z1, 0], [x0, yb, z0, 0], [x0, yt, z0, 1], [x1, yt, z1, 1]];
    const h = Math.min(TOP_AUX - 1, Math.round((top - bottom) * AUX_PER_M));
    for (const [x, y, z, up] of quad) this.vertex_(x!, y!, z!, nx, 0, nz, rgb, up ? 0 : h, h);
    if (yt > this.maxY) this.maxY = yt;
  }
}

/** Keep the part of a convex polygon where h >= level (`above`) or h <= level (`!above`). */
export function clipH(poly: readonly Vtx[], level: number, above: boolean): Vtx[] {
  const out: Vtx[] = [], inside = (v: Vtx) => (above ? v.h >= level : v.h <= level);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!, pi = inside(p), qi = inside(q);
    if (pi) out.push(p);
    if (pi !== qi) { const t = (level - p.h) / (q.h - p.h); out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, h: level }); }
  }
  return out;
}

/** The two points where the plane through a, b, c crosses `level`, or undefined when it does not. */
export function levelSegment(a: Vtx, b: Vtx, c: Vtx, level: number): [number, number, number, number] | undefined {
  const pts: number[] = [];
  for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
    if ((p.h < level) !== (q.h < level)) { const t = (level - p.h) / (q.h - p.h); pts.push(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t); }
  }
  return pts.length >= 4 ? [pts[0]!, pts[1]!, pts[2]!, pts[3]!] : undefined;
}
