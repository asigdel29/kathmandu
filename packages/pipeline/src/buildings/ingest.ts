import { closeSync, createReadStream, openSync, writeSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { inGrid, localToLonLat, lonLatToLocal, tileIndexAt } from '@ktm/geo';
import { BUILDING_GRADES, type BuildingGrade } from '@ktm/schema';
import { classify } from '../osm/classify.ts';
import { readFeatures, type OsmFeature, type Position } from '../osm/read.ts';
import {
  DETECTED_AREA_M2, Deduper, FootprintIndex, assignGrade, clipStats, guessLevels, isCoreZone, parseHeight, parseLevels,
  ringCentroid, ringFromPairs, ringToPairs, zoneAtLocal, type Candidate, type Ring,
} from './merge.ts';

/** Area fetched from the two extra sources (degrees); wider than the tile grid, the merge keeps what lies inside the grid. */
export const FETCH_BBOX = { west: 85.18, south: 27.55, east: 85.55, north: 27.85 } as const;

export interface SourceStats { read: number; skipped: Record<string, number>; slivers: number; duplicates: number; contained: number; added: number }
export interface MergeStats {
  /** OpenStreetMap footprints (polygon parts) inside the tile grid, before the merge. */
  before: number;
  overture: SourceStats;
  openBuildings: SourceStats;
  /** Footprints inside the grid after the merge. */
  after: number;
  byGrade: Record<BuildingGrade, number>;
  clipFailures: number;
}

const emptySource = (): SourceStats => ({ read: 0, skipped: {}, slivers: 0, duplicates: 0, contained: 0, added: 0 });
const skip = (s: SourceStats, why: string): void => { s.skipped[why] = (s.skipped[why] ?? 0) + 1; };
const inGridAt = (x: number, z: number): boolean => { const { i, j } = tileIndexAt(x, z); return inGrid(i, j); };
const n0 = (n: number): string => n.toLocaleString('en-US');
const fmtSkips = (s: SourceStats): string => Object.entries(s.skipped).map(([k, v]) => `${n0(v)} ${k}`).join(', ') || 'none';

function toLocalRing(coords: Position[]): Ring {
  const pairs = coords.map(([lon, lat]) => { const p = lonLatToLocal(lon, lat); return [p.x, p.z] as [number, number]; });
  return ringFromPairs(pairs);
}

/** Closed lon/lat ring of a local ring, 7 decimals (1 cm). */
function toLonLatRing(r: Ring): Position[] {
  const out = ringToPairs(r).map(([x, z]) => { const p = localToLonLat(x, z); return [Math.round(p.lon * 1e7) / 1e7, Math.round(p.lat * 1e7) / 1e7] as Position; });
  out.push(out[0]!);
  return out;
}

function* outerRings(g: { type: string; coordinates: unknown }): Generator<Position[]> {
  if (g.type === 'Polygon') yield (g.coordinates as Position[][])[0]!;
  else if (g.type === 'MultiPolygon') for (const poly of g.coordinates as Position[][][]) yield poly[0]!;
}

class LineWriter {
  private fd: number; private buf: string[] = []; private size = 0;
  constructor(path: string) { this.fd = openSync(path, 'w'); }
  write(line: string): void { this.buf.push(line, '\n'); this.size += line.length + 1; if (this.size > 1 << 20) this.flush(); }
  private flush(): void { if (this.buf.length) writeSync(this.fd, this.buf.join('')); this.buf = []; this.size = 0; }
  close(): void { this.flush(); closeSync(this.fd); }
}

/** Overture buildings, one candidate per polygon part. Underground buildings (basements, tunnels) are skipped. */
export async function* overtureCandidates(path: string, stats: SourceStats): AsyncGenerator<Candidate> {
  for await (const raw of readFeatures(path)) {
    const f = raw as unknown as { id?: string; geometry: OsmFeature['geometry']; properties: Record<string, unknown> };
    stats.read++;
    const p = f.properties ?? {};
    if (p.is_underground === true) { skip(stats, 'underground'); continue; }
    const heightM = parseHeight(p.height), levels = parseLevels(p.num_floors);
    let n = 0;
    for (const ring of outerRings(f.geometry)) {
      if (ring.length < 4) { skip(stats, 'degenerate'); continue; }
      const local = toLocalRing(ring);
      const [cx, cz] = ringCentroid(local);
      if (!inGridAt(cx, cz)) { skip(stats, 'outside grid'); continue; }
      yield { id: `ov:${f.id}${n ? `#${n}` : ''}`, ring: local, heightM, levels };
      n++;
    }
  }
}

/**
 * Open Buildings v3 rows: `latitude,longitude,area_in_meters,confidence,"POLYGON((lon lat, ...))",plus_code` (no header).
 * Reads the gzip as it comes; rows outside FETCH_BBOX or outside the 12-900 m² range are skipped before the polygon is parsed.
 */
export async function* openBuildingsCandidates(path: string, stats: SourceStats): AsyncGenerator<Candidate> {
  const rl = createInterface({ input: createReadStream(path).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || line.startsWith('latitude')) continue;
    const c1 = line.indexOf(','), c2 = line.indexOf(',', c1 + 1), c3 = line.indexOf(',', c2 + 1), c4 = line.indexOf(',', c3 + 1);
    const lat = +line.slice(0, c1), lon = +line.slice(c1 + 1, c2);
    if (lat < FETCH_BBOX.south || lat > FETCH_BBOX.north || lon < FETCH_BBOX.west || lon > FETCH_BBOX.east) continue;
    stats.read++;
    const area = +line.slice(c2 + 1, c3);
    if (area < DETECTED_AREA_M2.min || area > DETECTED_AREA_M2.max) { skip(stats, 'area out of range'); continue; }
    const open = line.indexOf('((', c4), end = line.indexOf(')', open);
    const nums = line.slice(open + 2, end).split(/[ ,]+/).filter(Boolean).map(Number);
    if (nums.length < 8) { skip(stats, 'degenerate'); continue; }
    const pairs: Position[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pairs.push([nums[i]!, nums[i + 1]!]);
    const local = toLocalRing(pairs);
    const [cx, cz] = ringCentroid(local);
    if (!inGridAt(cx, cz)) { skip(stats, 'outside grid'); continue; }
    const plus = line.slice(line.lastIndexOf(',') + 1).replace(/"/g, '');
    yield { id: `ob:${plus}`, ring: local };
  }
}

export interface InputFiles { osm: string; overture?: string; openBuildings?: string; out: string }

async function dedupeStream(src: AsyncIterable<Candidate>, existing: FootprintIndex, stats: SourceStats): Promise<Candidate[]> {
  const d = new Deduper(existing);
  for await (const c of src) d.offer(c);
  stats.slivers = d.stats.slivers; stats.duplicates = d.stats.duplicates; stats.contained = d.stats.contained; stats.added = d.stats.added;
  return d.kept;
}

/**
 * Writes `files.out`: every OpenStreetMap feature (buildings gain a `grade`), then the Overture footprints
 * that duplicate no OpenStreetMap footprint, then the Open Buildings polygons that duplicate nothing so far.
 * Counts are polygon parts whose centroid lies inside the tile grid.
 */
export async function mergeBuildings(files: InputFiles, log: (line: string) => void = console.log): Promise<MergeStats> {
  const out = new LineWriter(files.out);
  const byGrade = Object.fromEntries(BUILDING_GRADES.map((g) => [g, 0])) as Record<BuildingGrade, number>;
  const osmRings: Ring[] = [];
  let before = 0;

  // 1. OpenStreetMap first: every feature passes through, buildings gain a grade.
  for await (const f of readFeatures(files.osm)) {
    if (classify(f) === 'building') {
      const tags = f.properties;
      const heightM = parseHeight(tags.height), levels = parseLevels(tags['building:levels']);
      let grade: BuildingGrade | undefined;
      for (const ring of outerRings(f.geometry)) {
        if (ring.length < 4) continue;
        const local = toLocalRing(ring);
        osmRings.push(local);
        const [cx, cz] = ringCentroid(local);
        grade ??= assignGrade({ src: 'osm', heightM, levels, core: isCoreZone(zoneAtLocal(cx, cz)) });
        if (inGridAt(cx, cz)) { before++; byGrade[grade]++; }
      }
      f.properties = { ...tags, grade: grade ?? assignGrade({ src: 'osm', heightM, levels, core: false }) };
    }
    out.write(JSON.stringify(f));
  }
  log(`footprints before the merge (OpenStreetMap, inside the grid): ${n0(before)}`);

  const overture = emptySource(), openBuildings = emptySource();
  const added: { cand: Candidate; src: 'overture' | 'openbuildings' }[] = [];

  // 2. Overture footprints with no OpenStreetMap footprint at IoU >= 0.3.
  if (files.overture) {
    const kept = await dedupeStream(overtureCandidates(files.overture, overture), new FootprintIndex(osmRings), overture);
    for (const cand of kept) added.push({ cand, src: 'overture' });
    log(`overture: read ${n0(overture.read)}, skipped ${fmtSkips(overture)}, slivers ${n0(overture.slivers)}, duplicates of OpenStreetMap (IoU >= 0.3) ${n0(overture.duplicates)}, inside one ${n0(overture.contained)}, added ${n0(overture.added)}`);
  }

  // 3. Open Buildings polygons with no footprint at IoU >= 0.3 in the set so far.
  if (files.openBuildings) {
    const merged = new FootprintIndex([...osmRings, ...added.map((a) => a.cand.ring)]);
    const kept = await dedupeStream(openBuildingsCandidates(files.openBuildings, openBuildings), merged, openBuildings);
    for (const cand of kept) added.push({ cand, src: 'openbuildings' });
    log(`open buildings: read ${n0(openBuildings.read)}, skipped ${fmtSkips(openBuildings)}, slivers ${n0(openBuildings.slivers)}, duplicates (IoU >= 0.3) ${n0(openBuildings.duplicates)}, inside one ${n0(openBuildings.contained)}, added ${n0(openBuildings.added)}`);
  }

  // 4. Write the added footprints with grade and height.
  for (const { cand, src } of added) {
    const [cx, cz] = ringCentroid(cand.ring);
    const zone = zoneAtLocal(cx, cz);
    const grade = assignGrade({ src, heightM: cand.heightM, levels: cand.levels, core: isCoreZone(zone) });
    byGrade[grade]++;
    const props: Record<string, string> = { building: 'yes', grade };
    if (cand.heightM !== undefined) props.height = String(cand.heightM);
    if (cand.levels !== undefined) props['building:levels'] = String(cand.levels);
    if (cand.heightM === undefined && cand.levels === undefined) props.levelsGuess = String(guessLevels(zone, cand.id));
    out.write(JSON.stringify({ type: 'Feature', id: cand.id, geometry: { type: 'Polygon', coordinates: [toLonLatRing(cand.ring)] }, properties: props }));
  }
  out.close();

  const after = before + added.length;
  log(`footprints after the merge: ${n0(after)} (${n0(added.length)} added)`);
  log(`by grade: ${BUILDING_GRADES.map((g) => `${g} ${n0(byGrade[g])}`).join(', ')}`);
  return { before, overture, openBuildings, after, byGrade, clipFailures: clipStats.failures };
}
