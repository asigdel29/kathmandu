// Evidence for a footprint removal, shared by the starter facts and the tile check.
import polygonClipping from 'polygon-clipping';
import { sampleAlong } from '../build/props.ts';
import { ROAD_SAMPLE_M, ribbonEdges } from '../build/roads.ts';
import { resamplePolyline } from '../geom/resample.ts';
import { VEHICLE_ROADS } from '../osm/classify.ts';
import { tag, type Footprint, type RoadLine, type TileFeature } from './features.ts';
import { interiorRuns, lineLength, polygonArea, ringDistance, type Polygon, type XZ } from './geometry.ts';
import { RULES } from './rules.ts';

/** A warning requires a decision on the map. Only an info result can become a suggestion. */
interface Decision {
  /** Whether the geometry supports a removal, needs a review or contradicts it. */
  level: 'info' | 'warning' | 'error';
  /** The measured evidence, including the relevant feature ids. */
  reason: string;
  /** A possible grounds outline also needs a note about this particular footprint. */
  needsCitation?: boolean;
}

/** These are structures that can span a road, not obstructions to traffic. */
const OVER_ROAD = new Set(['roof', 'bridge', 'gate', 'gatehouse', 'carport']);

/** Positive evidence of a passage or a different level. Explicit negatives and the ground level are ordinary roads. */
function passage(f: TileFeature): string | undefined {
  for (const key of ['covered', 'tunnel', 'bridge', 'layer', 'level', 'building:min_level', 'min_height']) {
    const value = f.properties[key];
    if (value !== undefined && value !== false && !/^(?:no|false|ground|[+-]?0(?:\.0+)?)$/i.test(String(value))) return `${key}=${value}`;
  }
  if (f.properties.location === 'underground') return 'location=underground';
  const building = tag(f, 'building');
  return building && OVER_ROAD.has(building) ? `building=${building}` : undefined;
}

/** Two separate kept buildings wholly inside an otherwise unclassified outline are evidence of possible grounds. */
export function groundsEvidence(fp: Footprint, kept: readonly Footprint[]): string[] | undefined {
  if (fp.areaM2 <= RULES.groundsOverM2 || tag(fp.feature, 'building') !== 'yes') return;
  if (tag(fp.feature, 'height') || tag(fp.feature, 'building:levels')) return;
  const [x0, z0, x1, z1] = fp.box;
  let first: Footprint | undefined;
  for (const other of kept) {
    if (other.id === fp.id || other.areaM2 < RULES.borderlineUnderM2) continue;
    if (other.box[0] <= x0 || other.box[1] <= z0 || other.box[2] >= x1 || other.box[3] >= z1) continue;
    if (polygonClipping.difference(other.polygon, fp.polygon).length) continue;
    if (!first) first = other;
    else if (first.id !== other.id && !polygonClipping.intersection(first.polygon, other.polygon).length) return [first.id, other.id];
  }
}

/** The partition can split one way at a tile edge. Compare a footprint against all nearby pieces of that way. */
function nearbyWays(fp: Footprint, roads: readonly RoadLine[]): Iterable<RoadLine[]> {
  const [x0, z0, x1, z1] = fp.box;
  const ways = new Map<string, RoadLine[]>();
  for (const road of roads) {
    const half = road.widthM / 2;
    const [a, b, c, d] = road.box;
    if (a > x1 + half || c < x0 - half || b > z1 + half || d < z0 - half) continue;
    const parts = ways.get(road.id);
    if (parts) parts.push(road);
    else ways.set(road.id, [road]);
  }
  return ways.values();
}

/** Measure only complete crossings. A return to the same opening does not span a building. */
function crossingLength(runs: XZ[][], polygon: Polygon): number {
  const onWall = (p: XZ): boolean => ringDistance(p, polygon[0]!) < 1e-8;
  for (const first of runs) {
    const start = first[0]!;
    if (!onWall(start)) continue;
    // Reconnect only coincident ends in the same direction of travel, never two separate visits to the tile.
    let run = first;
    let end = first.at(-1)!;
    const used = new Set([first]);
    while (!onWall(end)) {
      const next = runs.find((r) => !used.has(r) && Math.hypot(r[0]![0] - end[0], r[0]![1] - end[1]) < 1e-8);
      if (!next) break;
      used.add(next);
      run = run.concat(next.slice(1));
      end = next.at(-1)!;
    }
    if (!onWall(end) || Math.hypot(end[0] - start[0], end[1] - start[1]) < RULES.crossingSpanM) continue;
    const length = lineLength(run);
    const middle = sampleAlong(run, length)[0]!;
    if (polygon.every((ring) => ringDistance([middle.x, middle.z], ring) >= RULES.crossingSpanM / 2)) return length;
  }
  return 0;
}

/** To the millimetre: at full precision the clipper fails on the nearly coincident edges of adjacent strips. */
function snap(polygon: Polygon): Polygon {
  return polygon.map((ring) => ring.map(([x, z]): XZ => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]));
}

/** The strips of the rendered carriageway, including bends but no round cap past an endpoint. */
function carriageway(road: RoadLine): Polygon[] {
  const points = resamplePolyline(road.line, ROAD_SAMPLE_M);
  const strips: Polygon[] = [];
  let [left, right] = ribbonEdges(points, 0, road.widthM);
  for (let i = 1; i < points.length; i++) {
    const [nextLeft, nextRight] = ribbonEdges(points, i, road.widthM);
    strips.push([[left, right, nextRight, nextLeft]]);
    left = nextLeft;
    right = nextRight;
  }
  return strips;
}

/** The strongest evidence for one footprint. A known passage takes precedence over all geometric shortcuts. */
export function reviewRemoval(fp: Footprint, roads: readonly RoadLine[], kept: readonly Footprint[]): Decision {
  // The build draws `building=roof` as a solid block, which closes a road or lane that runs under the real roof.
  // Remove this exception when the build draws open roofs.
  if (tag(fp.feature, 'building') === 'roof' && [...nearbyWays(fp, roads)].some((parts) => parts.some((r) => interiorRuns(r.line, fp.polygon).length))) {
    return { level: 'info', reason: 'building=roof is drawn as a solid block over a road or lane' };
  }
  const structure = passage(fp.feature);
  if (structure) return { level: 'error', reason: `${structure} can span a road; keep it` };
  let crossing: string | undefined;
  let foot: string | undefined;
  let overlap = 0;
  let beside = '';
  for (const parts of nearbyWays(fp, roads)) {
    const road = parts[0]!;
    const name = `${road.cls} ${road.id}`;
    const runs = parts.flatMap((r) => interiorRuns(r.line, fp.polygon));
    const level = parts.map((r) => passage(r.feature)).find(Boolean);
    if (!level && !VEHICLE_ROADS.has(road.cls)) {
      if (runs.length) foot = name;
      continue;
    }
    const inside = level ? 0 : crossingLength(runs, fp.polygon);
    if (inside) {
      crossing ??= `the centreline of ${name} crosses it for ${Number(inside.toFixed(2))} m`;
      continue;
    }
    // Clip the union, not a sum of strip areas: adjacent strips can cover the same patch at a turn.
    const covered = polygonClipping.intersection(snap(fp.polygon), parts.flatMap(carriageway).map(snap));
    const area = covered.reduce((sum, part) => sum + polygonArea(part), 0);
    if (level) {
      if (runs.length || area > 0) return { level: 'error', reason: `${name} has ${level}; keep the building over or under it` };
      continue;
    }
    if (area > overlap) {
      overlap = area;
      beside = name;
    }
  }
  if (fp.areaM2 < RULES.removeUnderM2) return { level: 'info', reason: `under ${RULES.removeUnderM2} m2` };
  const evidence = groundsEvidence(fp, kept);
  if (evidence) return {
    level: 'warning',
    needsCitation: true,
    reason: `possible grounds outline over ${evidence.join(' and ')}; verify the map history and cite the source in tile.md`,
  };
  if (crossing) return { level: 'info', reason: crossing };
  const fraction = overlap / fp.areaM2;
  const measured = `${overlap.toFixed(1)} m2 (${Math.round(100 * fraction)}%) on the carriageway of ${beside}`;
  if (overlap >= RULES.carriagewayM2 && fraction >= RULES.carriagewayFraction) return { level: 'info', reason: measured };
  if (fp.areaM2 < RULES.borderlineUnderM2) return { level: 'warning', reason: 'borderline size; verify a sliver on the map and give the reason in tile.md' };
  if (overlap) return { level: 'error', reason: `no clear crossing and only ${measured}` };
  return { level: 'error', reason: foot ? `only ${foot} crosses it, not a vehicle road` : 'no vehicle road crosses it or covers enough of it' };
}
