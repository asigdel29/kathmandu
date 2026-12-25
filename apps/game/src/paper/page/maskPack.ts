/**
 * A drawn page mask, held small: two bytes a texel, run-length coded. A mask is long runs of nothing and of full cover, so a
 * tile that is loaded and not yet on screen costs the page a few hundred kilobytes in place of an open picture of megabytes.
 */

/** A mask of `size` x `size` texels as pairs of (length, value). */
export interface PackedMask { size: number; runs: Uint16Array }

/** Packs canvas pixels. `two`: keep red and green, a byte each; else keep red, green and blue in five bits each (RGB5_A1). */
export function packMask(rgba: Uint8ClampedArray, size: number, two: boolean): PackedMask {
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, size * size); // a pixel in one word: most equal the one before
  const texel = (i: number): number => two
    ? rgba[i]! | (rgba[i + 1]! << 8)
    : (((rgba[i]! * 31 + 127) / 255) << 11) | ((((rgba[i + 1]! * 31 + 127) / 255) | 0) << 6) | ((((rgba[i + 2]! * 31 + 127) / 255) | 0) << 1) | 1;
  let out = new Uint16Array(1 << 14), n = 0, seen = px[0]!, value = texel(0) & 0xffff, length = 0;
  const push = (): void => {
    if (n === out.length) { const more = new Uint16Array(n * 2); more.set(out); out = more; }
    out[n++] = length; out[n++] = value;
  };
  for (let i = 0; i < px.length; i++) {
    let v = value;
    if (px[i] !== seen) { seen = px[i]!; v = texel(i * 4) & 0xffff; }
    if (v === value && length < 0xffff) length++;
    else { push(); value = v; length = 1; }
  }
  push();
  return { size, runs: out.slice(0, n) };
}

/** The texels of a packed mask, one 16-bit word each. */
export function unpackMask({ size, runs }: PackedMask): Uint16Array {
  const out = new Uint16Array(size * size);
  for (let i = 0, at = 0; i < runs.length; i += 2) {
    const end = at + runs[i]!, v = runs[i + 1]!;
    if (v === 0) at = end; // the array starts as zeros
    else if (end - at > 16) { out.fill(v, at, end); at = end; }
    else while (at < end) out[at++] = v;
  }
  return out;
}
