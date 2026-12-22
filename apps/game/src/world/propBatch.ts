/**
 * One draw for every variant of a prop kind. Each variant of a kind is baked onto its own atlas and drawn by its own
 * instanced mesh: a street in view draws about fifty pools, twice each (the camera pass and the shadow pass). Here the
 * variants' atlases are copied side by side onto a sheet, their geometries are merged into one with each vertex marked
 * with its variant (`pvSel`), and each instance says which variant it is (`iPv`): the vertex shader collapses every
 * other variant's vertices to a point, so they draw no pixel. The prints are the same pixels in the same places; only
 * the sheet they sit on changes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface SheetSlot { sheet: number; x: number; y: number; w: number; h: number }

/** The largest sheet side, pixels (a phone's largest texture). */
export const SHEET_MAX = 4096;
/** Pixels between two atlases on a sheet: the edge bleed of each is copied into it, for the mip chain. */
export const SHEET_GUTTER = 8;

/** Shelf-pack atlases of the given sizes onto sheets of at most `max` pixels a side, tallest first. */
export function packSheets(sizes: readonly { w: number; h: number }[], max = SHEET_MAX, gutter = SHEET_GUTTER): { slots: SheetSlot[]; sheets: { w: number; h: number }[] } {
  const slots: SheetSlot[] = sizes.map(() => ({ sheet: -1, x: 0, y: 0, w: 0, h: 0 }));
  const sheets: { w: number; h: number }[] = [];
  let cur = -1, cx = 0, cy = 0, rowH = 0;
  const open = (): void => { cur = sheets.length; sheets.push({ w: 0, h: 0 }); cx = gutter; cy = gutter; rowH = 0; };
  const order = sizes.map((s, i) => i).sort((a, b) => sizes[b]!.h - sizes[a]!.h || a - b);
  for (const i of order) {
    const { w, h } = sizes[i]!;
    if (w + 2 * gutter > max || h + 2 * gutter > max) {
      // larger than any sheet: a sheet of its own, at its own size
      sheets.push({ w: w + 2 * gutter, h: h + 2 * gutter });
      slots[i] = { sheet: sheets.length - 1, x: gutter, y: gutter, w, h }; // the open sheet, if any, stays open
      continue;
    }
    if (cur < 0) open();
    if (cx > gutter && cx + w + gutter > max) { cx = gutter; cy += rowH + gutter; rowH = 0; }
    if (cy + h + gutter > max) open();
    slots[i] = { sheet: cur, x: cx, y: cy, w, h };
    cx += w + gutter; rowH = Math.max(rowH, h);
    const s = sheets[cur]!;
    s.w = Math.max(s.w, cx); s.h = Math.max(s.h, cy + rowH + gutter);
  }
  return { slots, sheets };
}

/** A uv of a variant's own atlas (v up, as a canvas texture is flipped) on the sheet it was copied to. */
export function sheetUv(u: number, v: number, slot: SheetSlot, sheetW: number, sheetH: number): [number, number] {
  return [(slot.x + u * slot.w) / sheetW, 1 - (slot.y + (1 - v) * slot.h) / sheetH];
}

/** The variants' geometries as one, uvs moved onto the sheet, every vertex marked with its place in the list (`pvSel`). */
export function batchGeometry(geos: readonly THREE.BufferGeometry[], slots: readonly SheetSlot[], sheetW: number, sheetH: number): THREE.BufferGeometry {
  const parts = geos.map((g, k) => {
    const c = g.clone();
    const uv = c.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) { const [u, v] = sheetUv(uv.getX(i), uv.getY(i), slots[k]!, sheetW, sheetH); uv.setXY(i, u, v); }
    c.setAttribute('pvSel', new THREE.BufferAttribute(new Float32Array(uv.count).fill(k), 1));
    return c;
  });
  const out = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!out) throw new Error('prop batch: the variants do not share their attributes');
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

/** Make a material (the camera's or the shadow pass's) draw only the variant each instance names. */
export function applyVariantSelect(m: THREE.Material): void {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float pvSel;\nattribute float iPv;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nif ( abs( pvSel - iPv ) > 0.5 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); // another variant\'s card: a point, no pixel');
  };
  m.customProgramCacheKey = () => `${prevKey?.() ?? ''}|pvsel`;
  m.needsUpdate = true;
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Copy the atlases onto a sheet of `w` x `h`, each with its edge bled into the gutter (the mip chain then reads its own colours). */
/** An image that is null leaves its slot the background (a variant with no lit panes on the glow sheet). */
export function composeSheet(images: readonly ((CanvasImageSource & { width: number; height: number }) | null)[], slots: readonly SheetSlot[], w: number, h: number, background: string, gutter = SHEET_GUTTER): AnyCanvas {
  const c: AnyCanvas = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d') as Ctx;
  g.fillStyle = background; g.fillRect(0, 0, w, h);
  images.forEach((img, k) => {
    const s = slots[k]!;
    if (!img) return;
    const b = Math.min(gutter / 2, 4);
    g.drawImage(img, s.x - b, s.y - b, s.w + 2 * b, s.h + 2 * b);
    g.drawImage(img, s.x, s.y, s.w, s.h);
  });
  return c;
}
