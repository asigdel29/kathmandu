// The mechanical review of one curated tile: overrides, props, the airport rule and tile.md, checked against the tile's features and terrain.
import { BASE_ELEVATION_M, TILE_SIZE_M, heightAt } from '@ktm/geo';
import { Overrides, PropsFile, type Prop } from '@ktm/schema';
import { meshHeightAt } from '../build/flatten.ts';
import { aerodromeOf, clearance, footprintsOf, inTile, pointOf, roadLinesOf, tag, tileOffset, type Footprint, type RoadLine, type TileFeature } from './features.ts';
import { lineCrossesRing, lineDistance, pointInPolygon, pointInRing, type Polygon, type XZ } from './geometry.ts';
import { bannedWords, citedIds, countClaims, hookCoordinates, longSentences, parseTileNotes, type CountClaim, type CountKind } from './notes.ts';
import { ROUNDING_M, RULES } from './rules.ts';

/** One result line of the check. An `error` fails the tile; a `warning` needs a look; an `info` records a decision. */
export interface Finding {
  level: 'error' | 'warning' | 'info';
  /** The rule that produced the line, for example `props.wall`. */
  rule: string;
  message: string;
}

/** Everything the check reads for one tile, already loaded. A missing file is `undefined`. */
export interface CheckInput {
  id: string;
  /** Text of world/tiles/<id>/overrides.json. */
  overridesText: string | undefined;
  /** Text of world/tiles/<id>/props.extra.json. */
  propsText: string | undefined;
  /** Text of world/tiles/<id>/tile.md. */
  notesText: string | undefined;
  /** The tile's features (data/features/<id>.geojsonl). */
  features: TileFeature[] | undefined;
  /** The features of the neighbour tiles that are present; `removed` lists the buildings their overrides remove. */
  neighbours: { id: string; features: TileFeature[]; removed?: readonly string[] }[];
  /** Landmark outlines on the tile, tile-local: the build draws no building whose centre is inside one. */
  heroes?: { slug: string; ring: XZ[] }[];
  /** The 65 x 65 terrain heights, metres above sea level. */
  height: Float32Array | undefined;
  /** True when `height` is the built height.f32 (flattened under roads), false for the raw terrain input. */
  heightIsBuilt: boolean;
  /** The zone the build gives the tile when overrides.json sets none. */
  defaultZone: string;
}

/** The findings of one tile and their counts. */
export interface CheckResult {
  id: string;
  findings: Finding[];
  errors: number;
  warnings: number;
}

/** Prop kinds that stand on a roof or hang in the air: the ground rules do not apply to them. */
const OFF_GROUND: ReadonlySet<string> = new Set(['water_tank', 'rebar', 'rooftop_clutter', 'parapet_pots', 'wires', 'banner']);
/** Prop kinds that hang on a facade: their `y` can be the base of the building. */
const FACADE: ReadonlySet<string> = new Set(['sign', 'awning', 'shutter']);
/** A facade prop within this distance of a wall belongs to that building, in metres. */
const FACADE_REACH_M = 3;
/** Road tags that mean a building stands over the road, so the footprint is not a data error. */
const PASSAGE_TAGS = ['covered', 'tunnel', 'layer'] as const;
/** Zones where a glass facade fits. */
const GLASS_ZONES: ReadonlySet<string> = new Set(['commercial', 'old-core']);

/** How the check finds the features of each count kind: by building tags and by the tags of points and grounds. */
const COUNT_MATCH: Record<CountKind, { label: string; test(f: TileFeature): boolean }> = {
  building: { label: 'building footprints', test: (f) => f.kind === 'building' },
  school: { label: 'amenity=school or building=school', test: (f) => tag(f, 'amenity') === 'school' || tag(f, 'building') === 'school' },
  college: { label: 'amenity=college or building=college', test: (f) => tag(f, 'amenity') === 'college' || tag(f, 'building') === 'college' },
  kindergarten: { label: 'amenity=kindergarten or building=kindergarten', test: (f) => tag(f, 'amenity') === 'kindergarten' || tag(f, 'building') === 'kindergarten' },
  hospital: { label: 'amenity=hospital or building=hospital', test: (f) => tag(f, 'amenity') === 'hospital' || tag(f, 'building') === 'hospital' },
  clinic: { label: 'amenity or building = clinic or health_post', test: (f) => ['clinic', 'health_post'].includes(tag(f, 'amenity') ?? '') || ['clinic', 'health_post'].includes(tag(f, 'building') ?? '') },
  temple: { label: 'amenity=place_of_worship (not christian or muslim) or building=temple', test: (f) => (tag(f, 'amenity') === 'place_of_worship' && !['christian', 'muslim'].includes(tag(f, 'religion') ?? '')) || ['temple', 'shrine'].includes(tag(f, 'building') ?? '') },
  worship: { label: 'amenity=place_of_worship', test: (f) => tag(f, 'amenity') === 'place_of_worship' },
  bank: { label: 'amenity=bank', test: (f) => tag(f, 'amenity') === 'bank' },
  greenhouse: { label: 'building=greenhouse', test: (f) => tag(f, 'building') === 'greenhouse' },
};

const fmt = (n: number): string => n.toFixed(2);
const at = (p: { x: number; z: number }): string => `(${p.x}, ${p.z})`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
/** The first items of a list, with the count of the rest, so that one finding stays one short line. */
const listed = (items: readonly string[], most = 8): string => items.slice(0, most).join(', ') + (items.length > most ? ` and ${items.length - most} more` : '');

/** The state shared by the rule groups of one run. */
interface Context {
  input: CheckInput;
  findings: Finding[];
  features: TileFeature[];
  byId: Map<string, TileFeature>;
  /** Parsed overrides; empty when the file is absent or does not follow the schema. */
  overrides: Overrides;
  zone: string;
  /** Footprints of the tile that the overrides keep. */
  own: Footprint[];
  /** Footprints of the tile and its neighbours that the overrides keep, in the frame of the tile. */
  all: Footprint[];
  roads: RoadLine[];
}

/** Check one tile. Pure: reads only `input`. */
export function checkTile(input: CheckInput): CheckResult {
  const findings: Finding[] = [];
  const done = (): CheckResult => ({
    id: input.id,
    findings,
    errors: findings.filter((f) => f.level === 'error').length,
    warnings: findings.filter((f) => f.level === 'warning').length,
  });
  if (!input.features) {
    findings.push({ level: 'error', rule: 'files', message: `no features file data/features/${input.id}.geojsonl; run: bun run pipeline fetch-inputs ${input.id}` });
    return done();
  }
  const features = input.features;
  const overrides = readOverrides(input, findings);
  const removedBuildings = new Set(Object.entries(overrides.buildings).filter(([, o]) => o.remove).map(([id]) => id));
  const removedRoads = new Set(Object.entries(overrides.roads).filter(([, o]) => o.remove).map(([id]) => id));
  const heroes = input.heroes ?? [];
  const own = footprintsOf(features, input.id, 0, 0, removedBuildings).filter((fp) => !heroes.some((h) => pointInRing(fp.centre, h.ring)));
  const all = [...own];
  for (const n of input.neighbours) {
    const { dx, dz } = tileOffset(n.id, input.id);
    all.push(...footprintsOf(n.features, n.id, dx, dz, new Set(n.removed ?? [])));
  }
  const ctx: Context = {
    input, findings, features, overrides, own, all,
    byId: new Map(features.map((f) => [f.id, f])),
    zone: overrides.zone ?? input.defaultZone,
    roads: roadLinesOf(features, removedRoads),
  };
  checkOverrides(ctx);
  checkProps(ctx);
  checkAirport(ctx);
  checkNotes(ctx);
  return done();
}

/** Parse overrides.json; schema faults become errors and the check goes on with empty overrides. */
function readOverrides(input: CheckInput, findings: Finding[]): Overrides {
  const empty = Overrides.parse({});
  if (input.overridesText === undefined) {
    findings.push({ level: 'warning', rule: 'files', message: 'no overrides.json: the tile keeps every pipeline default' });
    return empty;
  }
  let json: unknown;
  try {
    json = JSON.parse(input.overridesText);
  } catch (e) {
    findings.push({ level: 'error', rule: 'overrides.schema', message: `overrides.json is not JSON: ${(e as Error).message}` });
    return empty;
  }
  const parsed = Overrides.safeParse(json);
  if (parsed.success) return parsed.data;
  for (const issue of parsed.error.issues) {
    findings.push({ level: 'error', rule: 'overrides.schema', message: `overrides.json ${issue.path.join('.') || '(root)'}: ${issue.message}` });
  }
  return empty;
}

/** Override ids, removals and glass facades. */
function checkOverrides(ctx: Context): void {
  const { findings, overrides, byId } = ctx;
  const glass: string[] = [];
  for (const [id, o] of Object.entries(overrides.buildings)) {
    const f = byId.get(id);
    if (!f || f.kind !== 'building') {
      findings.push({ level: 'error', rule: 'overrides.id', message: `building ${id} ${f ? `is a ${f.kind} in the features` : 'is not in the features'}` });
      continue;
    }
    if (o.remove) findings.push(removalFinding(ctx, f));
    if (o.style === 'commercial_glass' && !GLASS_ZONES.has(ctx.zone)) glass.push(id);
  }
  if (glass.length) {
    findings.push({ level: 'warning', rule: 'overrides.glass', message: `${plural(glass.length, 'building')} with commercial_glass in zone ${ctx.zone}; glass fits zone commercial or old-core: ${listed(glass)}` });
  }
  for (const id of Object.keys(overrides.roads)) {
    const f = byId.get(id);
    if (!f || f.kind !== 'road') findings.push({ level: 'error', rule: 'overrides.id', message: `road ${id} ${f ? `is a ${f.kind} in the features` : 'is not in the features'}` });
  }
}

/** The rule a removal meets (an info line), or the reason it meets none (an error). */
function removalFinding(ctx: Context, f: TileFeature): Finding {
  const footprints = footprintsOf([f], ctx.input.id);
  const areaM2 = footprints.reduce((sum, fp) => sum + fp.areaM2, 0);
  const head = `remove ${f.id} (${areaM2.toFixed(1)} m2)`;
  if (areaM2 < RULES.removeUnderM2) return { level: 'info', rule: 'overrides.remove', message: `${head}: under ${RULES.removeUnderM2} m2` };
  const crossing = ctx.roads.filter((r) => footprints.some((fp) => lineCrossesRing(r.line, fp.polygon[0]!)));
  const describe = (r: RoadLine): string => `${r.cls} ${r.id}`;
  const open = crossing.filter((r) => r.vehicle && !PASSAGE_TAGS.some((t) => r.feature.properties[t] !== undefined));
  if (open[0]) return { level: 'info', rule: 'overrides.remove', message: `${head}: the centreline of ${describe(open[0])} crosses it` };
  const passage = crossing.find((r) => r.vehicle);
  if (passage) {
    const tags = PASSAGE_TAGS.filter((t) => passage.feature.properties[t] !== undefined).map((t) => `${t}=${String(passage.feature.properties[t])}`).join(', ');
    return { level: 'error', rule: 'overrides.remove', message: `${head}: ${describe(passage)} crosses it but has ${tags}, so the building stands over the road; keep it` };
  }
  const foot = crossing[0];
  let why = 'no road centreline crosses it';
  if (foot) why = `only ${describe(foot)} crosses it, and that is not a vehicle road`;
  else {
    // A footprint that reaches into the drawn carriageway is the common reason for a removal that the rule does not allow.
    let deepest = 0;
    let beside: RoadLine | undefined;
    for (const r of ctx.roads) {
      if (!r.vehicle) continue;
      for (const fp of footprints) for (const p of fp.polygon[0]!) {
        const into = r.widthM / 2 - lineDistance(p, r.line);
        if (into > deepest) { deepest = into; beside = r; }
      }
    }
    if (beside) why = `it reaches ${deepest.toFixed(1)} m into the carriageway of ${describe(beside)}, but the centreline does not cross it`;
  }
  return { level: 'error', rule: 'overrides.remove', message: `${head}: ${RULES.removeUnderM2} m2 or more and ${why}` };
}

/** Parse props.extra.json; a schema fault is one error and no prop is checked. */
function readProps(ctx: Context): Prop[] {
  if (ctx.input.propsText === undefined) return [];
  try {
    return PropsFile.parse(JSON.parse(ctx.input.propsText)).props;
  } catch (e) {
    const message = (e as Error).message.replace(/\s+/g, ' ').slice(0, 300);
    ctx.findings.push({ level: 'error', rule: 'props.schema', message: `props.extra.json does not follow the schema: ${message}` });
    return [];
  }
}

/** Position, terrain, footprint, wall and road rules for each prop, then the spawn counts. */
function checkProps(ctx: Context): void {
  const { findings, input } = ctx;
  const props = readProps(ctx);
  if (!input.height) findings.push({ level: 'warning', rule: 'props.terrain', message: `no terrain for the tile: prop heights are not checked; run: bun run pipeline build ${input.id}` });
  else if (!input.heightIsBuilt) findings.push({ level: 'warning', rule: 'props.terrain', message: `no built height.f32: prop heights are checked against the raw terrain, which differs beside roads; run: bun run pipeline build ${input.id}` });
  const vehicleRoads = ctx.roads.filter((r) => r.vehicle);
  const offBand: string[] = [];
  props.forEach((p, k) => {
    const name = `prop ${k} ${p.type} ${at(p)}`;
    const xz: XZ = [p.x, p.z];
    if (!inTile(xz)) {
      findings.push({ level: 'error', rule: 'props.tile', message: `${name} is outside the tile (0 to 800 m)` });
      return;
    }
    if (OFF_GROUND.has(p.type)) return;
    const c = clearance(xz, ctx.all);
    if (input.height) {
      const height = input.height;
      const ground = (x: number, z: number): number => meshHeightAt(height, x, z) - BASE_ELEVATION_M;
      let off = Math.min(Math.abs(p.y - ground(p.x, p.z)), Math.abs(p.y - (heightAt(height, p.x, p.z) - BASE_ELEVATION_M)));
      // A sign or an awning hangs on a facade, and the build stands a building on the lowest ground under its outline.
      const wall = c.inside ?? c.nearest;
      if (FACADE.has(p.type) && wall && wall.tile === input.id && c.wallM <= FACADE_REACH_M) {
        off = Math.min(off, Math.abs(p.y - Math.min(...wall.polygon[0]!.map(([x, z]) => ground(x, z)))));
      }
      if (off > RULES.terrainToleranceM + ROUNDING_M) {
        findings.push({ level: 'error', rule: 'props.terrain', message: `${name} has y ${p.y}, ${fmt(off)} m off the terrain (y ${ground(p.x, p.z).toFixed(2)} there; limit ${RULES.terrainToleranceM} m)` });
      }
    }
    if (c.inside) {
      const where = c.inside.tile === input.id ? '' : ` of tile ${c.inside.tile}`;
      findings.push({ level: 'error', rule: 'props.footprint', message: `${name} is inside footprint ${c.inside.id}${where}, ${fmt(c.wallM)} m from its wall` });
    } else if (p.type === 'taxi_spawn' || p.type === 'ped_spawn' || p.type === 'shrine') {
      const need = p.type === 'shrine' ? RULES.shrineWallM : RULES.spawnWallM;
      if (c.wallM < need - ROUNDING_M) findings.push({ level: 'error', rule: 'props.wall', message: `${name} is ${fmt(c.wallM)} m from the wall of ${c.nearest!.id}; keep ${need} m` });
    } else if (p.type === 'sign' || p.type === 'awning') {
      const [near, far] = RULES.signBandM;
      if (c.wallM < near - ROUNDING_M || c.wallM > far + ROUNDING_M) offBand.push(`prop ${k} ${p.type} ${Number.isFinite(c.wallM) ? `${fmt(c.wallM)} m` : 'no wall near'}`);
    }
    if (p.type === 'shrine' || p.type === 'prayer_flags') {
      // The road that the prop is most short of: a wide road asks a shrine for more room than the fixed distance.
      let worst: { road: RoadLine; distanceM: number; needM: number } | undefined;
      for (const r of vehicleRoads) {
        const needM = p.type === 'shrine' ? Math.max(RULES.shrineRoadM, r.widthM / 2 + RULES.shrineKerbM) : RULES.flagsRoadM;
        const distanceM = lineDistance(xz, r.line);
        if (distanceM < needM - ROUNDING_M && (!worst || needM - distanceM > worst.needM - worst.distanceM)) worst = { road: r, distanceM, needM };
      }
      if (worst) findings.push({ level: 'error', rule: 'props.road', message: `${name} is ${fmt(worst.distanceM)} m from the centreline of ${worst.road.cls} ${worst.road.id}; keep ${worst.needM} m` });
    }
  });
  if (offBand.length) {
    const [near, far] = RULES.signBandM;
    findings.push({ level: 'warning', rule: 'props.band', message: `${offBand.length} ${offBand.length === 1 ? 'sign or awning' : 'signs or awnings'} outside ${near} to ${far} m in front of a wall: ${listed(offBand)}` });
  }
  const vehicleM = vehicleRoads.reduce((sum, r) => sum + r.lengthM, 0);
  const short = vehicleM < RULES.shortRoadM;
  for (const [type, [min, max]] of [['taxi_spawn', RULES.taxiSpawns], ['ped_spawn', RULES.pedSpawns]] as const) {
    const n = props.filter((p) => p.type === type).length;
    if (n >= min && n <= max) continue;
    const note = short ? `; the tile has ${Math.floor(vehicleM)} m of vehicle road (under ${RULES.shortRoadM} m), so this is a warning` : '';
    findings.push({ level: short ? 'warning' : 'error', rule: 'props.count', message: `${type}: ${n}, want ${min} to ${max}${note}` });
  }
}

/** The zone and the building styles of a tile that holds part of a mapped aerodrome. */
function checkAirport(ctx: Context): void {
  const ground: Polygon[] = aerodromeOf(ctx.features);
  if (!ground.length) return;
  const inside = ctx.own.filter((fp) => ground.some((g) => pointInPolygon(fp.centre, g)));
  if (!inside.length) return;
  const total = ctx.own.length;
  if (ctx.zone === 'airport') {
    if (inside.length * 2 < total) {
      ctx.findings.push({ level: 'error', rule: 'airport.zone', message: `zone airport, but only ${inside.length} of ${total} footprints lie inside the mapped aerodrome; set the zone for the houses and style the airfield buildings (see world/tiles/x21_y16)` });
    }
    return;
  }
  for (const fp of inside) {
    if (ctx.overrides.buildings[fp.id]?.style) continue;
    ctx.findings.push({ level: 'warning', rule: 'airport.style', message: `building ${fp.id} at ${at({ x: Math.round(fp.centre[0]), z: Math.round(fp.centre[1]) })} is inside the aerodrome and has no style in zone ${ctx.zone}; give it institutional` });
  }
}

/** Heading, facts, sections, hook coordinates, ids, counts, sentences and banned words of tile.md. */
function checkNotes(ctx: Context): void {
  const { findings, input } = ctx;
  if (input.overridesText) {
    const banned = bannedWords(input.overridesText);
    if (banned.length) findings.push({ level: 'error', rule: 'notes.banned', message: `overrides.json has banned words: ${banned.join(', ')}` });
  }
  const md = input.notesText;
  if (md === undefined) {
    findings.push({ level: 'error', rule: 'files', message: 'no tile.md' });
    return;
  }
  const notes = parseTileNotes(md, input.id);
  if (!notes.headingOk) findings.push({ level: 'error', rule: 'notes.heading', message: `the first line must be "# ${input.id} - <name>"; it is "${notes.heading.slice(0, 80)}"` });
  const [minFacts, maxFacts] = RULES.factBullets;
  if (notes.facts.length < minFacts || notes.facts.length > maxFacts) {
    findings.push({ level: 'error', rule: 'notes.facts', message: `${plural(notes.facts.length, 'fact bullet')} before the first section, want ${minFacts} to ${maxFacts}` });
  }
  if (!notes.hasPois) findings.push({ level: 'error', rule: 'notes.section', message: 'no "## POIs" section' });
  if (!notes.hasHooks) findings.push({ level: 'error', rule: 'notes.section', message: 'no "## Mission hooks" section' });
  for (const hook of notes.hooks) {
    const pairs = hookCoordinates(hook);
    if (!pairs.length) findings.push({ level: 'warning', rule: 'notes.hook', message: `mission hook without a tile-local coordinate pair: ${hook.slice(0, 80)}` });
    for (const [x, z] of pairs) {
      if (x < 0 || x > TILE_SIZE_M || z < 0 || z > TILE_SIZE_M) findings.push({ level: 'error', rule: 'notes.hook', message: `mission hook coordinate ${at({ x, z })} is outside the tile (0 to 800 m): ${hook.slice(0, 60)}` });
    }
  }
  const neighbourIds = new Set(input.neighbours.flatMap((n) => n.features.map((f) => f.id)));
  const known = (id: string): boolean => ctx.byId.has(id) || neighbourIds.has(id);
  for (const id of citedIds(md)) {
    const n = Number(id.slice(1));
    // An area of the snapshot has the id of its way doubled, or of its relation doubled plus one.
    const asArea = id[0] === 'w' ? `a${2 * n}` : id[0] === 'r' ? `a${2 * n + 1}` : undefined;
    if (known(id) || (asArea && known(asArea))) continue;
    if (id[0] === 'a') findings.push({ level: 'error', rule: 'notes.id', message: `tile.md cites ${id}, which is not in the features of the tile or its neighbours` });
    else findings.push({ level: 'warning', rule: 'notes.id', message: `tile.md cites ${id}, which is not in the snapshot; if it is an id from the live OpenStreetMap, say so in the line` });
  }
  for (const claim of countClaims(md)) {
    const finding = countFinding(ctx, claim);
    if (finding) findings.push(finding);
  }
  for (const s of longSentences(md, RULES.sentenceWords)) {
    findings.push({ level: 'warning', rule: 'notes.sentence', message: `sentence of ${s.words} words (limit ${RULES.sentenceWords}): ${s.text.slice(0, 70)}` });
  }
  const banned = bannedWords(md);
  if (banned.length) findings.push({ level: 'error', rule: 'notes.banned', message: `tile.md has banned words: ${banned.join(', ')}` });
}

/** A warning when a count in tile.md agrees with no way to count that kind in the features. */
function countFinding(ctx: Context, claim: CountClaim): Finding | undefined {
  const match = COUNT_MATCH[claim.kind];
  const hits = ctx.features.filter((f) => match.test(f));
  const footprints = hits.filter((f) => f.kind === 'building');
  const grounds = hits.filter((f) => f.kind !== 'building' && f.kind !== 'poi');
  // A point inside a footprint or a ground of the same kind is the same place, so it is not counted twice.
  const areas = [...footprintsOf(footprints, ctx.input.id).map((fp) => fp.polygon), ...grounds.flatMap((f) => f.geometry.type === 'Polygon' ? [f.geometry.coordinates as Polygon] : f.geometry.type === 'MultiPolygon' ? (f.geometry.coordinates as Polygon[]) : [])];
  const points = hits.filter((f) => f.kind === 'poi').filter((f) => { const p = pointOf(f); return !p || !areas.some((a) => pointInPolygon(p, a)); });
  const counts = [footprints.length, footprints.length + points.length, points.length + grounds.length, footprints.length + points.length + grounds.length];
  const most = Math.max(...counts);
  const slack = claim.bound === 'about' ? Math.max(2, Math.ceil(claim.count * RULES.aboutFraction)) : 0;
  let ok: boolean;
  if (claim.bound === 'max') ok = true;
  // A count with an adjective, a lower bound, or an exact count of buildings can be about a part of the tile: it can only be too large.
  else if (claim.qualified || claim.bound === 'min' || (claim.kind === 'building' && claim.bound === 'exact')) ok = claim.count <= most + slack;
  else ok = counts.some((c) => Math.abs(claim.count - c) <= slack);
  if (ok) return undefined;
  const detail = claim.kind === 'building' ? `${most}` : `${footprints.length} footprints, ${points.length} points outside them, ${grounds.length} grounds`;
  return { level: 'warning', rule: 'notes.count', message: `tile.md says "${claim.phrase}"; the features have ${detail} (${match.label})` };
}

/** The report of one tile as text: one line for each finding, then the verdict. */
export function formatResult(result: CheckResult, opts: { info?: boolean } = {}): string[] {
  const label = { error: 'ERR', warning: 'WARN', info: 'INFO' } as const;
  const lines = result.findings
    .filter((f) => f.level !== 'info' || opts.info !== false)
    .map((f) => `${label[f.level]} ${result.id} ${f.rule}: ${f.message}`);
  lines.push(`${result.errors ? 'FAIL' : 'OK'} ${result.id}: ${plural(result.errors, 'error')}, ${plural(result.warnings, 'warning')}`);
  return lines;
}
