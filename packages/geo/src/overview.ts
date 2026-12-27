/**
 * The valley overview: one picture of the whole grid over a coarse terrain, which the game draws wherever a tile is not in,
 * so that the free camera never looks at an empty page. Layout shared by the pipeline (which paints it) and the game.
 */
import { GRID } from './grid.ts';
import { HEIGHTMAP_N, TILE_SIZE_M } from './constants.ts';

export const OVERVIEW = {
  /** The published picture the game reads, `overview/<hash>/` in the world bucket. Changes with every new painting. */
  hash: 'b20948f3bd5303ac',
  /** Tiles along each side of a block. */
  blockTiles: 5,
  /** Keep one height of this many of the tiles' own samples: 100 m apart. */
  heightStep: 8,
  blockMetresPerPx: 4,
  baseMetresPerPx: 16,
} as const;

/** Samples of the height grid: east-west, and north-south. */
export const OVERVIEW_COLS = GRID.cols * ((HEIGHTMAP_N - 1) / OVERVIEW.heightStep) + 1;
export const OVERVIEW_ROWS = GRID.rows * ((HEIGHTMAP_N - 1) / OVERVIEW.heightStep) + 1;
export const OVERVIEW_SAMPLE_M = TILE_SIZE_M / ((HEIGHTMAP_N - 1) / OVERVIEW.heightStep);

/** A block of the picture. `row` counts tile rows from the north edge (the tiles' own index `j` counts from the south). */
export interface OverviewBlock { key: string; i: number; row: number; cols: number; rows: number }

export function overviewBlocks(): OverviewBlock[] {
  const n = OVERVIEW.blockTiles, out: OverviewBlock[] = [];
  for (let row = 0, r = 0; row < GRID.rows; row += n, r++) for (let i = 0, c = 0; i < GRID.cols; i += n, c++) {
    out.push({ key: `${c}_${r}`, i, row, cols: Math.min(n, GRID.cols - i), rows: Math.min(n, GRID.rows - row) });
  }
  return out;
}

/** Heights (m) as 16-bit steps of 0.1 m, each the difference to the one before it in its row (the first of a row to the one above): small numbers, which gzip packs well. */
export function encodeOverviewHeights(h: Float32Array): Uint8Array {
  if (h.length !== OVERVIEW_COLS * OVERVIEW_ROWS) throw new Error(`overview heights: ${h.length} samples`);
  const q = Int32Array.from(h, (v) => Math.round((v - 1000) * 10)), out = new Int16Array(h.length);
  for (let n = 0; n < q.length; n++) out[n] = q[n]! - (n % OVERVIEW_COLS ? q[n - 1]! : n ? q[n - OVERVIEW_COLS]! : 0);
  return new Uint8Array(out.buffer);
}

export function decodeOverviewHeights(bytes: ArrayBuffer): Float32Array {
  const d = new Int16Array(bytes);
  if (d.length !== OVERVIEW_COLS * OVERVIEW_ROWS) throw new Error(`overview heights: ${d.length} samples`);
  const q = new Int32Array(d.length), out = new Float32Array(d.length);
  for (let n = 0; n < d.length; n++) { q[n] = d[n]! + (n % OVERVIEW_COLS ? q[n - 1]! : n ? q[n - OVERVIEW_COLS]! : 0); out[n] = q[n]! / 10 + 1000; }
  return out;
}
