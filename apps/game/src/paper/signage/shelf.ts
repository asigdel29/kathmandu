/**
 * The shelf packer behind a tile's text atlas: rectangles of any size are laid in rows (shelves) of one width, tallest
 * first, with a gutter between neighbours so the mip chain never mixes two boards' letters. Pure, deterministic, no
 * canvas: the atlas builder hands it the sizes and draws into the rectangles it returns.
 */

export interface Size { w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Packing { width: number; height: number; rects: Rect[] }

const pow2 = (n: number): number => { let p = 1; while (p < n) p <<= 1; return p; };

/** Pack into rows `width` wide. Returns the rows' total height and a rectangle per input (same order), or undefined if one is wider than the row. */
export function packRows(sizes: readonly Size[], width: number, gutter: number): { height: number; rects: Rect[] } | undefined {
  const order = sizes.map((s, i) => i).sort((a, b) => sizes[b]!.h - sizes[a]!.h || sizes[b]!.w - sizes[a]!.w || a - b);
  const rects: Rect[] = new Array(sizes.length);
  let x = gutter, y = gutter, rowH = 0;
  for (const i of order) {
    const { w, h } = sizes[i]!;
    if (w + 2 * gutter > width) return undefined;
    if (x + w + gutter > width) { y += rowH + gutter; x = gutter; rowH = 0; }
    rects[i] = { x, y, w, h };
    x += w + gutter; rowH = Math.max(rowH, h);
  }
  return { height: y + rowH + gutter, rects };
}

/**
 * The smallest power-of-two atlas (each side up to `maxSide`) that holds every rectangle, trying the widths from the
 * widest rectangle up. Undefined when nothing fits (the caller then lowers its print density).
 */
export function fitAtlas(sizes: readonly Size[], opts: { maxSide?: number; gutter?: number } = {}): Packing | undefined {
  const maxSide = opts.maxSide ?? 4096, gutter = opts.gutter ?? 2;
  if (!sizes.length) return { width: 8, height: 8, rects: [] };
  const widest = Math.max(...sizes.map((s) => s.w)) + 2 * gutter;
  let best: Packing | undefined;
  for (let width = Math.max(8, pow2(widest)); width <= maxSide; width <<= 1) {
    const p = packRows(sizes, width, gutter);
    if (!p) continue;
    const height = Math.max(8, pow2(p.height));
    if (height > maxSide) continue;
    if (!best || width * height < best.width * best.height) best = { width, height, rects: p.rects };
  }
  return best;
}
