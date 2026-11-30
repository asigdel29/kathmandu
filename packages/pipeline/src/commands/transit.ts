import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PATHS } from '../paths.ts';
import { sh } from '../sh.ts';
import { parseOpl } from '../transit/opl.ts';
import { buildPlaces } from '../transit/places.ts';
import { buildRoutes } from '../transit/routes.ts';
import { splitByTile } from '../transit/split.ts';

/** What the OpenStreetMap extract is filtered to: bus routes (with their members) and the named places the activities use. */
export const FILTERS = [
  'r/route=bus,trolleybus',
  'nwr/amenity=restaurant,fast_food,cafe',
  'nw/place=city,town,suburb,neighbourhood,quarter,village,hamlet',
  'nw/tourism=attraction,museum,hotel,viewpoint',
  'nwr/historic',
  'nw/amenity=place_of_worship,hospital,school,college,university,bank,marketplace,bus_station,cinema,theatre',
  'n/highway=bus_stop',
  'n/public_transport=platform,stop_position',
];

/**
 * `transit` filters data/raw/valley.osm.pbf to bus routes and named places and writes the per-tile inputs that
 * `build` turns into `transit.json` and `places.json` (docs/contracts.md section 14):
 *   data/transit/<tile>.json   data/places/<tile>.json
 */
export async function run(_args: string[]): Promise<void> {
  const raw = `${PATHS.data}/raw`;
  const valley = `${raw}/valley.osm.pbf`;
  if (!existsSync(valley)) throw new Error(`${valley} is missing; run: bun run pipeline ingest`);
  const filtered = `${raw}/activities.osm.pbf`, opl = `${raw}/activities.opl`;
  sh(['osmium', 'tags-filter', '--overwrite', valley, ...FILTERS, '-o', filtered]);
  sh(['osmium', 'cat', '--overwrite', '-f', 'opl', filtered, '-o', opl]);
  const data = parseOpl(readFileSync(opl, 'utf8'));
  const { kept, dropped } = buildRoutes(data);
  const places = buildPlaces(data);
  const files = splitByTile(kept, places);

  const tDir = PATHS.transit, pDir = PATHS.places;
  for (const d of [tDir, pDir]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); }
  let bytes = 0;
  for (const [id, t] of files.transit) { const s = JSON.stringify(t); bytes += s.length; writeFileSync(`${tDir}/${id}.json`, s); }
  for (const [id, p] of files.places) { const s = JSON.stringify(p); bytes += s.length; writeFileSync(`${pDir}/${id}.json`, s); }

  const kinds: Record<string, number> = {};
  for (const p of places) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
  const stops = kept.reduce((n, r) => n + r.stops.length, 0);
  console.log(`routes: ${kept.length} kept of ${kept.length + dropped.length} (${kept.filter((r) => r.kind === 'sajha').length} sajha), ${stops} stops`);
  for (const d of dropped) console.log(`  dropped ${d.id} "${d.name}": ${d.why}`);
  console.log(`places: ${places.length} (${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  console.log(`tiles: ${files.transit.size} with routes, ${files.places.size} with places; ${bytes.toLocaleString('en-US')} bytes`);
  console.log(`output: ${tDir}, ${pDir}`);
}
