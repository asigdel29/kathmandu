import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PATHS } from '../paths.ts';
import { sh } from '../sh.ts';
import { readFeatures } from '../osm/read.ts';
import { cutSignage } from '../signage/cut.ts';
import { makeRefsAt, parseStopsOpl } from '../signage/opl.ts';


/**
 * `signage` cuts the printed words of the valley out of the OpenStreetMap extract and writes one input per tile,
 * `data/signage/<tile>.json` (docs/contracts.md section 5, `shops.json`, `stops.json`, `labels.json`):
 *   - named shops: `shop=*`, `craft=*` and `amenity=cafe|restaurant|pharmacy|bank` with `name` and `name:ne`
 *   - bus stops, with the numbers of the bus routes (relations) that call at each
 *   - named places (tole, suburb, village, town, city)
 * Needs `bun run pipeline ingest` first (data/raw/valley.geojsonl and valley.osm.pbf) and `osmium`.
 */
export async function run(_args: string[]): Promise<void> {
  const raw = `${PATHS.data}/raw`;
  const geojsonl = `${raw}/valley.geojsonl`, pbf = `${raw}/valley.osm.pbf`;
  for (const f of [geojsonl, pbf]) if (!existsSync(f)) throw new Error(`${f} is missing; run: bun run pipeline ingest`);
  const stopsPbf = `${raw}/bus-stops.osm.pbf`, stopsOpl = `${raw}/bus-stops.opl`;
  sh(['osmium', 'tags-filter', '--overwrite', pbf, 'r/route=bus,trolleybus', 'n/highway=bus_stop', 'n/public_transport=platform', '-o', stopsPbf]);
  sh(['osmium', 'cat', '--overwrite', '-f', 'opl', stopsPbf, '-o', stopsOpl]);
  const { nodes, routes } = parseStopsOpl(readFileSync(stopsOpl, 'utf8'));
  const refsAt = makeRefsAt(routes, nodes);

  const { tiles, stats } = await cutSignage(readFeatures(geojsonl), refsAt);
  rmSync(PATHS.signage, { recursive: true, force: true });
  mkdirSync(PATHS.signage, { recursive: true });
  let bytes = 0;
  for (const [id, t] of [...tiles].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const text = JSON.stringify(t); bytes += text.length;
    writeFileSync(`${PATHS.signage}/${id}.json`, text);
  }
  const withRefs = [...tiles.values()].reduce((n, t) => n + t.stops.filter((s) => s.refs.length).length, 0);
  console.log(`shops: ${stats.shops} named (${stats.shopsUnnamed} unnamed, left to the blank boards)`);
  console.log(`stops: ${stats.stops} (${withRefs} with a route number), from ${routes.length} bus routes`);
  console.log(`places: ${stats.places}`);
  console.log(`tiles: ${tiles.size}; ${bytes.toLocaleString('en-US')} bytes; output: ${PATHS.signage}`);
}
