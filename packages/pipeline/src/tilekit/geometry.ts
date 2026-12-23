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

/** True when the segments a-b and c-d cross at one point that is interior to both, or touch at an end. */
export function segmentsCross(a: XZ, b: XZ, c: XZ, d: XZ): boolean {
  const side = (p: XZ, q: XZ, r: XZ): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const abc = side(a, b, c);
  const abd = side(a, b, d);
  const cda = side(c, d, a);
  const cdb = side(c, d, b);
  if (abc !== abd && cda !== cdb) return true;
  const onSegment = (p: XZ, q: XZ, r: XZ): boolean => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  return (abc === 0 && onSegment(a, b, c)) || (abd === 0 && onSegment(a, b, d)) || (cda === 0 && onSegment(c, d, a)) || (cdb === 0 && onSegment(c, d, b));
}

/** True when a polyline passes through a ring: a vertex lies inside it or a segment cuts its edge. */
export function lineCrossesRing(line: readonly XZ[], ring: XZ[]): boolean {
  for (let i = 0; i < line.length; i++) {
    if (pointInRing(line[i]!, ring)) return true;
    if (i + 1 === line.length) break;
    for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
      if (segmentsCross(line[i]!, line[i + 1]!, ring[j]!, ring[k]!)) return true;
    }
  }
  return false;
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
