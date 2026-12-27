import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { allTileIds, BASE_ELEVATION_M, encodeOverviewHeights, GRID, hash01, HEIGHTMAP_N, inGrid, localToLonLat, OVERVIEW, overviewBlocks, parseTileId, tileId, tileOrigin, TILE_SIZE_M } from '@ktm/geo';
import { Overrides } from '@ktm/schema';
import { roofKind, type XZ } from '../build/buildings.ts';
import { roadSpec } from '../build/roads.ts';
import { greenColor } from '../build/tile.ts';
import { PATHS } from '../paths.ts';
import { pickStyle, zoneAt } from '../style/style.ts';
import { paintOverviewBlock, type BlockShapes } from '../overview/paint.ts';

/** Drawn this many times larger than it is stored, then made smaller: thin roads and small roofs keep an even edge. */
const SUPERSAMPLE = 2;
const QUALITY = 0.82, BASE_QUALITY = 0.8;

interface Feature { id: string; kind: string; geometry: { type: string; coordinates: unknown }; properties: Record<string, string | boolean> }
const polys = (g: Feature['geometry']): XZ[][][] => (g.type === 'Polygon' ? [g.coordinates as XZ[][]] : g.type === 'MultiPolygon' ? (g.coordinates as XZ[][][]) : []);
const rounded = (ring: XZ[], ox: number, oz: number): number[] => ring.flatMap(([x, z]) => [Math.round((x + ox) * 10) / 10, Math.round((z + oz) * 10) / 10]);

/** What one tile adds to the picture, in metres from the block's north-west corner. */
function tileShapes(id: string, ox: number, oz: number, out: BlockShapes): void {
  const file = `${PATHS.features}/${id}.geojsonl`;
  if (!existsSync(file)) return;
  const ovFile = `${PATHS.world}/tiles/${id}/overrides.json`;
  const ov = Overrides.parse(existsSync(ovFile) ? JSON.parse(readFileSync(ovFile, 'utf8')) : {});
  const hm = readHeights(id), o = tileOrigin(id);
  const mean = hm ? hm.reduce((a, b) => a + b, 0) / hm.length : 0;
  const mid = localToLonLat(o.x + TILE_SIZE_M / 2, o.z + TILE_SIZE_M / 2);
  const zone = ov.zone ?? zoneAt(mid.lon, mid.lat, mean);
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const f = JSON.parse(line) as Feature;
    if (f.kind === 'building') {
      const b = ov.buildings[f.id];
      if (b?.remove) continue;
      const rings = polys(f.geometry)[0];
      if (!rings?.[0] || rings[0].length < 3) continue;
      const style = b?.style ?? pickStyle(f.properties, zone, false, hash01(f.id));
      const roof = roofKind(zone, rings[0], b?.roof) === 'pitched' ? 0 : style === 'tin_shed' ? 2 : 1;
      out.buildings.push([roof, Math.round(hash01(`${f.id}t`) * 100) / 100, ...rounded(rings[0], ox, oz)]);
    } else if (f.kind === 'road' && f.geometry.type === 'LineString') {
      const r = ov.roads[f.id];
      if (r?.remove) continue;
      const spec = roadSpec(String(f.properties.highway), r?.surface ?? (typeof f.properties.surface === 'string' ? f.properties.surface : undefined));
      out.roads.push([spec.material === 'asphalt' ? 0 : spec.material === 'unpaved' ? 1 : 2, r?.width ?? spec.width, ...rounded(f.geometry.coordinates as XZ[], ox, oz)]);
    } else if (f.kind === 'water') {
      for (const rings of polys(f.geometry)) if (rings[0]) out.water.push(rings.map((q) => rounded(q, ox, oz)));
    } else if (f.kind === 'green') {
      const g = greenColor(f.properties);
      if (g) for (const rings of polys(f.geometry)) if (rings[0]) out.greens.push([g.key, ...rounded(rings[0], ox, oz)]);
    }
  }
}

function readHeights(id: string): Float32Array | undefined {
  const file = `${PATHS.terrain}/${id}.f32`;
  if (!existsSync(file)) return undefined;
  const b = readFileSync(file);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

/** The valley's heights (m above sea level) on one grid with a sample every `step` samples of the tiles' own; a gap no tile holds is a straight line between its ends in the row. */
export function gridHeights(read: (id: string) => Float32Array | undefined, step: number): { cols: number; rows: number; h: Float32Array } {
  const per = (HEIGHTMAP_N - 1) / step, cols = GRID.cols * per + 1, rows = GRID.rows * per + 1;
  const h = new Float32Array(cols * rows).fill(NaN);
  for (const id of allTileIds()) {
    const t = read(id);
    if (!t) continue;
    const { i, j } = parseTileId(id), c0 = i * per, r0 = (GRID.rows - 1 - j) * per;
    for (let r = 0; r <= per; r++) for (let c = 0; c <= per; c++) h[(r0 + r) * cols + c0 + c] = t[r * step * HEIGHTMAP_N + c * step]!;
  }
  for (let r = 0; r < rows; r++) {
    const row = h.subarray(r * cols, (r + 1) * cols);
    for (let c = 0; c < cols; c++) {
      if (!Number.isNaN(row[c]!)) continue;
      let e = c;
      while (e < cols && Number.isNaN(row[e]!)) e++;
      const a = c ? row[c - 1]! : row[e] ?? BASE_ELEVATION_M, b = e < cols ? row[e]! : a;
      for (let k = c; k < e; k++) row[k] = a + ((b - a) * (k - c + 1)) / (e - c + 1);
    }
  }
  return { cols, rows, h };
}

/**
 * `overview` paints the picture of the whole valley that the game lays over a coarse terrain wherever a tile is not in
 * (docs/contracts.md section 11): roofs, roads, water, green land and the relief, from the same features as the tiles.
 *   dist/overview/<hash>/heights.bin   the terrain, a sample every 100 m
 *   dist/overview/<hash>/base.webp     the whole valley in one picture
 *   dist/overview/<hash>/<c>_<r>.webp  one block of 5 x 5 tiles, sharper
 * Publish with `bun run pipeline upload --overview`; the game names the hash in packages/geo/src/overview.ts.
 */
export async function run(): Promise<void> {
  const tmp = `${PATHS.dist}/overview/next`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const files = new Map<string, Buffer>();
  const coarse = gridHeights(readHeights, OVERVIEW.heightStep);
  files.set('heights.bin', gzipSync(encodeOverviewHeights(coarse.h), { level: 9 }));
  const fine = gridHeights(readHeights, 1), per = HEIGHTMAP_N - 1;

  const browser = await chromium.launch();
  const page = await browser.newPage();
  const blocks = overviewBlocks();
  await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.id = 'base'; c.width = w!; c.height = h!; document.body.append(c); },
    [Math.round(GRID.cols * TILE_SIZE_M / OVERVIEW.baseMetresPerPx), Math.round(GRID.rows * TILE_SIZE_M / OVERVIEW.baseMetresPerPx)]);
  for (const b of blocks) {
    const shapes: BlockShapes = { widthM: b.cols * TILE_SIZE_M, heightM: b.rows * TILE_SIZE_M, buildings: [], roads: [], water: [], greens: [], h: [], hCols: b.cols * per + 1, hRows: b.rows * per + 1 };
    // the tiles around the block too: what crosses its edge is whole in both blocks
    for (let di = -1; di <= b.cols; di++) for (let dr = -1; dr <= b.rows; dr++) {
      const i = b.i + di, j = GRID.rows - 1 - (b.row + dr);
      if (inGrid(i, j)) tileShapes(tileId(i, j), di * TILE_SIZE_M, dr * TILE_SIZE_M, shapes);
    }
    for (let r = 0; r < shapes.hRows; r++) for (let c = 0; c < shapes.hCols; c++) shapes.h.push(Math.round(fine.h[(b.row * per + r) * fine.cols + b.i * per + c]! * 10) / 10);
    const px = { w: Math.round(shapes.widthM / OVERVIEW.blockMetresPerPx), h: Math.round(shapes.heightM / OVERVIEW.blockMetresPerPx) };
    const url = await page.evaluate(paintOverviewBlock, { shapes, px, scale: SUPERSAMPLE, quality: QUALITY,
      base: { x: b.i * TILE_SIZE_M / OVERVIEW.baseMetresPerPx, y: b.row * TILE_SIZE_M / OVERVIEW.baseMetresPerPx, w: shapes.widthM / OVERVIEW.baseMetresPerPx, h: shapes.heightM / OVERVIEW.baseMetresPerPx } });
    files.set(`${b.key}.webp`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    console.log(`${b.key}: ${shapes.buildings.length} roofs, ${(files.get(`${b.key}.webp`)!.length / 1024).toFixed(0)} KB`);
  }
  const base = await page.evaluate((q) => (document.getElementById('base') as HTMLCanvasElement).toDataURL('image/webp', q), BASE_QUALITY);
  files.set('base.webp', Buffer.from(base.slice(base.indexOf(',') + 1), 'base64'));
  await browser.close();

  const hasher = createHash('sha256');
  for (const [name, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) hasher.update(name).update(bytes);
  const hash = hasher.digest('hex').slice(0, 16), out = `${PATHS.dist}/overview/${hash}`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const [name, bytes] of files) writeFileSync(`${out}/${name}`, bytes);
  const total = [...files.values()].reduce((a, f) => a + f.length, 0);
  console.log(`${out}: ${files.size} files, ${(total / 1e6).toFixed(1)} MB; base ${(files.get('base.webp')!.length / 1024).toFixed(0)} KB, heights ${(files.get('heights.bin')!.length / 1024).toFixed(0)} KB`);
  if (hash !== OVERVIEW.hash) console.log(`the game reads ${OVERVIEW.hash}: set OVERVIEW.hash in packages/geo/src/overview.ts to ${hash}`);
}
