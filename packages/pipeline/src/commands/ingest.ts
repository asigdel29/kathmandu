import { existsSync, mkdirSync } from 'node:fs';
import { BBOX } from '@ktm/geo';
import { RAW_FILES } from '../buildings/fetch.ts';
import { mergeBuildings } from '../buildings/ingest.ts';
import { PATHS } from '../paths.ts';
import { sh, shOut } from '../sh.ts';

const PBF_URL = 'https://download.geofabrik.de/asia/nepal-latest.osm.pbf';

/**
 * `ingest` extracts the valley from the OpenStreetMap download, then merges the Overture and Open Buildings
 * footprint sets into `data/raw/valley.geojsonl`, the input of `partition`.
 *   --osm-only    skip the merge: valley.geojsonl is the plain OpenStreetMap export (no grades)
 *   --merge-only  reuse data/raw/valley.osm.geojsonl from an earlier run and only redo the merge
 */
export async function run(args: string[]): Promise<void> {
  const raw = `${PATHS.data}/raw`;
  mkdirSync(raw, { recursive: true });
  const pbf = `${raw}/nepal-latest.osm.pbf`;
  const valley = `${raw}/valley.osm.pbf`;
  const osmOut = `${raw}/valley.osm.geojsonl`;
  const out = `${raw}/valley.geojsonl`;
  if (!args.includes('--merge-only')) {
    if (!existsSync(pbf)) sh(['curl', '-L', '--fail', '--retry', '3', '-o', pbf, PBF_URL]);
    sh(['osmium', 'extract', '--overwrite', '--strategy', 'complete_ways',
        '--bbox', `${BBOX.west},${BBOX.south},${BBOX.east},${BBOX.north}`, '-o', valley, pbf]);
    sh(['osmium', 'export', '--overwrite', '-f', 'geojsonseq', '-x', 'print_record_separator=false', '--add-unique-id=type_id', '-o', osmOut, valley]);
  } else if (!existsSync(osmOut)) throw new Error(`${osmOut} is missing; run ingest without --merge-only first`);

  if (args.includes('--osm-only')) {
    sh(['cp', osmOut, out]);
  } else {
    const overture = `${raw}/${RAW_FILES.overture}`, openBuildings = `${raw}/${RAW_FILES.openBuildings}`;
    for (const f of [overture, openBuildings]) if (!existsSync(f)) throw new Error(`${f} is missing; run: bun run pipeline fetch-inputs --buildings`);
    await mergeBuildings({ osm: osmOut, overture, openBuildings, out });
  }
  const lines = shOut(['wc', '-l', out]).trim().split(/\s+/)[0];
  console.log(`features: ${lines}`);
  console.log(`output: ${out}`);
}
