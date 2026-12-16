// Plane geometry for the tile kit: distances, crossings and compass bearings in tile-local metres (x east, z south).
import { pointInRing, ringArea, type XZ } from '../build/props.ts';

export { pointInRing, ringArea, type XZ };

/** A polygon with holes: the outer ring first, as GeoJSON stores it. */
export type Polygon = XZ[][];

/** Distance from a point to the segment a-b, in metres. */
export function segmentDistance(p: XZ, a: XZ, b: XZ): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq ? Math.min(Math.max(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / lengthSq, 0), 1) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dz * t));
}

/** Distance from a point to an open polyline; Infinity for a line with fewer than two points. */
export function lineDistance(p: XZ, line: readonly XZ[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) best = Math.min(best, segmentDistance(p, line[i]!, line[i + 1]!));
  return best;
}

/** Distance from a point to the edge of a ring (the wall of a footprint), closed or open as stored. */
export function ringDistance(p: XZ, ring: readonly XZ[]): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) best = Math.min(best, segmentDistance(p, ring[j]!, ring[i]!));
  return best;
}

/** Length of a polyline, in metres. */
export function lineLength(line: readonly XZ[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < line.length; i++) sum += Math.hypot(line[i + 1]![0] - line[i]![0], line[i + 1]![1] - line[i]![1]);
  return sum;
}

/** Continuous runs inside a footprint. A courtyard or a run along a wall breaks the crossing. */
export function interiorRuns(line: readonly XZ[], polygon: Polygon): XZ[][] {
  const runs: XZ[][] = [];
  let run: XZ[] | undefined;
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1]!;
    const dx = line[i]![0] - x;
    const dz = line[i]![1] - z;
    if (!dx && !dz) continue;
    const at = (t: number): XZ => [x + t * dx, z + t * dz];
    // Containment is constant between consecutive intersections with any of the rings.
    const cuts = [0, 1];
    for (const ring of polygon) {
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
        const [a, b] = ring[j]!;
        const ex = ring[k]![0] - a;
        const ez = ring[k]![1] - b;
        const det = dx * ez - dz * ex;
        if (!det) continue;
        const t = ((a - x) * ez - (b - z) * ex) / det;
        const u = ((a - x) * dz - (b - z) * dx) / det;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      }
    }
    cuts.sort((a, b) => a - b);
    for (let k = 1; k < cuts.length; k++) {
      const start = cuts[k - 1]!;
      const end = cuts[k]!;
      if (start === end) continue;
      const mid = at((start + end) / 2);
      if (!pointInPolygon(mid, polygon) || polygon.some((r) => ringDistance(mid, r) < 1e-8)) {
        run = undefined;
        continue;
      }
      if (!run) {
        run = [at(start)];
        runs.push(run);
      }
      run.push(at(end));
    }
  }
  return runs;
}

/** True when a point lies in a polygon and in none of its holes. */
export function pointInPolygon(p: XZ, polygon: Polygon): boolean {
  const outer = polygon[0];
  if (!outer || !pointInRing(p, outer)) return false;
  return !polygon.slice(1).some((hole) => pointInRing(p, hole));
}

/** Area of a polygon less its holes, in square metres. */
export function polygonArea(polygon: Polygon): number {
  const outer = polygon[0];
  if (!outer) return 0;
  return polygon.slice(1).reduce((area, hole) => area - ringArea(hole), ringArea(outer));
}

/** Mean of the vertices of a ring; a closing vertex that repeats the first is not counted twice. */
export function ringCentre(ring: readonly XZ[]): XZ {
  const first = ring[0];
  const last = ring[ring.length - 1];
  const open = ring.length > 1 && first && last && first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
  let x = 0;
  let z = 0;
  for (const p of open) { x += p[0]; z += p[1]; }
  return open.length ? [x / open.length, z / open.length] : [0, 0];
}

/** The eight compass names, clockwise from north. */
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;

/** Compass bearing of the offset (dx east, dz south) in degrees clockwise from north, with its eight-point name. */
export function bearing(dx: number, dz: number): { degrees: number; name: (typeof COMPASS)[number] } {
  const degrees = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  return { degrees, name: COMPASS[Math.round(degrees / 45) % 8]! };
}
