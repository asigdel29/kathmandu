import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { encodeRange, localToLonLat, RANGE_KEYS, RANGE_RINGS, sampleRing, type RangeRing } from '@ktm/geo';
import { PATHS } from '../paths.ts';
import { buildPeaks, peaksJson } from '../range/peaks.ts';
import { ringBounds, SyncTerrain } from '../range/sampler.ts';
import { TerrariumSource } from '../terrain/terrarium.ts';
import { sh } from '../sh.ts';

/** Terrarium zoom per ring (RANGE_RINGS order): the 500 m ring samples zoom 9 tiles, the 1.5 km ring zoom 8. */
const RING_ZOOMS = [9, 8] as const;
const PBF_FIX = 'run: bun run pipeline ingest (it downloads the Nepal extract)';

/**
 * `range` writes the far range, the coarse terrain around the valley, and the named peaks:
 *   dist/range/range.bin.gz  gzip of the KRNG file (packages/geo/src/range.ts), two rings of Int16 heights
 *   dist/range/peaks.json    the curated natural=peak nodes with their elevation and position
 * Terrain is read from the AWS Terrain Tiles (terrarium) through data/raw/terrarium; the peaks from the Nepal extract
 * with osmium. Skips when both outputs exist unless `--force`. Publish with `bun run pipeline upload --range`.
 */
export async function run(args: string[]): Promise<void> {
  const out = `${PATHS.dist}/range`;
  const bin = `${out}/range.bin.gz`, peaksFile = `${out}/peaks.json`;
  if (!args.includes('--force') && existsSync(bin) && existsSync(peaksFile)) {
    console.log(`range: already built in ${out} (use --force to rebuild)`);
    return;
  }
  if (RING_ZOOMS.length !== RANGE_RINGS.length) throw new Error('RING_ZOOMS must have one zoom per range ring');

  const pbf = `${PATHS.data}/raw/nepal-latest.osm.pbf`;
  if (!existsSync(pbf)) throw new Error(`${pbf} is missing; ${PBF_FIX}`);
  const opl = `${PATHS.data}/raw/peaks.opl`;
  sh(['osmium', 'tags-filter', '--overwrite', pbf, 'n/natural=peak', '-f', 'opl', '-o', opl]);
  const peaks = buildPeaks(readFileSync(opl, 'utf8'));

  const rings: RangeRing[] = [];
  for (const [k, spec] of RANGE_RINGS.entries()) {
    const z = RING_ZOOMS[k]!;
    const terrain = new SyncTerrain(z, new TerrariumSource(`${PATHS.data}/raw/terrarium`, z));
    const tiles = await terrain.prefetch(ringBounds(spec));
    rings.push(sampleRing(spec, (x, zz) => {
      const p = localToLonLat(x, zz);
      return terrain.elevationAt(p.lon, p.lat);
    }));
    console.log(`ring ${k}: ${spec.cols} x ${spec.rows} samples at ${spec.spacing} m, from ${tiles} zoom ${z} tiles`);
  }

  const raw = encodeRange(rings);
  const gz = gzipSync(raw, { level: 9 });
  const peakText = peaksJson(peaks);
  mkdirSync(out, { recursive: true });
  writeFileSync(bin, gz);
  writeFileSync(peaksFile, peakText);
  console.log(`${RANGE_KEYS.heights}: ${gz.byteLength} bytes gzipped (${raw.byteLength} raw)`);
  console.log(`${RANGE_KEYS.peaks}: ${Buffer.byteLength(peakText)} bytes, ${peaks.length} peaks`);
  for (const p of peaks) console.log(`  ${p.en} / ${p.ne} ${p.kind} ele ${p.ele} x ${p.x} z ${p.z}`);
  console.log(`output: ${out}`);
}
