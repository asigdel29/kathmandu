import { HEIGHTMAP_N } from '@ktm/geo';

/**
 * The checks a tile file passes before the game uses it. The world host serves the files that `pipeline validate`
 * passed, but a cut download or a bad upload must not stop the start: a bad file gives a clear error or nothing.
 */

/** The size of `height.f32`: 65 x 65 Float32 (docs/contracts.md section 2). */
export const HEIGHT_BYTES = HEIGHTMAP_N * HEIGHTMAP_N * 4;

/** The heights in a `height.f32` body. Throws an error that starts `height.f32:` for a file of the wrong length or with a value that is not a finite number. */
export function readHeight(buf: ArrayBuffer): Float32Array {
  if (buf.byteLength !== HEIGHT_BYTES) throw new Error(`height.f32: ${buf.byteLength} bytes, expected ${HEIGHT_BYTES}`);
  const h = new Float32Array(buf);
  for (let i = 0; i < h.length; i++) if (!Number.isFinite(h[i])) throw new Error(`height.f32: value ${i} is ${h[i]}`);
  return h;
}

/** An optional JSON file read by `parse` (its schema). Undefined, with one warning that names `label`, when the body is not JSON or the schema refuses it. */
export function readOptional<T>(label: string, body: string, parse: (v: unknown) => T): T | undefined {
  try { return parse(JSON.parse(body)); } catch (e) { console.warn(`tile ${label}:`, e); return undefined; }
}
