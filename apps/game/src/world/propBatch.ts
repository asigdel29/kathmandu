/**
 * One draw for every variant of a prop kind. Each variant of a kind is baked onto its own atlas and drawn by its own
 * instanced mesh: a street in view draws about fifty pools, twice each (the camera pass and the shadow pass). Here the
 * variants' atlases are copied side by side onto a sheet, and the variants are drawn by one batched mesh (three's
 * `BatchedMesh`: one buffer holds every variant's cards, each instance names its variant, and the whole batch is one
 * multi-draw call in each pass). The prints are the same pixels in the same places; only the sheet they sit on changes.
 */
import * as THREE from 'three';
import { BatchedMesh } from '../vendor/BatchedMesh.js';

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

/** A copy of a variant's geometry with its uvs moved onto the sheet (the card's own coordinates in `uv1` are kept). */
export function onSheet(geo: THREE.BufferGeometry, slot: SheetSlot, sheetW: number, sheetH: number): THREE.BufferGeometry {
  const c = geo.clone();
  const uv = c.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) { const [u, v] = sheetUv(uv.getX(i), uv.getY(i), slot, sheetW, sheetH); uv.setXY(i, u, v); }
  return c;
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Copy the atlases onto a sheet of `w` x `h`, each with its edge bled into the gutter. An image that is null leaves its slot the background (a variant with no lit panes on the glow sheet). */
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

/**
 * The props of one kind's sheet, drawn by one batched mesh. The same shape of use as an instanced pool: a slot per prop,
 * its matrix, hidden while it rises part by part, released when its cell leaves reach; and the whole batch is not drawn
 * while nothing of it (nor its shadow) is in view.
 */
export class BatchPool {
  readonly mesh: THREE.BatchedMesh;
  private readonly ids: number[];
  /** Instances in use: a pool with none is not drawn. */
  live = 0;
  private holding = false;
  private culled = false;
  /** Where each live instance stands, and how far its matrix stretches a unit: the pool's bounds are taken from these. */
  private readonly at = new Map<number, [number, number, number, number]>();
  private readonly lo = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  private stretch = 0;
  private dirty = false;
  private readonly box = new THREE.Box3();
  private readonly reach: number;

  constructor(scene: THREE.Scene, geometries: readonly THREE.BufferGeometry[], material: THREE.Material, readonly name: string, cast: boolean, capacity = 64) {
    const verts = geometries.reduce((n, g) => n + g.getAttribute('position').count, 0);
    const indices = geometries.reduce((n, g) => n + (g.index?.count ?? 0), 0);
    const m = this.mesh = new BatchedMesh(capacity, verts, Math.max(1, indices), material);
    this.ids = geometries.map((g) => m.addGeometry(g));
    m.name = name; m.castShadow = cast; m.receiveShadow = true;
    // the pool culls itself as a whole (below), as the instanced pools do: no test of each instance in each pass, no sort
    m.frustumCulled = false; m.perObjectFrustumCulled = false; m.sortObjects = false;
    m.visible = false;
    let r = 0;
    for (const g of geometries) { if (!g.boundingSphere) g.computeBoundingSphere(); r = Math.max(r, g.boundingSphere!.radius + g.boundingSphere!.center.length()); }
    this.reach = r;
    scene.add(m);
  }

  /** Keep the pool out of the frame until `ready` settles (its program being linked in parallel). */
  hold(ready: Promise<void>): void {
    this.holding = true; this.mesh.visible = false;
    void ready.then(() => { this.holding = false; this.show(); });
  }
  private show(): void { this.mesh.visible = this.live > 0 && !this.holding && !this.culled; }

  /** A slot for a prop of variant `variant` (its place in the list the pool was made with). */
  alloc(variant: number): number {
    const m = this.mesh;
    if (m.instanceCount >= m.maxInstanceCount) m.setInstanceCount(m.maxInstanceCount * 2);
    const i = m.addInstance(this.ids[variant]!);
    this.live++; this.show();
    return i;
  }

  set(i: number, matrix: THREE.Matrix4): void {
    this.mesh.setMatrixAt(i, matrix);
    if (!this.mesh.getVisibleAt(i)) this.mesh.setVisibleAt(i, true);
    const e = matrix.elements;
    const s = Math.max(Math.abs(e[0]!) + Math.abs(e[1]!) + Math.abs(e[2]!), Math.abs(e[4]!) + Math.abs(e[5]!) + Math.abs(e[6]!), Math.abs(e[8]!) + Math.abs(e[9]!) + Math.abs(e[10]!));
    this.at.set(i, [e[12]!, e[13]!, e[14]!, s]);
    this.grow(e[12]!, e[13]!, e[14]!, s);
  }

  /** Not drawn for now (the prop rises part by part in the parts' pools); `set` shows it again. */
  hide(i: number): void { this.mesh.setVisibleAt(i, false); }

  release(i: number): void {
    this.mesh.deleteInstance(i);
    this.at.delete(i); this.dirty = true;
    this.live--; this.show();
  }

  private grow(x: number, y: number, z: number, s: number): void {
    if (x < this.lo.x) this.lo.x = x; if (y < this.lo.y) this.lo.y = y; if (z < this.lo.z) this.lo.z = z;
    if (x > this.hi.x) this.hi.x = x; if (y > this.hi.y) this.hi.y = y; if (z > this.hi.z) this.hi.z = z;
    if (s > this.stretch) this.stretch = s;
  }

  /** Hide the batch while none of its props (nor the shadow they throw, `shadow` m) is in view. */
  cull(frustum: THREE.Frustum, shadow: number): void {
    if (this.live <= 0) return;
    if (this.dirty) {
      this.dirty = false;
      this.lo.set(Infinity, Infinity, Infinity); this.hi.set(-Infinity, -Infinity, -Infinity); this.stretch = 0;
      for (const [x, y, z, s] of this.at.values()) this.grow(x, y, z, s);
    }
    if (this.lo.x > this.hi.x) return;
    this.box.min.copy(this.lo); this.box.max.copy(this.hi);
    this.box.expandByScalar(this.reach * this.stretch + shadow);
    const out = !frustum.intersectsBox(this.box);
    if (out !== this.culled) { this.culled = out; this.show(); }
  }
}
