/**
 * Tribhuvan International as data: the aeroway features of the OpenStreetMap extract (tools/tia/extract.ts), in the
 * game's local metres, and the helpers the airfield and the taxiing aircraft share.
 */
import raw from './tia.json';

type Pt = [number, number];
export interface TiaData {
  v: 1;
  source: string;
  aerodrome: Pt[];
  runway: { ref: string; width: number; line: Pt[]; thresholds: Pt[][] };
  taxiways: { ref: string; width: number; line: Pt[] }[];
  aprons: { name: string; ring: Pt[] }[];
  terminals: { name: string; ring: Pt[]; height: number }[];
  parking: { ref: string; line: Pt[] }[];
  gates: { ref: string; at: Pt }[];
  windsocks: Pt[];
  towers: Pt[][];
  helipads: Pt[][];
}
export const TIA = raw as unknown as TiaData;

/** The runway's two ends (the first and last points of its centre line). */
export function runwayEnds(d: TiaData = TIA): { a: Pt; b: Pt; headingDeg: number; length: number } {
  const l = d.runway.line, a = l[0]!, b = l.at(-1)!;
  return { a, b, headingDeg: (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI + 360) % 360, length: Math.hypot(b[0] - a[0], b[1] - a[1]) };
}

/** Where the aerodrome is: the middle of the runway, for deciding whether the player is near enough to build it. */
export function airfieldCentre(d: TiaData = TIA): { x: number; z: number; radius: number } {
  const { a, b } = runwayEnds(d);
  const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
  let r = 0; for (const p of d.aerodrome) r = Math.max(r, Math.hypot(p[0] - x, p[1] - z));
  return { x, z, radius: r };
}

/** Douglas-Peucker on an open polyline. */
export function simplifyLine(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Array<boolean>(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, az] = pts[a]!, [bx, bz] = pts[b]!, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i]![0] - ax) * dz - (pts[i]![1] - az) * dx) / len; if (d > best) { best = d; bi = i; } }
    if (best > tol && bi > 0) { keep[bi] = true; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Signed area of a ring in (x, z): positive when it runs counter-clockwise in the x-z plane. */
export function ringArea(r: Pt[]): number {
  let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i]!, q = r[(i + 1) % r.length]!; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** Douglas-Peucker on a closed ring: the two halves are simplified separately (a closed line has no distinct ends). */
export function simplifyRing(ring: Pt[], tol: number): Pt[] {
  if (ring.length < 5) return ring;
  const mid = Math.floor(ring.length / 2);
  const a = simplifyLine(ring.slice(0, mid + 1), tol), b = simplifyLine([...ring.slice(mid), ring[0]!], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/**
 * A building footprint ready for a prism fold: simplified to a few corners, wound so that it lies behind its first
 * edge (clockwise in x-z), starting at its longest edge. Returns the ring and the yaw that stands the fold back
 * in the world (the fold turns its first edge onto x).
 */
export function foldFootprint(ring: Pt[], tol = 3, maxSides = 14): { footprint: Pt[]; yaw: number; centroid: Pt } {
  let r = simplifyRing(ring, tol);
  for (let t = tol; r.length > maxSides && t < 40; t *= 1.4) r = simplifyRing(r, t);
  if (ringArea(r) > 0) r.reverse();
  let best = 0, bl = -1;
  for (let i = 0; i < r.length; i++) { const p = r[i]!, q = r[(i + 1) % r.length]!; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > bl) { bl = l; best = i; } }
  r = [...r.slice(best), ...r.slice(0, best)];
  const p0 = r[0]!, p1 = r[1]!;
  let cx = 0, cz = 0; for (const [x, z] of r) { cx += x / r.length; cz += z / r.length; }
  return { footprint: r, yaw: -Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), centroid: [cx, cz] };
}

function segClosest(p: Pt, a: Pt, b: Pt): { d: number; t: number; q: Pt } {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
  const q: Pt = [a[0] + dx * t, a[1] + dz * t];
  return { d: Math.hypot(p[0] - q[0], p[1] - q[1]), t, q };
}

export function pointInRing(p: Pt, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Within this distance of a taxiway or runway centre line an aircraft on the ground is pulled onto it (metres). */
export const SNAP_RANGE_M = 30;

/**
 * Pull an aircraft on the ground onto the nearest taxiway, runway or stand lead-in line within SNAP_RANGE_M, turned to
 * the line's direction nearest its own heading. Aircraft standing on an apron (parked) stay where the feed put them.
 */
export function snapToAirfield(x: number, z: number, headingDeg: number, d: TiaData = TIA): { x: number; z: number; headingDeg: number } | null {
  const p: Pt = [x, z];
  let best: { d: number; q: Pt; dir: number } | null = null;
  const lines: { line: Pt[]; reach: number }[] = [
    { line: d.runway.line, reach: d.runway.width / 2 + 8 },
    ...d.taxiways.map((t) => ({ line: t.line, reach: Math.min(SNAP_RANGE_M, t.width / 2 + 10) })),
    ...d.parking.map((t) => ({ line: t.line, reach: 14 })),
  ];
  for (const { line, reach } of lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]!, b = line[i + 1]!;
      const c = segClosest(p, a, b);
      if (c.d <= reach && (!best || c.d < best.d)) best = { d: c.d, q: c.q, dir: (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI + 360) % 360 };
    }
  }
  if (!best) return null;
  if (d.aprons.some((a) => pointInRing(p, a.ring)) && best.d > 12) return null;
  const diff = (a: number, b: number) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
  let hd = best.dir;
  if (diff(hd, headingDeg) > 90) hd = (hd + 180) % 360;
  return { x: best.q[0], z: best.q[1], headingDeg: diff(hd, headingDeg) <= 60 ? hd : headingDeg };
}

const FENCE_BOX = (() => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of TIA.aerodrome) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  return { x0, z0, x1, z1 };
})();

/** Inside the aerodrome fence (world metres). The valley page prints no contour hills there: an airfield is flat ground. */
export function inAerodrome(x: number, z: number): boolean {
  if (x < FENCE_BOX.x0 || x > FENCE_BOX.x1 || z < FENCE_BOX.z0 || z > FENCE_BOX.z1) return false;
  return pointInRing([x, z], TIA.aerodrome);
}
