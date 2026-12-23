// The features of one tile (data/features/<id>.geojsonl) as the tile kit reads them: footprints, road lines, points and the aerodrome ground.
import { TILE_SIZE_M, tileOrigin } from '@ktm/geo';
import type { Overrides } from '@ktm/schema';
import { roadSpec } from '../build/roads.ts';
import { lineLength, pointInPolygon, pointInRing, polygonArea, ringCentre, ringDistance, type Polygon, type XZ } from './geometry.ts';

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
  /** The feature id a building override must name. */
  id: string;
  /** The tile whose features file holds the building. */
  tile: string;
  /** The outer wall and any courtyards in the review tile's frame. */
  polygon: Polygon;
  /** Bounding box of the outer ring: min x, min z, max x, max z. */
  box: readonly [number, number, number, number];
  /** Area inside the walls, excluding courtyards. */
  areaM2: number;
  /** The point used for landmark and aerodrome membership. */
  centre: XZ;
  /** Source tags for the removal and fact rules. */
  feature: TileFeature;
}

/** The bounds used to discard distant buildings and roads before the exact geometry tests. */
function bounds(points: readonly XZ[]): Footprint['box'] {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of points) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return [minX, minZ, maxX, maxZ];
}

/** The parts of a tile that can affect a prop or a footprint across its boundary. */
export interface Neighbour {
  /** The source frame of the features and heights. */
  id: string;
  /** Features before the build applies the overrides. */
  features: TileFeature[];
  /** Building ids that the build omits. */
  removed?: readonly string[];
  /** Road overrides that affect the width and presence of carriageways. */
  roads?: Overrides['roads'];
  /** Landmark footprints that replace buildings in the source tile. */
  heroes?: { slug: string; ring: XZ[] }[];
  /** The flattened surface the build uses for facade heights. */
  height?: Float32Array;
}

/** Test in the owner's tile frame, as the build does before it replaces a footprint with a landmark. */
export function underLandmark(centre: XZ, heroes: Neighbour['heroes']): boolean {
  return heroes?.some((h) => pointInRing(centre, h.ring)) ?? false;
}

/** Footprints in the target frame. Exclude removed buildings and those the build replaces with landmarks. */
export function footprintsOf(features: readonly TileFeature[], tile: string, dx = 0, dz = 0, skip: ReadonlySet<string> = new Set(), heroes: Neighbour['heroes'] = []): Footprint[] {
  const out: Footprint[] = [];
  for (const f of features) {
    if (f.kind !== 'building' || skip.has(f.id)) continue;
    for (const source of polygonsOf(f)) {
      const outer = source[0];
      if (!outer || outer.length < 3) continue;
      const centre = ringCentre(outer);
      if (underLandmark(centre, heroes)) continue;
      const polygon = dx || dz ? source.map((ring) => ring.map(([x, z]): XZ => [x + dx, z + dz])) : source;
      out.push({ id: f.id, tile, polygon, box: bounds(polygon[0]!), areaM2: polygonArea(source), centre: [centre[0] + dx, centre[1] + dz], feature: f });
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
  /** The original way id, shared by its pieces across tile edges. */
  id: string;
  /** The `highway` class. */
  cls: string;
  /** True when traffic drives on it (the same rule as the tile build). */
  vehicle: boolean;
  /** Carriageway width the build draws, in metres. */
  widthM: number;
  /** Bounds of the centreline before the road widens to a ribbon. */
  box: Footprint['box'];
  /** Ordered samples of the centreline in the review tile's frame. */
  line: XZ[];
  /** Metres in this piece of the way. */
  lengthM: number;
  /** Source tags, including any evidence of a passage. */
  feature: TileFeature;
}

/** Like the build, draw only LineString roads. The partition gives each piece its own line. */
export function roadLinesOf(features: readonly TileFeature[], overrides: Overrides['roads'] = {}, dx = 0, dz = 0): RoadLine[] {
  const out: RoadLine[] = [];
  for (const f of features) {
    if (f.kind !== 'road' || f.geometry.type !== 'LineString') continue;
    const source = f.geometry.coordinates as XZ[];
    const override = overrides[f.id];
    if (source.length < 2 || override?.remove) continue;
    const cls = tag(f, 'highway') ?? '';
    const spec = roadSpec(cls, override?.surface ?? tag(f, 'surface'));
    const line = dx || dz ? source.map(([x, z]): XZ => [x + dx, z + dz]) : source;
    out.push({ id: f.id, cls, vehicle: spec.vehicle, widthM: override?.width ?? spec.width, line, box: bounds(line), lengthM: lineLength(line), feature: f });
  }
  return out;
}

/** The same neighbour walls and roads for the starter files and the mechanical review. */
export function surrounding(id: string, neighbours: readonly Neighbour[]): { buildings: Footprint[]; roads: RoadLine[] } {
  const buildings: Footprint[] = [];
  const roads: RoadLine[] = [];
  for (const n of neighbours) {
    const { dx, dz } = tileOffset(n.id, id);
    buildings.push(...footprintsOf(n.features, n.id, dx, dz, new Set(n.removed), n.heroes));
    roads.push(...roadLinesOf(n.features, n.roads, dx, dz));
  }
  return { buildings, roads };
}

/** The mapped aerodrome ground of a tile (`aeroway=aerodrome` areas), as polygons. */
export function aerodromeOf(features: readonly TileFeature[]): Polygon[] {
  return features.filter((f) => f.properties.aeroway === 'aerodrome' && f.kind !== 'building').flatMap(polygonsOf);
}

/** True when a tile-local point is inside the tile. */
export function inTile(p: XZ): boolean {
  return p[0] >= 0 && p[0] < TILE_SIZE_M && p[1] >= 0 && p[1] < TILE_SIZE_M;
}
