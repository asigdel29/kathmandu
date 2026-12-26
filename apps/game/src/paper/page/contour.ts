/**
 * Stepped contour relief: where the heightfield rises well above its surroundings, the hill is built as cut card
 * layers, one every CONTOUR_STEP_M of height, each a step higher than the one it lies on. The smooth heightfield stays
 * the truth for physics and walking; this module only builds what the camera sees (and the offset that sets the
 * hero's feet on the nearest step top).
 *
 * Construction (marching triangles over the pipeline's own terrain triangles, so tile borders agree):
 *  - a vertex is on a HILL where its prominence (height above the lowest ground within HILL_WINDOW_CELLS cells) is at
 *    least HILL_PROMINENCE_M. The prominence field is linear inside each triangle, its zero line is the hill's outline.
 *  - the step tops sit on global multiples of the step (so neighbouring tiles agree); a point of height h belongs to
 *    the step k = round(h / step), whose card covers every point with h >= step * k - step / 2.
 *  - the page well inside a hill is lowered under the cards: just below the lowest step top, and never higher than the
 *    lowest card a point of its height can lie under. On the tile border it goes only that second depth, which needs the
 *    shared height alone, so both tiles agree. On the hill's edge and outside the hill it is the smooth terrain.
 *  - every top face is a band of the surface between two thresholds; its walls stand on the lower edge (down to the
 *    step below) and on the hill's outline (down to the page).
 */
export const CONTOUR_STEP_M = 8;
export const HILL_PROMINENCE_M = 8;
/** Window (in 12.5 m cells) in which the prominence is measured: 6 cells = 75 m. */
export const HILL_WINDOW_CELLS = 6;
/** Cells of neighbour terrain the prominence needs around a tile (window + one for the smoothing). */
export const HALO_CELLS = HILL_WINDOW_CELLS + 1;
/** The page under a hill sits this far below the lowest step top, m. */
const PAGE_GAP_M = 0.4;
const EPS = 1e-4;

export interface ReliefOptions {
  step?: number;
  prominence?: number;
  window?: number;
  /** `prominence` over the tile and one ring of the neighbours' points, (n + 2) x (n + 2): tells whether a border point touches open ground across the border. Without it the outside counts as open. */
  around?: Float32Array;
}

/** Heights of a (n x n) tile grid with HALO_CELLS of neighbour terrain around it (NaN where a neighbour is not known). */
export interface PaddedHeights { size: number; pad: number; data: Float32Array }

/** Pad a tile's heights with its neighbours' (`neighbour(dc, dr)` returns that tile's n x n grid or undefined). */
export function padHeights(h: Float32Array, n: number, neighbour: (dc: number, dr: number) => Float32Array | undefined, pad = HALO_CELLS): PaddedHeights {
  const size = n + 2 * pad, data = new Float32Array(size * size).fill(NaN);
  const M = n - 1; // tiles share their border row / column
  for (let r = -pad; r < n + pad; r++) {
    for (let c = -pad; c < n + pad; c++) {
      const dr = r < 0 ? -1 : r > M ? 1 : 0, dc = c < 0 ? -1 : c > M ? 1 : 0;
      let v: number | undefined;
      if (dr === 0 && dc === 0) v = h[r * n + c];
      else {
        const g = neighbour(dc, dr);
        // beyond the shared border row/column the neighbour continues from its own cell 1
        const rr = dr < 0 ? r + M : dr > 0 ? r - M : r, cc = dc < 0 ? c + M : dc > 0 ? c - M : c;
        if (g) v = g[rr * n + cc];
      }
      if (v !== undefined) data[(r + pad) * size + (c + pad)] = v;
    }
  }
  return { size, pad, data };
}

/** Prominence (m above the lowest known ground in the window, 3 x 3 smoothed) of every vertex of the n x n tile. */
export function prominence(p: PaddedHeights, n: number, window = HILL_WINDOW_CELLS): Float32Array {
  const { size, pad, data } = p;
  const raw = new Float32Array(size * size).fill(NaN);
  // separable running minimum, NaN ignored
  const rowMin = new Float32Array(size * size).fill(NaN);
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    let m = Infinity;
    for (let k = Math.max(0, c - window); k <= Math.min(size - 1, c + window); k++) { const v = data[r * size + k]!; if (v < m) m = v; }
    rowMin[r * size + c] = m === Infinity ? NaN : m;
  }
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    let m = Infinity;
    for (let k = Math.max(0, r - window); k <= Math.min(size - 1, r + window); k++) { const v = rowMin[k * size + c]!; if (v < m) m = v; }
    const h = data[r * size + c]!;
    raw[r * size + c] = m === Infinity || Number.isNaN(h) ? NaN : h - m;
  }
  const out = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    let s = 0, k = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const v = raw[(r + pad + dr) * size + (c + pad + dc)]!;
      if (!Number.isNaN(v)) { s += v; k++; }
    }
    out[r * n + c] = k ? s / k : 0;
  }
  return out;
}

interface Vert { x: number; z: number; h: number; psi: number; py: number }

export interface ReliefMesh {
  /** xyz per vertex. */
  positions: Float32Array;
  normals: Float32Array;
  /** Step index above the lowest step of the hill (0 for the lowest card's top). Walls carry the level of their top. */
  level: Float32Array;
  /** 0 for a top face, 1 for a wall. */
  kind: Float32Array;
  /** Height of the wall's vertex above its foot, m (0 on top faces): lets the print stand on the wall's foot. */
  wallV: Float32Array;
  indices: Uint32Array;
}

export interface Relief {
  /** Hill present at all in this tile. */
  hasHill: boolean;
  /** Distinct step tops that have a visible face (the card count of the hill). */
  layers: number;
  /** Lowest and highest step index (tops at step * k). */
  kLo: number; kHi: number;
  step: number;
  /** Page heights (n x n): the heightfield, lowered well inside the hill. */
  pageY: Float32Array;
  /** prominence - threshold per vertex (>= 0 on the hill). */
  psi: Float32Array;
  mesh: ReliefMesh;
  /** Visual height (m) at tile-local x, z where it differs from the smooth surface, else undefined. */
  visualY(x: number, z: number): number | undefined;
}

const cmpKey = (a: Vert, b: Vert) => (a.x !== b.x ? a.x - b.x : a.z - b.z);

/** The visual height lookup of a relief (see `Relief.visualY`); closes over the fields only, never the build arrays. */
function makeVisualY(h: Float32Array, n: number, psi: Float32Array, kLo: number, kHi: number, step: number, cellM: number): (x: number, z: number) => number | undefined {
  const M = n - 1;
  return (x, z) => {
    const fx = Math.min(Math.max(x / cellM, 0), M), fz = Math.min(Math.max(z / cellM, 0), M);
    const c = Math.min(Math.floor(fx), M - 1), r = Math.min(Math.floor(fz), M - 1), tx = fx - c, tz = fz - r;
    const A = r * n + c, B = A + 1, D = A + n, E = D + 1;
    const lerp3 = (f: ArrayLike<number>) => (tx + tz <= 1 ? f[A]! + (f[B]! - f[A]!) * tx + (f[D]! - f[A]!) * tz : f[E]! + (f[D]! - f[E]!) * (1 - tx) + (f[B]! - f[E]!) * (1 - tz));
    if (lerp3(psi) < 0) return undefined;
    const hh = lerp3(h);
    const k = Math.min(kHi, Math.max(kLo, Math.round(hh / step)));
    return step * k;
  };
}

/** A relief without its lookup function: plain typed arrays and numbers, so it can cross from a worker. */
export type ReliefData = Omit<Relief, 'visualY'>;

/** Give a relief built elsewhere (a worker) its lookup, on the tile's own heights `h`. */
export function reliefFromData(h: Float32Array, n: number, cellM: number, d: ReliefData): Relief {
  return { ...d, visualY: d.hasHill ? makeVisualY(h, n, d.psi, d.kLo, d.kHi, d.step, cellM) : () => undefined };
}

/** Everything the page's relief needs from a tile, as arrays: the work of `reliefOf`. */
export interface ReliefJob {
  /** The tile's heights, m above the page's base, n x n. */
  h: Float32Array;
  /** The tile's heights as the pipeline has them, and the 8 neighbours' (index (dr + 1) * 3 + (dc + 1)), or undefined where unknown. */
  height: Float32Array;
  neighbours: (Float32Array | undefined)[];
  /** 1 where the ground is flat by decree (no hill is printed), 2 where a road made it so (a card beside it ends halfway), over the tile and one ring of points around it, (n + 2) x (n + 2); absent when nowhere. */
  flat?: Uint8Array;
  n: number;
  cellM: number;
}

/** The relief of a tile: prominence of the padded heights, the flat decree, then the cut card layers. Pure; runs in a worker. */
export function reliefOf(job: ReliefJob): ReliefData {
  const { n } = job, m = n + 2;
  // one cell more of halo than the prominence needs, so it can also be worked out one ring outside the tile
  const p = padHeights(job.height, n, (dc, dr) => job.neighbours[(dr + 1) * 3 + (dc + 1)], HALO_CELLS + 1);
  const around = prominence({ ...p, pad: p.pad - 1 }, m);
  const flat = job.flat;
  if (flat) {
    for (let i = 0; i < m * m; i++) if (flat[i]) around[i] = 0;
    // Beside a road's flat ground a hill counts as no higher than flat ground counts as low. So a card ends halfway to the
    // flat vertex, and its edge is a calm line along the road. With the true values it ends in teeth on a steep side.
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
      if (flat[r * m + c] || around[r * m + c]! <= 2 * HILL_PROMINENCE_M) continue;
      const beside = [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => r + dr >= 0 && r + dr < m && c + dc >= 0 && c + dc < m && flat[(r + dr) * m + c + dc] === 2));
      if (beside) around[r * m + c] = 2 * HILL_PROMINENCE_M;
    }
  }
  const psi = new Float32Array(n * n);
  for (let r = 0; r < n; r++) psi.set(around.subarray((r + 1) * m + 1, (r + 1) * m + 1 + n), r * n);
  const { visualY: _unused, ...data } = buildRelief(job.h, n, psi, job.cellM, { around });
  void _unused;
  return data;
}

/** Keep the part of a convex polygon where f(v) >= 0; new vertices are interpolated from a canonical end so adjacent triangles agree bit for bit. */
function clip(poly: Vert[], f: (v: Vert) => number): Vert[] {
  const out: Vert[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    const fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const [p, q, fp, fq] = cmpKey(a, b) <= 0 ? [a, b, fa, fb] : [b, a, fb, fa];
      const t = fp / (fp - fq);
      out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, h: p.h + (q.h - p.h) * t, psi: p.psi + (q.psi - p.psi) * t, py: p.py + (q.py - p.py) * t });
    }
  }
  return out;
}

const area = (p: Vert[]) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!; s += a.x * b.z - b.x * a.z; } return s / 2; };

/** Build the relief of one tile from its n x n heights and the prominence field (see `prominence`). */
export function buildRelief(h: Float32Array, n: number, psiField: Float32Array, cellM: number, opts: ReliefOptions = {}): Relief {
  const step = opts.step ?? CONTOUR_STEP_M;
  const thr = opts.prominence ?? HILL_PROMINENCE_M;
  const psi = new Float32Array(n * n);
  let kLo = Infinity, kHi = -Infinity;
  for (let i = 0; i < n * n; i++) {
    psi[i] = psiField[i]! - thr;
    if (psi[i]! >= 0) { const k = Math.round(h[i]! / step); if (k < kLo) kLo = k; if (k > kHi) kHi = k; }
  }
  const hasHill = kLo !== Infinity;
  const pageY = Float32Array.from(h);
  // The sheet goes down under the hill cards, but not where a hill point touches open ground (else a trench opens between
  // them). `h - step / 2` is the lowest card that can lie over a point of height h, and it is linear, so the sheet stays
  // under the cards between two such points as well. A border point goes no lower: both tiles know h, not each other's kLo.
  const around = opts.around;
  const open = (r: number, c: number) => (around
    ? around[(r + 1) * (n + 2) + c + 1]! < thr
    : r < 0 || c < 0 || r >= n || c >= n || psi[r * n + c]! < 0);
  const buried = (r: number, c: number) => [-1, 0, 1].every((dr) => [-1, 0, 1].every((dc) => !open(r + dr, c + dc)));
  if (hasHill) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!buried(r, c)) continue;
    const i = r * n + c, under = h[i]! - step / 2 - PAGE_GAP_M;
    pageY[i] = r === 0 || c === 0 || r === n - 1 || c === n - 1 ? under : Math.min(under, step * kLo - PAGE_GAP_M);
  }
  const empty: ReliefMesh = { positions: new Float32Array(0), normals: new Float32Array(0), level: new Float32Array(0), kind: new Float32Array(0), wallV: new Float32Array(0), indices: new Uint32Array(0) };
  if (!hasHill) return { hasHill, layers: 0, kLo: 0, kHi: 0, step, pageY, psi, mesh: empty, visualY: () => undefined };

  const pos: number[] = [], nor: number[] = [], lev: number[] = [], kind: number[] = [], wv: number[] = [], idx: number[] = [];
  const used = new Set<number>();
  const T = (k: number) => step * k - step / 2; // threshold of step k
  const vert = (r: number, c: number): Vert => { const i = r * n + c; return { x: c * cellM, z: r * cellM, h: h[i]!, psi: psi[i]!, py: pageY[i]! }; };

  const top = (poly: Vert[], k: number) => {
    const base = pos.length / 3;
    for (const v of poly) { pos.push(v.x, step * k, v.z); nor.push(0, 1, 0); lev.push(k - kLo); kind.push(0); wv.push(0); }
    for (let i = 1; i + 1 < poly.length; i++) idx.push(base, base + i, base + i + 1);
    used.add(k);
  };
  /** A wall along a -> b (edge of a counter-clockwise top polygon, seen from above), outward normal (nx, nz), from y0 to y1 at each end. */
  const wall = (a: Vert, b: Vert, y0a: number, y0b: number, y1: number, k: number, nx: number, nz: number) => {
    if (y1 - y0a < 0.02 && y1 - y0b < 0.02) return;
    const base = pos.length / 3;
    const ya = Math.min(y0a, y1), yb = Math.min(y0b, y1);
    pos.push(a.x, ya, a.z, b.x, yb, b.z, b.x, y1, b.z, a.x, y1, a.z);
    for (let i = 0; i < 4; i++) { nor.push(nx, 0, nz); lev.push(k - kLo); kind.push(1); }
    wv.push(0, 0, y1 - yb, y1 - ya);
    // winding: front face towards (nx, nz)
    const ex = b.x - a.x, ez = b.z - a.z; // quad (a0, b0, b1): normal = (b - a) x (up) = (-ez... ) check sign
    const cross = ez * 1 - 0 * ex; // y-component-free test: normal of (a->b, up) is (ez, 0, -ex)
    const dot = ez * nx + -ex * nz;
    void cross;
    if (dot >= 0) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const tri = (v0: Vert, v1: Vert, v2: Vert) => {
    // make the polygon counter-clockwise seen from above (+y): area > 0 in (x, z) with z pointing "down" the page means clockwise in a y-up view, so test and flip
    let P = [v0, v1, v2];
    if (area(P) < 0) P = [v0, v2, v1];
    let hillPart = clip(P, (v) => v.psi);
    if (hillPart.length < 3 || Math.abs(area(hillPart)) < 1e-6) return;
    let hmin = Infinity, hmax = -Infinity;
    for (const v of hillPart) { if (v.h < hmin) hmin = v.h; if (v.h > hmax) hmax = v.h; }
    const k0 = Math.max(kLo, Math.round(hmin / step)), k1 = Math.min(kHi, Math.round(hmax / step));
    for (let k = k0; k <= k1; k++) {
      let piece = hillPart;
      if (k > kLo) piece = clip(piece, (v) => v.h - T(k));
      if (k < kHi) piece = clip(piece, (v) => T(k + 1) - v.h - 1e-9);
      if (piece.length < 3 || Math.abs(area(piece)) < 1e-6) continue;
      // keep the face counter-clockwise for the renderer (front face up)
      const flipped = area(piece) > 0;
      const face = flipped ? piece.slice().reverse() : piece;
      top(face, k);
      // walls on this piece's lower edge (on h = T(k)) and on the hill outline (psi = 0)
      for (let i = 0; i < piece.length; i++) {
        const a = piece[i]!, b = piece[(i + 1) % piece.length]!;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < EPS) continue;
        // outward = away from the piece's centroid (the piece is convex)
        let cx = 0, cz = 0; for (const v of piece) { cx += v.x; cz += v.z; } cx /= piece.length; cz /= piece.length;
        let nx = (b.z - a.z) / len, nz = -(b.x - a.x) / len;
        if ((((a.x + b.x) / 2) - cx) * nx + (((a.z + b.z) / 2) - cz) * nz < 0) { nx = -nx; nz = -nz; }
        const onOutline = Math.abs(a.psi) < EPS && Math.abs(b.psi) < EPS;
        const onLower = k > kLo && Math.abs(a.h - T(k)) < EPS && Math.abs(b.h - T(k)) < EPS;
        if (onOutline) wall(a, b, a.py, b.py, step * k, k, nx, nz);
        else if (onLower) wall(a, b, step * (k - 1), step * (k - 1), step * k, k, nx, nz);
      }
    }
    void hillPart;
  };

  for (let r = 0; r + 1 < n; r++) for (let c = 0; c + 1 < n; c++) {
    const a = vert(r, c), b = vert(r, c + 1), d = vert(r + 1, c), e = vert(r + 1, c + 1);
    // the pipeline's triangles: (a, b, d) and (b, e, d)
    tri(a, b, d); tri(b, e, d);
  }

  const visualY = makeVisualY(h, n, psi, kLo, kHi, step, cellM);
  const mesh: ReliefMesh = { positions: Float32Array.from(pos), normals: Float32Array.from(nor), level: Float32Array.from(lev), kind: Float32Array.from(kind), wallV: Float32Array.from(wv), indices: Uint32Array.from(idx) };
  // `visualY` (above) is kept by the caller and shares this function's closure context with `top` and `wall`, so the
  // build arrays (millions of boxed numbers on a hill tile) would stay reachable for the life of the tile. Empty them.
  for (const a of [pos, nor, lev, kind, wv, idx]) a.length = 0;
  return { hasHill, layers: used.size, kLo, kHi, step, pageY, psi, mesh, visualY };
}
