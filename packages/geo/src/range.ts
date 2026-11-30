/**
 * The far range: a coarse height field around the valley, seen at low tilt as stepped paper contour (the sky card and
 * the Himalaya, docs/paper-spec.md section SKY and RANGE). Pure maths and a compact binary, shared by the pipeline that
 * writes it and the game that reads it.
 *
 * Two LOD rings of Int16 heights (metres above sea level, rows north to south, columns west to east):
 *   ring 0  500 m spacing, 39 km each way from the projection origin (157 x 157 samples)
 *   ring 1  1.5 km spacing, 90 km west, 105 km east, 60 km south, 120 km north (131 x 121 samples; the east and west reach the
 *          far peaks the tags name: Manaslu 80 km west, Gauri Shankar 95 km east)
 * Ring 1 overlaps ring 0; the game leaves out the cells of ring 1 that ring 0 covers. The ring 0 edge falls on a ring 1
 * grid line, so the two meet without gaps.
 *
 * Binary layout (little endian):
 *   u32 magic 'KRNG' (0x474e524b), u16 version, u16 ring count
 *   per ring: f32 spacing m, f32 x0 m, f32 z0 m, u16 cols, u16 rows        (16 bytes; x0, z0 = world position of sample 0,0)
 *   per ring: cols x rows Int16, each stored as the difference from its left neighbour (the first of a row from the
 *             first of the row above, the very first as it is); smooth terrain then compresses well under gzip
 * World axes as everywhere: X east, Z = -north. World Y of a sample is `height - BASE_ELEVATION_M`.
 */

export const RANGE_VERSION = 1;
export const RANGE_MAGIC = 0x474e524b;
/** Object keys of the published range, under the world base URL. */
export const RANGE_KEYS = { heights: 'data/v1/range/range.bin.gz', peaks: 'data/v1/range/peaks.json' } as const;

export interface RangeRingSpec { spacing: number; x0: number; z0: number; cols: number; rows: number }
export interface RangeRing extends RangeRingSpec { heights: Int16Array }

const ring = (spacing: number, west: number, east: number, north: number, south: number): RangeRingSpec => ({
  spacing, x0: -west, z0: -north, cols: Math.round((west + east) / spacing) + 1, rows: Math.round((north + south) / spacing) + 1,
});

/** The rings the pipeline samples and the game expects: the inner one fine, the outer one coarse, north-heavy for the Himalaya. */
export const RANGE_RINGS: readonly RangeRingSpec[] = [
  ring(500, 39_000, 39_000, 39_000, 39_000),
  ring(1_500, 90_000, 105_000, 120_000, 60_000),
];

const HEADER_BYTES = 8;
const RING_HEADER_BYTES = 16;

/** The uncompressed file for a set of rings. */
export function encodeRange(rings: readonly RangeRing[]): Uint8Array {
  let size = HEADER_BYTES + rings.length * RING_HEADER_BYTES;
  for (const r of rings) {
    if (r.heights.length !== r.cols * r.rows) throw new Error(`range ring: ${r.heights.length} heights for ${r.cols} x ${r.rows}`);
    size += r.heights.length * 2;
  }
  const out = new Uint8Array(size), dv = new DataView(out.buffer);
  dv.setUint32(0, RANGE_MAGIC, true); dv.setUint16(4, RANGE_VERSION, true); dv.setUint16(6, rings.length, true);
  let head = HEADER_BYTES, at = HEADER_BYTES + rings.length * RING_HEADER_BYTES;
  for (const r of rings) {
    dv.setFloat32(head, r.spacing, true); dv.setFloat32(head + 4, r.x0, true); dv.setFloat32(head + 8, r.z0, true);
    dv.setUint16(head + 12, r.cols, true); dv.setUint16(head + 14, r.rows, true);
    head += RING_HEADER_BYTES;
    for (let j = 0; j < r.rows; j++) {
      for (let i = 0; i < r.cols; i++) {
        const k = j * r.cols + i, prev = i > 0 ? r.heights[k - 1]! : j > 0 ? r.heights[k - r.cols]! : 0;
        dv.setInt16(at, (r.heights[k]! - prev) << 16 >> 16, true); at += 2;
      }
    }
  }
  return out;
}

/** The rings of an uncompressed file; throws on a wrong magic, version or length. */
export function decodeRange(bytes: Uint8Array): RangeRing[] {
  if (bytes.byteLength < HEADER_BYTES) throw new Error('range: file too short');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== RANGE_MAGIC) throw new Error('range: bad magic');
  if (dv.getUint16(4, true) !== RANGE_VERSION) throw new Error(`range: unsupported version ${dv.getUint16(4, true)}`);
  const n = dv.getUint16(6, true), specs: RangeRingSpec[] = [];
  let at = HEADER_BYTES + n * RING_HEADER_BYTES, need = at;
  for (let r = 0; r < n; r++) {
    const o = HEADER_BYTES + r * RING_HEADER_BYTES;
    const s = { spacing: dv.getFloat32(o, true), x0: dv.getFloat32(o + 4, true), z0: dv.getFloat32(o + 8, true), cols: dv.getUint16(o + 12, true), rows: dv.getUint16(o + 14, true) };
    specs.push(s); need += s.cols * s.rows * 2;
  }
  if (bytes.byteLength !== need) throw new Error(`range: expected ${need} bytes, got ${bytes.byteLength}`);
  return specs.map((s) => {
    const heights = new Int16Array(s.cols * s.rows);
    for (let j = 0; j < s.rows; j++) {
      for (let i = 0; i < s.cols; i++) {
        const k = j * s.cols + i, prev = i > 0 ? heights[k - 1]! : j > 0 ? heights[k - s.cols]! : 0;
        heights[k] = (prev + dv.getInt16(at, true)) << 16 >> 16; at += 2;
      }
    }
    return { ...s, heights };
  });
}

/** Bilinear height (m above sea level) of a ring at world (x, z); undefined outside it. */
export function ringHeightAt(r: RangeRing, x: number, z: number): number | undefined {
  const fx = (x - r.x0) / r.spacing, fz = (z - r.z0) / r.spacing;
  if (fx < 0 || fz < 0 || fx > r.cols - 1 || fz > r.rows - 1) return undefined;
  const c = Math.min(Math.floor(fx), r.cols - 2), q = Math.min(Math.floor(fz), r.rows - 2), tx = fx - c, tz = fz - q;
  const h = (rr: number, cc: number) => r.heights[rr * r.cols + cc]!;
  return (h(q, c) * (1 - tx) + h(q, c + 1) * tx) * (1 - tz) + (h(q + 1, c) * (1 - tx) + h(q + 1, c + 1) * tx) * tz;
}

/** The finest ring's height at a world point, falling back to the coarser ones; undefined beyond all of them. */
export function rangeHeightAt(rings: readonly RangeRing[], x: number, z: number): number | undefined {
  for (const r of rings) { const h = ringHeightAt(r, x, z); if (h !== undefined) return h; }
  return undefined;
}

/**
 * Samples one ring from a height source (metres a.s.l. at a world point). Each sample takes the mean of a 3 x 3 patch
 * across its cell blended with the patch's maximum (`peak` 0..1), so a summit keeps most of its height where a plain
 * point sample on a coarse grid would shave it: the skyline is the point of this file.
 */
export function sampleRing(spec: RangeRingSpec, elevationAt: (x: number, z: number) => number, peak = 0.5): RangeRing {
  const heights = new Int16Array(spec.cols * spec.rows), reach = spec.spacing / 3;
  for (let j = 0; j < spec.rows; j++) {
    for (let i = 0; i < spec.cols; i++) {
      const x = spec.x0 + i * spec.spacing, z = spec.z0 + j * spec.spacing;
      let sum = 0, max = -Infinity;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const e = elevationAt(x + di * reach, z + dj * reach);
        sum += e; if (e > max) max = e;
      }
      const e = (sum / 9) * (1 - peak) + max * peak;
      heights[j * spec.cols + i] = Math.max(-32768, Math.min(32767, Math.round(e)));
    }
  }
  return { ...spec, heights };
}
