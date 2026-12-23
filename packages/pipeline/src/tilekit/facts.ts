// The facts of one tile that a curator needs before the notes are written: position, places, roads, buildings, terrain, removal candidates and spawn points. Every number is computed from the tile's inputs.
import { BASE_ELEVATION_M, TILE_SIZE_M, localToLonLat, tileOrigin } from '@ktm/geo';
import type { Overrides, Prop } from '@ktm/schema';
import { meshHeightAt } from '../build/flatten.ts';
import { aerodromeOf, clearance, footprintsOf, inTile, roadLinesOf, surrounding, tag, tileOffset, underLandmark, type Footprint, type Neighbour, type RoadLine, type TileFeature } from './features.ts';
import { bearing, pointInPolygon, type XZ } from './geometry.ts';
import { groundsEvidence, reviewRemoval } from './removal.ts';
import { RULES } from './rules.ts';

/** What the facts cannot give: a curator reads the municipality and the ward from a reverse geocode. */
export const GEOCODE_NOTE = 'The municipality and the ward are not in the tile data. Take them from a reverse geocode of the centre and the four corners; a tile can span two.';

/** A place label as the published tiles carry it (`labels.json`), in the frame of its own tile. */
export interface PlaceLabel { id: string; name?: string; nameNe?: string; rank: string; x: number; z: number }

/** Everything the facts are computed from, already loaded. */
export interface FactsInput {
  /** The tile to describe. */
  id: string;
  /** Local features for the snapshot totals. */
  features: TileFeature[];
  /** Features across a seam affect clearance, but not the local totals. */
  neighbours: Neighbour[];
  /** Use the road widths and omissions of the current tile build. */
  overrides?: Overrides;
  /** Landmark replacements affect suggestions, not the counts in the source data. */
  heroes?: Neighbour['heroes'];
  /** The built terrain heights; without them the spawn points and terrain range are absent. */
  height: Float32Array | undefined;
  /** The zone the build gives the tile. */
  zone: string;
  /** The place labels of the tile and of the tiles around it. */
  places: { tile: string; places: PlaceLabel[] }[];
  /** The neighbourhood name the partition summary gives the tile; it can be a place outside the tile. */
  partitionName?: string;
}

/** A latitude and longitude in degrees. */
export interface LatLon { lat: number; lon: number }

/** A named place seen from the tile. */
export interface PlaceFact {
  id: string;
  name: string;
  nameNe?: string;
  rank: string;
  /** The tile that holds the place. */
  tile: string;
  /** Position in the frame of the tile under study, whole metres. */
  x: number;
  z: number;
  /** Distance from the centre of the tile, whole metres. */
  distanceM: number;
  /** Direction from the centre of the tile. */
  bearing: string;
  /** Distance past the edge of the tile; 0 for a place inside it. */
  edgeM: number;
}

/** One named road, summed over its ways in the tile. */
export interface RoadFact { cls: string; name: string; nameNe?: string; lengthM: number; ways: number }

/** One building footprint worth a line in the notes. */
export interface BuildingFact { id: string; name?: string; nameNe?: string; areaM2: number; storeys?: number; x: number; z: number }

/** A footprint that the removal rule allows, with the rule it meets. */
export interface RemovalFact { id: string; areaM2: number; x: number; z: number; rule: string }

/** The facts of one tile. */
export interface TileFacts {
  /** The tile these facts describe. */
  id: string;
  /** The zone in the current build. */
  zone: string;
  /** The first reverse geocode point. */
  centre: LatLon;
  /** Boundary points for a tile that can cross administrative borders. */
  corners: { nw: LatLon; ne: LatLon; sw: LatLon; se: LatLon };
  /** The reminder that the municipality needs a reverse geocode. */
  geocode: string;
  /** Places in and near the tile, including names from the partition. */
  places: { partitionName?: string; inside: PlaceFact[]; nearest?: PlaceFact; outside: PlaceFact[] };
  /** Metres of local roads after overrides, with named ways grouped by class. */
  roads: { vehicleM: number; byClass: Record<string, number>; named: RoadFact[] };
  /** Snapshot counts and outlines worth a separate map review. */
  buildings: {
    /** All source footprints, including buildings the build replaces. */
    count: number;
    /** Counts by the `building` tag. */
    byTag: Record<string, number>;
    /** Buildings and points by `amenity`. */
    byAmenity: Record<string, number>;
    /** Footprints with a name, largest first. */
    named: BuildingFact[];
    /** The largest footprints for comparison with claims in the notes. */
    largest: BuildingFact[];
    /** Outlines that contain distinct buildings and need a grounds review on the map. */
    grounds: BuildingFact[];
    /** Source footprints whose centres lie on airport grounds. */
    inAerodrome: { count: number; ids: string[] };
  };
  /** Lowest and highest ground, metres above sea level. */
  terrain?: { minM: number; maxM: number };
  /** Candidates with geometric evidence, not instructions to delete. */
  removals: RemovalFact[];
  /** Suggested starts clear of retained walls on either side of a seam. */
  spawns: { taxi: Prop[]; ped: Prop[] };
}

const round = (v: number, digits = 0): number => { const k = 10 ** digits; return Math.round(v * k) / k; };

/** Latitude and longitude of a tile-local point. */
function latLon(id: string, x: number, z: number): LatLon {
  const o = tileOrigin(id);
  const p = localToLonLat(o.x + x, o.z + z);
  return { lat: round(p.lat, 6), lon: round(p.lon, 6) };
}

/** The place labels around the tile, each seen from the tile centre, nearest first. */
function placeFacts(input: FactsInput): PlaceFact[] {
  const half = TILE_SIZE_M / 2;
  const out: PlaceFact[] = [];
  for (const { tile, places } of input.places) {
    const { dx, dz } = tileOffset(tile, input.id);
    for (const p of places) {
      const name = p.name ?? p.nameNe;
      if (!name) continue;
      const x = p.x + dx;
      const z = p.z + dz;
      const edgeM = Math.hypot(Math.max(0, -x, x - TILE_SIZE_M), Math.max(0, -z, z - TILE_SIZE_M));
      out.push({ id: p.id, name, ...(p.nameNe && p.nameNe !== name ? { nameNe: p.nameNe } : {}), rank: p.rank, tile, x: round(x), z: round(z), distanceM: round(Math.hypot(x - half, z - half)), bearing: bearing(x - half, z - half).name, edgeM: round(edgeM) });
    }
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}

/** Sum the pieces in the tile, but count each named way once even when it re-enters the tile. */
function roadFacts(roads: readonly RoadLine[]): TileFacts['roads'] {
  const byClass: Record<string, number> = {};
  const named = new Map<string, RoadFact & { widthM: number }>();
  const seen = new Set<string>();
  for (const r of roads) {
    byClass[r.cls] = (byClass[r.cls] ?? 0) + r.lengthM;
    const name = tag(r.feature, 'name');
    if (!name) continue;
    const key = `${r.cls}|${name}`;
    const nameNe = tag(r.feature, 'name:ne');
    const row = named.get(key) ?? { cls: r.cls, name, ...(nameNe && nameNe !== name ? { nameNe } : {}), lengthM: 0, ways: 0, widthM: r.widthM };
    row.lengthM += r.lengthM;
    if (!seen.has(r.id)) row.ways += 1;
    seen.add(r.id);
    named.set(key, row);
  }
  for (const k of Object.keys(byClass)) byClass[k] = round(byClass[k]!);
  const rows = [...named.values()].sort((a, b) => round(b.lengthM) - round(a.lengthM) || b.widthM - a.widthM);
  return {
    vehicleM: round(roads.filter((r) => r.vehicle).reduce((sum, r) => sum + r.lengthM, 0)),
    byClass,
    named: rows.map(({ widthM: _widthM, ...row }) => ({ ...row, lengthM: round(row.lengthM) })),
  };
}

/** One footprint as a fact line. */
function buildingFact(fp: Footprint): BuildingFact {
  const name = tag(fp.feature, 'name');
  const nameNe = tag(fp.feature, 'name:ne');
  const storeys = Number.parseInt(tag(fp.feature, 'building:levels') ?? '', 10);
  return {
    id: fp.id,
    ...(name ? { name } : {}),
    ...(nameNe && nameNe !== name ? { nameNe } : {}),
    areaM2: round(fp.areaM2),
    ...(Number.isFinite(storeys) ? { storeys } : {}),
    x: round(fp.centre[0]),
    z: round(fp.centre[1]),
  };
}

/** Counts of a tag value over features, most frequent first. */
function countBy(features: readonly TileFeature[], key: string): Record<string, number> {
  const counts = new Map<string, number>();
  for (const f of features) {
    const v = tag(f, key);
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return Object.fromEntries([...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

/** Suggest only unambiguous cases. A named building or a point of interest needs a separate review. */
function removalFacts(own: readonly Footprint[], roads: readonly RoadLine[], kept: readonly Footprint[]): RemovalFact[] {
  const out: RemovalFact[] = [];
  for (const fp of own) {
    // The check accepts the removal of a roof, but the facts do not propose it: the real structure is there.
    if (fp.feature.geometry.type !== 'Polygon' || tag(fp.feature, 'building') === 'roof' || tag(fp.feature, 'name') || tag(fp.feature, 'name:ne') || fp.feature.properties.poi) continue;
    const decision = reviewRemoval(fp, roads, kept);
    if (decision.level !== 'info') continue;
    out.push({ id: fp.id, areaM2: round(fp.areaM2, 1), x: round(fp.centre[0]), z: round(fp.centre[1]), rule: decision.reason });
  }
  return out;
}

/** Margin that a suggested start keeps from the tile edge, in metres. */
const SPAWN_EDGE_M = 25;
/** Extra wall clearance of a suggested start over the limit of the check, in metres. */
const SPAWN_SPARE_M = 0.3;
/** Classes of road with a side where walkers start. */
const WALK_ROADS = new Set(['residential', 'living_street', 'service', 'unclassified', 'tertiary', 'pedestrian']);
/** Classes of way made for walkers; a start stands on the centreline. */
const FOOT_WAYS = new Set(['footway', 'path', 'pedestrian', 'steps']);

/** Points along a polyline every `every` metres from `first`, each with the unit direction of travel. */
function along(line: readonly XZ[], every: number, first: number): { p: XZ; dir: XZ }[] {
  const out: { p: XZ; dir: XZ }[] = [];
  let next = first;
  let walked = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (length > 0 && next <= walked + length) {
      const t = (next - walked) / length;
      out.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] });
      next += every;
    }
    walked += length;
  }
  return out;
}

/**
 * Taxi and walker starts on road edges that pass the prop rules of the check: inside the tile, on the terrain, outside
 * every footprint and clear of the walls. Kathmandu drives on the left, so a taxi stands on the left of its heading.
 */
function suggestSpawns(roads: readonly RoadLine[], footprints: readonly Footprint[], height: Float32Array): TileFacts['spawns'] {
  const y = (p: XZ): number => round(meshHeightAt(height, p[0], p[1]) - BASE_ELEVATION_M, 2);
  const inner = (p: XZ): boolean => p[0] >= SPAWN_EDGE_M && p[0] <= TILE_SIZE_M - SPAWN_EDGE_M && p[1] >= SPAWN_EDGE_M && p[1] <= TILE_SIZE_M - SPAWN_EDGE_M;
  const clear = (p: XZ): boolean => {
    const c = clearance(p, footprints);
    return !c.inside && c.wallM >= RULES.spawnWallM + SPAWN_SPARE_M;
  };
  const prop = (type: Prop['type'], p: XZ, dir: XZ): Prop => ({ type, x: round(p[0], 2), y: y([round(p[0], 2), round(p[1], 2)]), z: round(p[1], 2), rotY: round(Math.atan2(dir[0], dir[1]), 2), scale: 1 });
  const apart = (p: XZ, others: readonly Prop[], gap: number): boolean => others.every((o) => Math.hypot(o.x - p[0], o.z - p[1]) >= gap);
  /** The first point at one of the offsets to the left of travel that is inside the margin and clear of walls. */
  const leftOf = (s: { p: XZ; dir: XZ }, offsets: readonly number[]): XZ | undefined => {
    for (const off of offsets) {
      const p: XZ = [s.p[0] + s.dir[1] * off, s.p[1] - s.dir[0] * off];
      if (inner(p) && inTile(p) && clear(p)) return p;
    }
    return undefined;
  };

  /** Up to `most` of the candidates, spread out: the one nearest the tile centre first, then each time the one farthest from those chosen. */
  const spread = (candidates: readonly Prop[], most: number, gap: number): Prop[] => {
    const half = TILE_SIZE_M / 2;
    const chosen: Prop[] = [];
    let pool = [...candidates].sort((a, b) => Math.hypot(a.x - half, a.z - half) - Math.hypot(b.x - half, b.z - half));
    while (pool.length && chosen.length < most) {
      const nearestChosen = (c: Prop): number => Math.min(...chosen.map((o) => Math.hypot(o.x - c.x, o.z - c.z)));
      const next = chosen.length ? pool.reduce((best, c) => (nearestChosen(c) > nearestChosen(best) ? c : best)) : pool[0]!;
      chosen.push(next);
      pool = pool.filter((c) => apart([c.x, c.z], chosen, gap));
    }
    return chosen;
  };

  // Taxis stand on the widest roads: the classes within 4 m of the widest carriageway in the tile.
  const drive = roads.filter((r) => r.vehicle && r.lengthM >= 40);
  const widest = Math.max(0, ...drive.map((r) => r.widthM));
  const taxiAt: Prop[] = [];
  for (const r of drive.filter((d) => d.widthM >= widest - 4)) {
    for (const s of along(r.line, 20, Math.min(30, r.lengthM / 2))) {
      const side = Math.max(r.widthM / 2 - 1.4, 0.8);
      const p = leftOf(s, [side, side / 2]);
      if (p) taxiAt.push(prop('taxi_spawn', p, s.dir));
    }
  }
  const taxi = spread(taxiAt, 3, 120);

  // Walkers start on foot ways, and on the left edge of the small streets.
  const pedAt: Prop[] = [];
  for (const r of roads) {
    const foot = FOOT_WAYS.has(r.cls);
    if (!(foot ? r.lengthM >= 25 : WALK_ROADS.has(r.cls) && r.lengthM >= 40)) continue;
    for (const s of along(r.line, 15, Math.min(30, r.lengthM / 2))) {
      const p = leftOf(s, foot ? [0] : [r.widthM / 2 - 0.5, r.widthM / 4, 0]);
      if (p) pedAt.push(prop('ped_spawn', p, s.dir));
    }
  }
  let ped = spread(pedAt, 8, 90);
  if (ped.length < RULES.pedSpawns[0]) ped = spread(pedAt, 8, 45);
  return { taxi, ped };
}

/** Compute the facts of one tile. Pure: reads only `input`. */
export function tileFacts(input: FactsInput): TileFacts {
  const { id, features } = input;
  const own = footprintsOf(features, id);
  const around = surrounding(id, input.neighbours);
  const visible = own.filter((fp) => !underLandmark(fp.centre, input.heroes));
  const kept = [...visible.filter((fp) => !input.overrides?.buildings[fp.id]?.remove), ...around.buildings];
  const roads = roadLinesOf(features, input.overrides?.roads);
  const places = placeFacts(input);
  const buildings = features.filter((f) => f.kind === 'building');
  const ground = aerodromeOf(features);
  const airside = own.filter((fp) => ground.some((g) => pointInPolygon(fp.centre, g)));
  const bySize = [...own].sort((a, b) => b.areaM2 - a.areaM2);
  let terrain: TileFacts['terrain'];
  if (input.height) {
    let minM = Infinity;
    let maxM = -Infinity;
    for (const h of input.height) { minM = Math.min(minM, h); maxM = Math.max(maxM, h); }
    terrain = { minM: round(minM, 1), maxM: round(maxM, 1) };
  }
  return {
    id,
    zone: input.zone,
    centre: latLon(id, TILE_SIZE_M / 2, TILE_SIZE_M / 2),
    corners: { nw: latLon(id, 0, 0), ne: latLon(id, TILE_SIZE_M, 0), sw: latLon(id, 0, TILE_SIZE_M), se: latLon(id, TILE_SIZE_M, TILE_SIZE_M) },
    geocode: GEOCODE_NOTE,
    places: {
      ...(input.partitionName ? { partitionName: input.partitionName } : {}),
      inside: places.filter((p) => p.edgeM === 0),
      nearest: places[0],
      outside: places.filter((p) => p.edgeM > 0).slice(0, 5),
    },
    roads: roadFacts(roads),
    buildings: {
      count: own.length,
      byTag: countBy(buildings, 'building'),
      byAmenity: countBy(features.filter((f) => f.kind === 'building' || f.kind === 'poi'), 'amenity'),
      named: bySize.filter((fp) => tag(fp.feature, 'name')).map(buildingFact),
      largest: bySize.slice(0, 8).map(buildingFact),
      grounds: visible.filter((fp) => groundsEvidence(fp, kept)).map(buildingFact),
      inAerodrome: { count: airside.length, ids: airside.map((fp) => fp.id) },
    },
    terrain,
    removals: removalFacts(visible, [...roads, ...around.roads], kept),
    spawns: input.height ? suggestSpawns(roads, kept, input.height) : { taxi: [], ped: [] },
  };
}

const coord = (p: LatLon): string => `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
const placeLine = (p: PlaceFact): string => `${p.id} "${p.name}"${p.nameNe ? ` (${p.nameNe})` : ''} ${p.rank}, ${p.distanceM} m ${p.bearing} of the centre${p.edgeM ? `, ${p.edgeM} m past the tile edge, in ${p.tile}` : `, at (${p.x}, ${p.z})`}`;
const buildingLine = (b: BuildingFact): string => `${b.id}${b.name ? ` "${b.name}"` : ''} ${b.areaM2} m2${b.storeys ? `, ${b.storeys} storeys` : ''}, at (${b.x}, ${b.z})`;
const counts = (c: Record<string, number>, most = 12): string => Object.entries(c).slice(0, most).map(([k, n]) => `${k} ${n}`).join(', ') || 'none';

/** The facts as the text a curator reads in the terminal. */
export function formatFacts(f: TileFacts): string[] {
  const out = [
    `facts ${f.id}: zone ${f.zone}`,
    `  centre ${coord(f.centre)}; corners NW ${coord(f.corners.nw)}, NE ${coord(f.corners.ne)}, SW ${coord(f.corners.sw)}, SE ${coord(f.corners.se)}`,
    `  ${f.geocode}`,
    'places:',
  ];
  if (f.places.partitionName) {
    const named = [...f.places.inside, ...f.places.outside].find((p) => p.name === f.places.partitionName || p.nameNe === f.places.partitionName);
    if (named && named.edgeM > 0) out.push(`  the partition names the tile "${f.places.partitionName}". "${named.name}" is not inside the tile: it is ${named.distanceM} m ${named.bearing} of the centre, ${named.edgeM} m past the tile edge`);
    else if (named) out.push(`  the partition names the tile "${f.places.partitionName}", a place inside the tile`);
    else out.push(`  the partition names the tile "${f.places.partitionName}"; no place label with that name is in the tile or beside it, so the place can be outside the tile`);
  }
  if (!f.places.inside.length) out.push('  no named place inside the tile');
  for (const p of f.places.inside) out.push(`  inside: ${placeLine(p)}`);
  if (f.places.nearest && f.places.nearest.edgeM > 0) out.push(`  nearest: ${placeLine(f.places.nearest)}`);
  for (const p of f.places.outside.filter((o) => o !== f.places.nearest)) out.push(`  outside: ${placeLine(p)}`);
  out.push(`roads: ${f.roads.vehicleM} m of vehicle road; by class: ${Object.entries(f.roads.byClass).sort((a, b) => b[1] - a[1]).map(([k, m]) => `${k} ${m} m`).join(', ') || 'none'}`);
  for (const r of f.roads.named) out.push(`  ${r.cls} ${r.lengthM} m "${r.name}"${r.nameNe ? ` (${r.nameNe})` : ''}, ${r.ways} way${r.ways === 1 ? '' : 's'}`);
  out.push(`buildings: ${f.buildings.count}; by building tag: ${counts(f.buildings.byTag)}; by amenity (buildings and points): ${counts(f.buildings.byAmenity)}`);
  for (const b of f.buildings.named.slice(0, 40)) out.push(`  named: ${buildingLine(b)}`);
  if (f.buildings.named.length > 40) out.push(`  named: ${f.buildings.named.length - 40} more in facts.json`);
  for (const b of f.buildings.largest) out.push(`  largest: ${buildingLine(b)}`);
  for (const b of f.buildings.grounds) out.push(`  possible grounds outline with separate buildings inside; verify the map history: ${buildingLine(b)}`);
  if (f.buildings.inAerodrome.count) out.push(`  inside the mapped aerodrome: ${f.buildings.inAerodrome.count} of ${f.buildings.count} footprints; style them institutional when the zone is not airport`);
  out.push(f.terrain ? `terrain: ${f.terrain.minM} to ${f.terrain.maxM} m above sea level` : 'terrain: not built');
  out.push(`removal candidates: ${f.removals.length}. The snapshot can omit covered, tunnel, bridge and level tags. Verify the road on the map first.`);
  for (const r of f.removals.slice(0, 30)) out.push(`  remove? ${r.id} ${r.areaM2} m2 at (${r.x}, ${r.z}): ${r.rule}`);
  if (f.removals.length > 30) out.push(`  ${f.removals.length - 30} more in facts.json`);
  out.push(`suggested spawns (check the counts and positions): ${f.spawns.taxi.length} taxi, ${f.spawns.ped.length} walker`);
  for (const p of [...f.spawns.taxi, ...f.spawns.ped]) out.push(`  ${JSON.stringify(p)}`);
  return out;
}
