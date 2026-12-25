/**
 * The road mask: the points of the 12.5 m height grid under which no contour card is printed, because a road that cars
 * drive on lies there. The pipeline makes it for the whole map from the nav graphs it publishes, one file for each block
 * of tiles; the game reads the blocks about the player. A tile's entry is in its own block and holds its ring of points,
 * made from the roads of all the tiles around it, so two neighbours give their shared points the same answer.
 */
import { HEIGHTMAP_N, TILE_SIZE_M } from './constants.ts';
import { inGrid, parseTileId, tileId, type TileId } from './grid.ts';

/** Edge classes that are pedestrian-only: nav.json carries them with lanes 0, and vehicles never use them. */
export const FOOT_CLASSES: ReadonlySet<string> = new Set(['footway', 'path', 'pedestrian', 'steps']);
/** Whether a vehicle may drive on the edge. Driving, traffic and the road mask share this one rule. */
export const isDrivable = (e: { cls: string; lanes: number }): boolean => e.lanes > 0 && !FOOT_CLASSES.has(e.cls);

/** The parts of a tile's nav graph that the mask reads. */
export interface RoadNav { nodes: readonly { id: string; x: number; z: number }[]; edges: readonly { from: string; to: string; lanes: number; cls: string; width: number }[] }

/** The height grid's spacing, m (12.5). */
const CELL = TILE_SIZE_M / (HEIGHTMAP_N - 1);
/** Grid points along one side of a tile's entry: the tile's own and one ring around it, as the relief asks for them. */
const F = HEIGHTMAP_N + 2;
/** Added to half a road's width, m. */
const MARGIN_M = 0.5;
/** Spacing of the points a road strip is tried at, m: small beside a grid cell. */
const STEP_M = 1.5;
/** The first bytes of a mask file, and the form that the reader knows. */
const MAGIC = [75, 82, 70, 49]; // "KRF1"
/** The bytes before the entries: the magic and the number of entries (two bytes, low first), so a cut file is known. */
const HEAD = MAGIC.length + 2;
/** Bytes of one row of grid points (one bit each), of a tile's rows, and of its entry: its column, its row, its rows. */
const ROW = Math.ceil(F / 8), BYTES = F * ROW, ENTRY = 2 + BYTES;

/** Tiles along one side of a block: the mask is one file for each block, so a start needs only the few kB about it. */
const BLOCK = 8;
/** The block that a tile's entry is in: the name of its file. */
export function roadBlock(id: TileId): string {
  const { i, j } = parseTileId(id);
  return `${Math.floor(i / BLOCK)}_${Math.floor(j / BLOCK)}`;
}

/** A tile's car roads as five numbers each (ax, az, bx, bz, width), tile-local metres. */
export function roadSegments(nav: RoadNav): Float32Array {
  const nodes = new Map(nav.nodes.map((n) => [n.id, n]));
  const out: number[] = [];
  for (const e of nav.edges) { const a = nodes.get(e.from), b = nodes.get(e.to); if (a && b && isDrivable(e)) out.push(a.x, a.z, b.x, b.z, e.width); }
  return Float32Array.from(out);
}

/**
 * The rows of one tile, one bit for each grid point, from the north: set where the point is a corner of a ground triangle that a road
 * lies on. A card can stand only in a triangle with a corner on a hill, so with all three corners flat none reaches the
 * road. `roads` gives the segments of the tile and of the eight around it.
 */
function entry(at: TileId, roads: (id: TileId) => Float32Array | undefined): Uint8Array {
  const bits = new Uint8Array(BYTES);
  const set = (c: number, r: number) => { if (c >= -1 && r >= -1 && c < F - 1 && r < F - 1) bits[(r + 1) * ROW + ((c + 1) >> 3)]! |= 1 << ((c + 1) & 7); };
  const { i, j } = parseTileId(at);
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if (!inGrid(i + di, j + dj)) continue; // a tile at the edge of the grid has no neighbour there
    const s = roads(tileId(i + di, j + dj));
    if (!s) continue;
    const ox = di * TILE_SIZE_M, oz = -dj * TILE_SIZE_M; // j runs north, z south
    for (let k = 0; k < s.length; k += 5) {
      const ax = s[k]! + ox, az = s[k + 1]! + oz, bx = s[k + 2]! + ox, bz = s[k + 3]! + oz;
      const half = s[k + 4]! / 2 + MARGIN_M, reach = half + 2 * CELL;
      // most roads of the tiles around are nowhere near this one
      if (Math.max(ax, bx) < -reach || Math.min(ax, bx) > TILE_SIZE_M + reach || Math.max(az, bz) < -reach || Math.min(az, bz) > TILE_SIZE_M + reach) continue;
      const len = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / len, uz = (bz - az) / len;
      const along = Math.ceil(len / STEP_M), across = Math.ceil((2 * half) / STEP_M);
      for (let a = 0; a <= along; a++) for (let t = 0; t <= across; t++) {
        const d = (len * a) / along, o = half * ((2 * t) / across - 1);
        const fx = (ax + ux * d - uz * o) / CELL, fz = (az + uz * d + ux * o) / CELL, c = Math.floor(fx), r = Math.floor(fz);
        // the pipeline's two triangles of a cell, split on its (c + 1, r) to (c, r + 1) diagonal
        set(c + 1, r); set(c, r + 1);
        if (fx - c + (fz - r) <= 1) set(c, r); else set(c + 1, r + 1);
      }
    }
  }
  return bits;
}

/**
 * The mask file for `tiles`, in the order of their ids; a tile with no road near it has no entry. Each row is stored as
 * its difference (XOR) from the row above, which the transport's gzip packs better: a road goes on from row to row.
 */
export function packRoadFlat(tiles: readonly TileId[], roads: (id: TileId) => Float32Array | undefined): Uint8Array {
  const parts: number[][] = [];
  for (const id of [...tiles].sort()) {
    const bits = entry(id, roads);
    if (bits.some((b) => b !== 0)) { const { i, j } = parseTileId(id); parts.push([i, j, ...bits.map((b, k) => b ^ (bits[k - ROW] ?? 0))]); }
  }
  const out = new Uint8Array(HEAD + parts.length * ENTRY);
  out.set([...MAGIC, parts.length & 255, parts.length >> 8]);
  parts.forEach((p, k) => out.set(p, HEAD + k * ENTRY));
  return out;
}

/** The mask's files by block name: each a `packRoadFlat` of the block's tiles. A block with no road has no file. */
export function packRoadBlocks(tiles: readonly TileId[], roads: (id: TileId) => Float32Array | undefined): Map<string, Uint8Array> {
  const blocks = new Map<string, TileId[]>();
  for (const id of [...tiles].sort()) { const name = roadBlock(id); blocks.set(name, [...(blocks.get(name) ?? []), id]); }
  const out = new Map<string, Uint8Array>();
  for (const name of [...blocks.keys()].sort()) { const bytes = packRoadFlat(blocks.get(name)!, roads); if (bytes.length > HEAD) out.set(name, bytes); }
  return out;
}

/** Whether the grid point nearest to a tile-local position is under a road. */
export type UnderRoad = (x: number, z: number) => boolean;

/** Read a mask file: the answer for each tile (false everywhere for a tile with no entry). Throws on a file that is not a mask. */
export function readRoadFlat(bytes: Uint8Array): (id: TileId) => UnderRoad {
  if (MAGIC.some((b, k) => bytes[k] !== b) || bytes.length !== HEAD + (bytes[4]! | (bytes[5]! << 8)) * ENTRY) throw new Error('not a road mask');
  const tiles = new Map<TileId, Uint8Array>();
  for (let at = HEAD; at < bytes.length; at += ENTRY) tiles.set(tileId(bytes[at]!, bytes[at + 1]!), bytes.subarray(at + 2, at + ENTRY));
  return (id) => {
    // a copy, as each row is made whole from the one above (`slice` of a Node Buffer is no copy)
    const stored = tiles.get(id), bits = stored && new Uint8Array(stored);
    if (bits) for (let k = ROW; k < BYTES; k++) bits[k]! ^= bits[k - ROW]!;
    return (x, z) => {
      const c = Math.round(x / CELL) + 1, r = Math.round(z / CELL) + 1;
      return ((bits?.[r * ROW + (c >> 3)] ?? 0) & (1 << (c & 7))) !== 0;
    };
  };
}
