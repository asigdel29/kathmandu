// The features of one tile (data/features/<id>.geojsonl) as the tile kit reads them: footprints, road lines, points and the aerodrome ground.
import { TILE_SIZE_M, tileOrigin } from '@ktm/geo';
import { roadSpec } from '../build/roads.ts';
import { lineLength, pointInPolygon, polygonArea, ringCentre, ringDistance, type Polygon, type XZ } from './geometry.ts';

/** One line of a features file. Coordinates are tile-local metres. */
export interface TileFeature {
  id: string;
  kind: string;
  geometry: { type: string; coordinates: unknown };
  properties: Record<string, string | boolean>;
}

/** Parse the text of a features file; blank lines are skipped. */
export function parseFeatures(text: string): TileFeature[] {
  return text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as TileFeature);
}

/** The polygons of an area feature; empty for a line or a point. */
export function polygonsOf(f: TileFeature): Polygon[] {
  if (f.geometry.type === 'Polygon') return [f.geometry.coordinates as Polygon];
  if (f.geometry.type === 'MultiPolygon') return f.geometry.coordinates as Polygon[];
  return [];
}

/** The polylines of a line feature; empty for an area or a point. */
export function linesOf(f: TileFeature): XZ[][] {
  if (f.geometry.type === 'LineString') return [f.geometry.coordinates as XZ[]];
  if (f.geometry.type === 'MultiLineString') return f.geometry.coordinates as XZ[][];
  return [];
}

/** The position of a point feature. */
export function pointOf(f: TileFeature): XZ | undefined {
  if (f.geometry.type !== 'Point') return undefined;
  const c = f.geometry.coordinates as number[];
  return [c[0]!, c[1]!];
}

/** A tag value as text; undefined when the tag is absent or is a flag. */
export function tag(f: TileFeature, key: string): string | undefined {
  const v = f.properties[key];
  return typeof v === 'string' ? v : undefined;
}

/** A building outline placed in the frame of the tile under check. */
export interface Footprint {
  id: string;
  /** The tile whose features file holds the building. */
  tile: string;
  polygon: Polygon;
  /** Bounding box of the outer ring: min x, min z, max x, max z. */
  box: readonly [number, number, number, number];
  areaM2: number;
  centre: XZ;
  feature: TileFeature;
}

/** The footprints of the buildings of a features list, moved by (dx, dz) into another tile's frame. `skip` leaves out removed buildings. */
export function footprintsOf(features: readonly TileFeature[], tile: string, dx = 0, dz = 0, skip: ReadonlySet<string> = new Set()): Footprint[] {
  const out: Footprint[] = [];
  for (const f of features) {
    if (f.kind !== 'building' || skip.has(f.id)) continue;
    for (const source of polygonsOf(f)) {
      const polygon = dx || dz ? source.map((ring) => ring.map(([x, z]): XZ => [x + dx, z + dz])) : source;
      const outer = polygon[0];
      if (!outer || outer.length < 3) continue;
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of outer) { minX = Math.min(minX, x); minZ = Math.min(minZ, z); maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, z); }
      out.push({ id: f.id, tile, polygon, box: [minX, minZ, maxX, maxZ], areaM2: polygonArea(polygon), centre: ringCentre(outer), feature: f });
    }
  }
  return out;
}

/** The offset that moves tile-local coordinates of `from` into the frame of `to`. */
export function tileOffset(from: string, to: string): { dx: number; dz: number } {
  const a = tileOrigin(from);
  const b = tileOrigin(to);
  return { dx: a.x - b.x, dz: a.z - b.z };
}

/** Where a point stands against the footprints: inside one, or how far from the nearest wall. */
export interface Clearance {
  /** The footprint the point is inside, if any. */
  inside?: Footprint;
  /** Distance to the nearest wall in metres; Infinity when no footprint is within `reach`. */
  wallM: number;
  /** The footprint that owns the nearest wall. */
  nearest?: Footprint;
}

/** Clearance of a point from a set of footprints; walls farther than `reach` metres are not measured. */
export function clearance(p: XZ, footprints: readonly Footprint[], reach = 30): Clearance {
  const out: Clearance = { wallM: Infinity };
  for (const fp of footprints) {
    const limit = Math.min(reach, out.wallM);
    if (p[0] < fp.box[0] - limit || p[0] > fp.box[2] + limit || p[1] < fp.box[1] - limit || p[1] > fp.box[3] + limit) continue;
    let d = Infinity;
    for (const ring of fp.polygon) d = Math.min(d, ringDistance(p, ring));
    if (d < out.wallM) { out.wallM = d; out.nearest = fp; }
    if (!out.inside && pointInPolygon(p, fp.polygon)) out.inside = fp;
  }
  return out;
}

/** One road centreline of the tile. */
export interface RoadLine {
  id: string;
  /** The `highway` class. */
  cls: string;
  /** True when traffic drives on it (the same rule as the tile build). */
  vehicle: boolean;
  /** Carriageway width the build draws, in metres. */
  widthM: number;
  line: XZ[];
  lengthM: number;
  feature: TileFeature;
}

/** The road centrelines of a features list. `skip` leaves out removed roads. */
export function roadLinesOf(features: readonly TileFeature[], skip: ReadonlySet<string> = new Set()): RoadLine[] {
  const out: RoadLine[] = [];
  for (const f of features) {
    if (f.kind !== 'road' || skip.has(f.id)) continue;
    const cls = tag(f, 'highway') ?? '';
    const spec = roadSpec(cls, tag(f, 'surface'));
    for (const line of linesOf(f)) {
      if (line.length >= 2) out.push({ id: f.id, cls, vehicle: spec.vehicle, widthM: spec.width, line, lengthM: lineLength(line), feature: f });
    }
  }
  return out;
}

/** The mapped aerodrome ground of a tile (`aeroway=aerodrome` areas), as polygons. */
export function aerodromeOf(features: readonly TileFeature[]): Polygon[] {
  return features.filter((f) => f.properties.aeroway === 'aerodrome' && f.kind !== 'building').flatMap(polygonsOf);
}

/** True when a tile-local point is inside the tile. */
export function inTile(p: XZ): boolean {
  return p[0] >= 0 && p[0] < TILE_SIZE_M && p[1] >= 0 && p[1] < TILE_SIZE_M;
}
