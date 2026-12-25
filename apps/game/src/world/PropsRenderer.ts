import * as THREE from 'three';
import { TILE_SIZE_M, tileOrigin, type TileId } from '@ktm/geo';
import type { Prop } from '@ktm/schema';
import { planProps, type PropPlan } from '../paper/props/plan.ts';
import { PANE_GLOW, type PaperMaterials, type TilePage } from '../paper/index.ts';
import { bakeVariant, RISE_STEPS, type Baked } from '../paper/props/bake.ts';
import { kindOf, variantSeed, type KindSpec } from '../paper/props/kinds.ts';
import { prints } from '../paper/prints/service.ts';
import type { PrintRecord } from '../paper/prints/replay.ts';
import { applyBillboard, applySway, crossTurn, PROP_TIME, riseCurve, riseDelay } from '../paper/props/sway.ts';
import type { LoadedTile } from './TileLoader.ts';
import { hash2, placeMatrix, propBaseY, RENDERED } from './propPlacement.ts';
import { LAMP_HEAD_HEIGHT_M, LAMP_HEAD_REACH_M } from './lighting.ts';
import { BatchPool, composeSheet, onSheet, packSheets, type SheetSlot } from './propBatch.ts';
import type { Lamp } from './StreetLights.ts';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
/** Props within this distance (m) of the focus rise when their tile arrives or the scene restarts; the rest are simply up. */
export const RISE_RADIUS_M = 70;
const SETTLE_S = 1.4;
/** Props are grouped in cells this wide (m) and instanced only while the cell is within ACTIVE_RADIUS_M of the focus. */
const CELL_M = 48;
/** The lens shows ~70 m around the hero; a prop further out is not drawn at all (a whole city of instances would cost every frame). */
export const ACTIVE_RADIUS_M = 92;
const ACTIVE_HYSTERESIS_M = 14;
/** The focus must move this far (m) before the cells are looked at again. */
const REFRESH_MOVE_M = 5;

/** The tallest prop (a pole, a tree) is about this high, m: what its shadow is reckoned from. */
const PROP_HEIGHT_M = 18;

/** A growing instanced mesh: capacity doubles when it is full, so a pool costs what it holds. */
export class Pool {
  mesh: THREE.InstancedMesh;
  free: number[] = [];
  /** Instances in use: a pool with none is not drawn. */
  live = 0;
  next = 0;
  /** True while the shader program of the pool's material is still being linked in the background: the pool is not drawn yet, so no frame waits on the link. */
  private holding = false;
  constructor(private scene: THREE.Scene, private geometry: THREE.BufferGeometry, private material: THREE.Material, readonly name: string, private cast: boolean, private counts: boolean, capacity = 64) {
    this.mesh = this.make(capacity);
  }
  /** Keep the pool out of the frame until `ready` settles (a program being linked in parallel). */
  hold(ready: Promise<void>): void {
    this.holding = true; this.mesh.visible = false;
    void ready.then(() => { this.holding = false; this.show(); });
  }
  /** Out of view: the pool draws nothing (see `cull`). */
  private culled = false;
  /** The box round the live instances, and the longest reach of one from its origin; widened as instances are set, rebuilt when some are released. */
  private readonly lo = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  private stretch = 0;
  private dirty = false;
  private readonly box = new THREE.Box3();
  private show(): void { this.mesh.visible = this.live > 0 && !this.holding && !this.culled; }
  private grow(e: ArrayLike<number>, o = 0): void {
    const x = e[o + 12]!, y = e[o + 13]!, z = e[o + 14]!;
    if (x < this.lo.x) this.lo.x = x; if (y < this.lo.y) this.lo.y = y; if (z < this.lo.z) this.lo.z = z;
    if (x > this.hi.x) this.hi.x = x; if (y > this.hi.y) this.hi.y = y; if (z > this.hi.z) this.hi.z = z;
    // the largest a column of the matrix stretches a unit (its absolute sum is never under its length)
    const s = Math.max(Math.abs(e[o]!) + Math.abs(e[o + 1]!) + Math.abs(e[o + 2]!), Math.abs(e[o + 4]!) + Math.abs(e[o + 5]!) + Math.abs(e[o + 6]!), Math.abs(e[o + 8]!) + Math.abs(e[o + 9]!) + Math.abs(e[o + 10]!));
    if (s > this.stretch) this.stretch = s;
  }
  /**
   * Hide the pool while none of its instances (nor the shadow they throw) is in view: it is drawn in the camera's pass and the shadow
   * pass, a call each, however far from the lens its instances stand. `shadow`: how far a shadow reaches from where it is cast, m.
   */
  cull(frustum: THREE.Frustum, shadow: number): void {
    if (this.live <= 0) return;
    if (this.dirty) {
      this.dirty = false;
      this.lo.set(Infinity, Infinity, Infinity); this.hi.set(-Infinity, -Infinity, -Infinity); this.stretch = 0;
      const a = this.mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < this.mesh.count; i++) if (a[i * 16]! !== 0 || a[i * 16 + 5]! !== 0) this.grow(a, i * 16);
    }
    if (this.lo.x > this.hi.x) return;
    this.box.min.copy(this.lo); this.box.max.copy(this.hi);
    // the geometry's own reach from its origin (its bounding sphere, off-centre or not), stretched by the largest instance
    const g = this.geometry.boundingSphere ?? (this.geometry.computeBoundingSphere(), this.geometry.boundingSphere!);
    this.box.expandByScalar((g.radius + g.center.length()) * this.stretch + shadow);
    const out = !frustum.intersectsBox(this.box);
    if (out !== this.culled) { this.culled = out; this.show(); }
  }
  private make(capacity: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    m.name = this.name; m.count = 0; m.castShadow = this.cast; m.receiveShadow = true; m.frustumCulled = false; m.visible = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (!this.counts) m.userData.noCount = true;
    this.scene.add(m);
    return m;
  }
  alloc(): number {
    this.live++; this.show();
    const i = this.free.pop();
    if (i !== undefined) return i;
    if (this.next >= this.mesh.instanceMatrix.count) {
      const old = this.mesh, bigger = this.make(old.instanceMatrix.count * 2);
      (bigger.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
      bigger.count = old.count; bigger.visible = old.visible; this.dirty = true;
      this.scene.remove(old); old.dispose();
      this.mesh = bigger;
    }
    this.mesh.count = Math.max(this.mesh.count, this.next + 1);
    this.show();
    return this.next++;
  }
  set(i: number, m: THREE.Matrix4): void { this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.needsUpdate = true; this.grow(m.elements); }
  /** Not drawn for now (the prop rises part by part); `set` shows it again. */
  hide(i: number): void { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.instanceMatrix.needsUpdate = true; }
  release(i: number): void { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.instanceMatrix.needsUpdate = true; this.free.push(i); this.live--; this.dirty = true; this.show(); }
}

/** What a batch's glow is by day: one black texel. */
const NO_LAMPS = Object.assign(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1), { colorSpace: THREE.SRGBColorSpace, needsUpdate: true });

interface Variant { key: string; kind: KindSpec; baked: Baked; settled: Pool; parts?: Pool[] }
interface Rise { t: number; idx: number[] }
interface Inst {
  /** The prop type and the variant it takes (its paper is built when its cell is first reached). */
  type: string; vi: number;
  variant: Variant; /** Slot in `pool`; -1 while the prop's cell is out of reach. */ idx: number;
  /** The pool the prop stands in while in reach: its variant's own, or the batch of its kind's sheet. */ pool?: Pool | BatchPool;
  /** Where the prop stands (its tile's data); `cur` is the same turned to the lens when the kind is a cross (turnCross). */
  place: THREE.Matrix4; cur: THREE.Matrix4; yaw: number; at: THREE.Vector3; rise?: Rise; phase: number;
  /** Slot of the soft contact shadow on the page (kinds with `contact`), -1 otherwise. */
  blob: number;
}
/** A square of the page (CELL_M wide): its props are instanced only while it is within reach of the focus. */
interface Cell { x: number; z: number; items: Inst[]; active: boolean }
/** Most milliseconds of a frame spent laying out a tile's props. */
const LAYOUT_SLICE_MS = 3;
/** Behind the loading screen a frame lays props out for this long, ms (the thread has nothing else to do). */
const LOADING_LAYOUT_MS = 10;

interface TileSlot { insts: Inst[]; cells: Map<string, Cell>; origin: { x: number; z: number }; plan: PropPlan; /** The printed ground the props stand on; a set of no tile has none. */ page?: TilePage; /** True while the props are still being laid out a few ms per frame: the slot's cells wait for the rest. */ filling?: boolean }

export interface PropSite { type: string; x: number; y: number; z: number; rotY: number; scale: number }

const _m = new THREE.Matrix4(), _h = new THREE.Matrix4(), _s = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t1 = new THREE.Matrix4(), _t2 = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _sc = new THREE.Vector3(), _bm = new THREE.Matrix4();

/** Where each prop type stands in a plan (its own props only), found once per plan: asking for the shrines of the street is then the shrines, not every prop of every tile. */
const TYPE_INDEX = new WeakMap<PropPlan, Map<string, number[]>>();
export function typeIndex(p: PropPlan): Map<string, number[]> {
  let m = TYPE_INDEX.get(p);
  if (!m) {
    m = new Map();
    for (let i = 0; i < p.kept; i++) { const t = p.types[p.type[i]!]!; let l = m.get(t); if (!l) m.set(t, l = []); l.push(i); }
    TYPE_INDEX.set(p, m);
  }
  return m;
}

export class PropsRenderer {
  private variants = new Map<string, Variant>();
  private slots = new Map<TileId, TileSlot>();
  private extra = new Map<string, TileSlot>();
  private lampsByTile = new Map<string, Lamp[]>();
  private risers = new Set<Inst>();
  private time = 0;
  private focus = new THREE.Vector3(NaN, 0, NaN);
  private refreshed = new THREE.Vector3(NaN, 0, NaN);
  /** The crosses in reach (trees, poles): turned to the lens whenever it has moved. */
  private turners = new Set<Inst>();
  private turnedFor = new THREE.Vector3(NaN, 0, NaN);
  /**
   * The world's shadow colour and the key's horizontal direction (toward the light), set by the game every frame: the
   * soft contact pools under poles and lamps take the colour (umber by day, navy at night) and fall away from the key.
   */
  readonly shade = { tint: '#3a2410', light: new THREE.Vector2(-0.8, 0.55), opacity: 0.55 };
  private blobs?: Pool;
  private blobMaterial?: THREE.MeshBasicMaterial;
  private shaded = new Set<Inst>();
  private shadedFor = new THREE.Vector2(NaN, NaN);
  /** Anything else that hangs from a tile's props (the Tihar strings) follows the tile in and out. */
  hooks?: { add(tile: LoadedTile): void; remove(id: TileId): void };
  /** Links the shader programs of an object in the background (the renderer's parallel compile), so its first frame waits on nothing. */
  precompile?: (o: THREE.Object3D) => Promise<void>;

  constructor(private scene: THREE.Scene, private mats: PaperMaterials, private lens?: THREE.Camera) {}

  private variant(type: string, index: number): Variant | undefined {
    const key = `${type}:${index}`;
    let v = this.variants.get(key);
    if (v) return v;
    const kind = kindOf(type);
    if (!kind) return undefined;
    const build = () => kind.build({ paper: this.mats.paper, seed: variantSeed(type, index), variant: index });
    // its cards were printed in the print worker: the build here only assembles them
    const records = this.records.get(key);
    this.records.delete(key);
    const root = records && records.length ? prints.replay(records, build).result : build();
    const baked = bakeVariant(root, this.mats.paper, { glowColor: kind.glow?.color });
    if (kind.sway) applySway(baked.material, kind.sway);
    if (kind.billboard !== undefined) applyBillboard(baked.material, kind.billboard);
    const settled = new Pool(this.scene, baked.geometry, baked.material, `props:${key}`, kind.castShadow !== false, true);
    if (this.precompile) settled.hold(this.precompile(settled.mesh));
    v = { key, kind, baked, settled };
    this.variants.set(key, v);
    return v;
  }

  /** Prints of variants drawn in the print worker, waiting for their build (an empty list: the worker could not, build and print here). */
  private records = new Map<string, PrintRecord[]>();
  private asked = new Set<string>();
  private inflight = 0;
  private urgent = 0;

  /** Can the variant be built without printing on this thread? Asks the print worker for it the first time it is not. */
  private ready(type: string, index: number, urgent: boolean): boolean {
    const key = `${type}:${index}`;
    if (this.variants.has(key) || this.records.has(key) || !prints.available || !kindOf(type)) return true;
    if (!this.asked.has(key)) {
      this.asked.add(key);
      this.inflight++; if (urgent) this.urgent++;
      void prints.prepare({ kind: 'prop', type, index }).then((recs) => {
        this.records.set(key, recs ?? []);
        this.inflight--; if (urgent) this.urgent--;
        this.pending = true;
      });
    }
    return false;
  }

  /** The rising parts of a variant: one pool per card that moves while it rises, built when first needed. */
  private partsOf(v: Variant): Pool[] {
    return (v.parts ??= v.baked.parts.map((p, i) => {
      const pool = new Pool(this.scene, p.geometry, v.baked.material, `props:${v.key}:part${i}`, v.kind.castShadow !== false, false, 16);
      if (this.precompile) pool.hold(this.precompile(pool.mesh));
      return pool;
    }));
  }

  /** Bake every variant a kind can have, within a time budget per call: the first tiles bake what they need, the rest warm up in the background. Returns true when done. */
  prewarm(budgetMs = 6): boolean {
    const t0 = performance.now();
    let waiting = false;
    for (const type of RENDERED) {
      const kind = kindOf(type);
      if (!kind) continue;
      for (let i = 0; i < kind.variants; i++) {
        if (this.variants.has(`${type}:${i}`)) continue;
        // in the background the worker gets one print at a time, so a street that needs a print now is not queued behind them
        if (prints.available && !this.records.has(`${type}:${i}`)) {
          waiting = true;
          if (this.urgent === 0 && this.inflight < (this.standing ? Infinity : 2)) this.ready(type, i, false);
          continue;
        }
        this.variant(type, i);
        if (performance.now() - t0 > budgetMs) return false;
      }
    }
    if (!waiting && this.batching && !this.batchQueued) {
      // every variant is baked: each kind's variants go onto shared sheets and draw as one (`propBatch.ts`), a kind a frame
      this.batchQueued = true;
      const kinds = new Set<string>();
      for (const v of this.variants.values()) kinds.add(v.key.slice(0, v.key.lastIndexOf(':')));
      this.batchQueue.push(...kinds);
    }
    return !waiting;
  }

  /**
   * Draw the variants of a kind as one instanced mesh per sheet (`propBatch.ts`): a street then draws a call per kind, not per
   * variant. Off where there is no page (tests) and with `?propbatch=0`. The props already standing move over once the
   * batch's programs are linked, so nothing blinks.
   */
  batching = typeof location !== 'undefined' && typeof document !== 'undefined' && new URLSearchParams(location.search).get('propbatch') !== '0';
  private batchQueued = false;
  private batchQueue: string[] = [];
  private batchHolds = 0;
  /** The batch pool and the variant's place in it, by variant key. */
  private batched = new Map<string, { pool: BatchPool; sel: number }>();
  private batchPools: { pool: BatchPool; kind: KindSpec; material: THREE.MeshLambertMaterial }[] = [];

  private batchKind(type: string): void {
    const kind = kindOf(type);
    if (!kind) return;
    const vs: Variant[] = [];
    for (let i = 0; i < kind.variants; i++) { const v = this.variants.get(`${type}:${i}`); if (!v) return; vs.push(v); } // a kind with a variant missing stays as it is
    const maps = vs.map((v) => v.baked.material.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined);
    if (maps.some((m) => !m || !m.width)) return;
    const { slots, sheets } = packSheets(maps.map((m) => ({ w: m!.width, h: m!.height })));
    sheets.forEach((sheet, si) => {
      const on = vs.map((_, k) => k).filter((k) => slots[k]!.sheet === si);
      if (on.length === 0) return;
      const base = vs[on[0]!]!.baked.material;
      const sheetSlots = on.map((k) => slots[k]!);
      const tex = new THREE.CanvasTexture(composeSheet(on.map((k) => maps[k]!), sheetSlots, sheet.w, sheet.h, '#d9c8a8'));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = base.map!.anisotropy;
      const material = base.clone();
      material.onBeforeCompile = base.onBeforeCompile; material.customProgramCacheKey = base.customProgramCacheKey;
      material.map = tex;
      if (on.some((k) => vs[k]!.baked.material.emissiveMap)) {
        // the lit panes: each variant's glow print where it has one, dark where it has none
        const glows = on.map((k) => (vs[k]!.baked.material.emissiveMap?.image ?? null) as (CanvasImageSource & { width: number; height: number }) | null);
        const e = new THREE.CanvasTexture(composeSheet(glows, sheetSlots, sheet.w, sheet.h, '#000'));
        e.colorSpace = THREE.SRGBColorSpace;
        const lit = vs[on.find((k) => vs[k]!.baked.material.emissiveMap)!]!.baked.material;
        material.userData.lamps = e; material.emissiveMap = NO_LAMPS; material.emissive.copy(lit.emissive); material.emissiveIntensity = lit.emissiveIntensity; material.userData.glows = true;
      }
      const geometries = on.map((k, n) => onSheet(vs[k]!.baked.geometry, sheetSlots[n]!, sheet.w, sheet.h));
      const pool = new BatchPool(this.scene, geometries, material, `props:${type}:sheet${si}`, kind.castShadow !== false);
      for (const g of geometries) g.dispose(); // copied into the batch's own buffers
      this.batchPools.push({ pool, kind, material });
      const seat = (): void => {
        on.forEach((k, sel) => this.batched.set(vs[k]!.key, { pool, sel }));
        this.reseat(type);
        on.forEach((k, sel) => this.drawFromSheet(vs[k]!, material, sheetSlots[sel]!, sheet.w, sheet.h));
      };
      if (this.precompile) { this.batchHolds++; const ready = this.precompile(pool.mesh); pool.hold(ready); void ready.then(() => { this.batchHolds--; seat(); }); } else seat();
    });
  }

  /**
   * A variant that stands in a batch draws its rising parts from the batch's sheet too, and its own prints leave the GPU: each
   * picture is there once.
   */
  private drawFromSheet(v: Variant, material: THREE.MeshLambertMaterial, slot: SheetSlot, w: number, h: number): void {
    const rising = [...this.risers].filter((inst) => inst.variant === v);
    for (const inst of rising) this.finish(inst, false);
    for (const pool of v.parts ?? []) { this.scene.remove(pool.mesh); pool.mesh.dispose(); }
    v.parts = undefined;
    const { map, emissiveMap } = v.baked.material;
    v.baked = { ...v.baked, material, parts: v.baked.parts.map((p) => { const geometry = onSheet(p.geometry, slot, w, h); p.geometry.dispose(); return { ...p, geometry }; }) };
    map?.dispose(); emissiveMap?.dispose();
    for (const inst of rising) this.begin(inst);
  }

  /** Move the props of a kind that stand in their variant's own pool into the batch. */
  private reseat(type: string): void {
    for (const slot of this.allSlots()) for (const cell of slot.cells.values()) {
      if (!cell.active) continue;
      for (const inst of cell.items) {
        if (inst.type !== type || inst.idx < 0) continue;
        const b = this.batched.get(inst.variant.key);
        if (!b || inst.pool === b.pool) continue;
        const rising = inst.rise !== undefined;
        this.finish(inst, false);
        inst.pool!.release(inst.idx);
        inst.pool = b.pool; inst.idx = b.pool.alloc(b.sel);
        b.pool.set(inst.idx, inst.cur);
        if (rising) this.begin(inst);
      }
    }
  }

  addTile(tile: LoadedTile): void {
    if (!tile.props || this.slots.has(tile.id)) return;
    // with a budget (a player's run) the table of a tile's props is laid out a few ms per frame; without one (tests, captures) all at once
    this.slots.set(tile.id, this.add(tile.id, tileOrigin(tile.id), tile.props.props, undefined, tile.propPlan, Number.isFinite(this.budgetMs) ? LAYOUT_SLICE_MS : Infinity, tile.page));
    this.refresh(true, true, this.budgetMs);
    this.hooks?.add(tile);
  }

  /** Dress a set of props that belong to no tile (the props showcase page). */
  addSet(id: string, origin: { x: number; z: number }, props: readonly Prop[], variants?: ArrayLike<number>): void {
    this.extra.set(id, this.add(id, origin, props, variants));
    this.refresh(true, true);
  }

  /** `plan`: the props dressed and given their variants (made in a worker as the tile loaded); without one it is worked out here. `page`: the ground they stand on. */
  private add(id: string, o: { x: number; z: number }, list: readonly Prop[], given?: ArrayLike<number>, plan: PropPlan = planProps(list, given), sliceMs = Infinity, page?: TilePage): TileSlot {
    const insts: Inst[] = [];
    const cells = new Map<string, Cell>();
    const lamps: Lamp[] = [];
    const renderer = this;
    const site = { x: 0, y: 0, z: 0, rotY: 0, scale: 1 };
    let n = 0;
    // lays out props until the slice is spent (checked every 32 props); true once every prop is in
    const fill = (): boolean => {
    const stop = performance.now() + sliceMs;
    for (; n < plan.count; n++) {
      if ((n & 31) === 31 && performance.now() > stop) return false;
      const type = plan.types[plan.type[n]!]!;
      if (!kindOf(type)) continue;
      const vi = plan.variant[n]!;
      const px = plan.x[n]!, pz = plan.z[n]!, pRot = plan.rotY[n]!, pScale = plan.scale[n]!;
      // a companion carries its parent's height, so on a hill it takes the step under its own feet
      const py = n < plan.kept ? propBaseY(page, type, px, plan.y[n]!, pz) : page?.relief.visualY(px, pz) ?? plan.y[n]!;
      // The variant (its paper is baked on first use) is built when the prop's cell first comes within reach, not when the tile arrives: a tile seen from afar costs no baking.
      let baked: Variant | undefined;
      const v = { get variant(): Variant { return (baked ??= renderer.variant(type, vi)!); } };
      // half of the parked bikes nose the other way: turned about the vertical axis by 180 deg, the card shows its mirrored back
      const rotY = type === 'parked_bike' && hash2(px, pz, 9) > 0.5 ? pRot + Math.PI : pRot;
      site.x = px; site.y = py; site.z = pz; site.rotY = rotY; site.scale = pScale;
      const place = placeMatrix(site, o, new THREE.Matrix4());
      const inst: Inst = { type, vi, get variant() { return v.variant; }, idx: -1, place, cur: place.clone(), yaw: rotY, at: new THREE.Vector3(o.x + px, py, o.z + pz), phase: hash2(px, pz, 3), blob: -1 };
      insts.push(inst);
      const cx = Math.floor(inst.at.x / CELL_M), cz = Math.floor(inst.at.z / CELL_M), key = `${cx}:${cz}`;
      let cell = cells.get(key);
      if (!cell) cells.set(key, cell = { x: (cx + 0.5) * CELL_M, z: (cz + 0.5) * CELL_M, items: [], active: false });
      cell.items.push(inst);
      if (type === 'streetlight') {
        const reach = LAMP_HEAD_REACH_M * pScale;
        lamps.push({ key: `${id}:${n}`, x: o.x + px + Math.cos(pRot) * reach, y: py + LAMP_HEAD_HEIGHT_M * pScale, z: o.z + pz - Math.sin(pRot) * reach });
      }
    }
    return true;
    };
    this.lampsByTile.set(id, lamps);
    const slot: TileSlot = { insts, cells, origin: o, plan, page };
    if (!fill()) { slot.filling = true; this.laying.push({ id, slot, fill }); }
    return slot;
  }

  /** Slots whose props are still being laid out, in arrival order: one gets a slice of each frame. */
  private laying: { id: string; slot: TileSlot; fill: () => boolean }[] = [];
  private layMore(): void {
    // behind the loading screen a frame has nothing else to do: it lays out for most of its time, not a slice of it
    const until = this.standing ? performance.now() + LOADING_LAYOUT_MS : 0;
    do {
      const f = this.laying[0];
      if (!f) return;
      if ((this.slots as Map<string, TileSlot>).get(f.id) !== f.slot && this.extra.get(f.id) !== f.slot) { this.laying.shift(); continue; } // the tile left meanwhile
      if (f.fill()) { f.slot.filling = false; this.laying.shift(); }
      this.pending = true; // the cells that are complete now may be within reach
    } while (this.laying.length && performance.now() < until);
  }

  private *allSlots(): Iterable<TileSlot> { yield* this.slots.values(); yield* this.extra.values(); }

  /**
   * Instance the props of every cell within reach of the focus and drop the rest. Only what the lens can show is
   * drawn: a city of props costs what the street around the hero costs. With `rise`, the props that come into reach
   * near the focus rise on their hinges (nearest first); the ones at the edge are simply up.
   */
  private refresh(force: boolean, rise: boolean, budgetMs = Infinity): void {
    if (!Number.isFinite(this.focus.x)) return;
    if (!force && !this.pending && Math.hypot(this.focus.x - this.refreshed.x, this.focus.z - this.refreshed.z) < REFRESH_MOVE_M) return;
    this.refreshed.copy(this.focus);
    this.pending = false;
    const half = CELL_M * 0.71;
    const t0 = performance.now();
    const want: { d: number; cell: Cell }[] = [];
    for (const slot of this.allSlots()) {
      if (slot.filling) continue;
      for (const cell of slot.cells.values()) {
        const d = Math.hypot(cell.x - this.focus.x, cell.z - this.focus.z) - half;
        if (!cell.active && d < ACTIVE_RADIUS_M) want.push({ d, cell });
        else if (cell.active && d > ACTIVE_RADIUS_M + ACTIVE_HYSTERESIS_M) this.deactivate(cell);
      }
    }
    // Nearest first. A cell brings its props' paper with it (baked on first use), so with a budget the cells that do not fit
    // wait for a later frame: the street around the focus stands first and the rest follows without a long frame.
    if (Number.isFinite(budgetMs)) want.sort((a, b) => a.d - b.d);
    const asRise = rise || this.pendingRise;
    for (const { cell } of want) {
      if (performance.now() - t0 > (this.standing ? Math.max(budgetMs, LOADING_LAYOUT_MS) : budgetMs)) { this.pending = true; this.pendingRise = asRise; continue; }
      // a cell whose paper is still being printed in the worker waits for it (the street around the focus first, as with a budget)
      if (!this.cellReady(cell)) { this.pending = true; this.pendingRise = asRise; continue; }
      this.activate(cell, asRise);
    }
    if (!this.pending) this.pendingRise = false;
  }
  private cellReady(cell: Cell): boolean {
    let ok = true;
    for (const inst of cell.items) if (!this.ready(inst.type, inst.vi, true)) ok = false;
    return ok;
  }
  private pending = false;
  private pendingRise = false;
  /** Milliseconds a refresh may spend baking the paper of newly reached props before it leaves the rest to the next frame (Infinity: all at once, for tests and captures). */
  budgetMs = Infinity;

  private activate(cell: Cell, rise: boolean): void {
    cell.active = true;
    for (const inst of cell.items) {
      const batch = this.batched.get(inst.variant.key);
      const pool = inst.pool = batch?.pool ?? inst.variant.settled;
      inst.idx = batch ? batch.pool.alloc(batch.sel) : inst.variant.settled.alloc();
      if (inst.variant.kind.crossTurn !== undefined) { this.turners.add(inst); this.turnCross(inst); }
      pool.set(inst.idx, inst.cur);
      if (inst.variant.kind.contact) { const b = this.blobPool(); inst.blob = b.alloc(); this.shaded.add(inst); this.placeBlob(inst, 1); }
      if (rise && !this.standing) this.begin(inst);
    }
  }

  private deactivate(cell: Cell): void {
    cell.active = false;
    for (const inst of cell.items) {
      if (inst.idx < 0) continue;
      this.finish(inst, false);
      this.turners.delete(inst);
      if (inst.blob >= 0) { this.blobs!.release(inst.blob); inst.blob = -1; this.shaded.delete(inst); }
      inst.pool!.release(inst.idx);
      inst.idx = -1; inst.pool = undefined;
    }
  }

  /** The pool of contact shadows: one flat soft ellipse of the world's shadow colour per pole or lamp, on the page. */
  private blobPool(): Pool {
    if (this.blobs) return this.blobs;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.55, '#e0e0e0'); gr.addColorStop(0.85, '#606060'); gr.addColorStop(1, '#000');
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    const mat = this.blobMaterial = new THREE.MeshBasicMaterial({ color: this.shade.tint, alphaMap: map, transparent: true, opacity: this.shade.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const pool = new Pool(this.scene, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, 'props:contact', false, false, 128);
    pool.mesh.receiveShadow = false; pool.mesh.renderOrder = -1;
    if (this.precompile) pool.hold(this.precompile(pool.mesh));
    return (this.blobs = pool);
  }

  /** Lay a prop's contact pool on the page: at its foot, pushed away from the key, `grow` (0..1) of its length while the prop rises. */
  private placeBlob(inst: Inst, grow: number): void {
    const spec = inst.variant.kind.contact;
    if (!spec || inst.blob < 0 || !this.blobs) return;
    const s = inst.place.getMaxScaleOnAxis(), l = this.shade.light, k = Math.max(0.001, Math.min(1.2, grow));
    _q.setFromAxisAngle(_up, Math.atan2(-l.x, -l.y));
    _v.set(inst.at.x - l.x * spec.shift * s * k, inst.at.y + 0.2, inst.at.z - l.y * spec.shift * s * k);
    _sc.set(spec.rx * 2 * s, 1, spec.rz * 2 * s * k);
    _bm.compose(_v, _q, _sc);
    this.blobs.set(inst.blob, _bm);
  }

  /** Re-lay the pools when the key has turned (it follows the camera's heading) and keep their colour the world's. */
  private shadeAll(): void {
    if (!this.blobs) return;
    const m = this.blobMaterial!;
    m.color.set(this.shade.tint); m.opacity = this.shade.opacity;
    const l = this.shade.light;
    if (Math.abs(l.x - this.shadedFor.x) + Math.abs(l.y - this.shadedFor.y) < 1e-3) return;
    this.shadedFor.copy(l);
    for (const inst of this.shaded) if (!inst.rise) this.placeBlob(inst, 1);
  }

  /** Turn a cross (a tree, a pole) about its vertical axis so that neither of its planes is edge-on to the lens (sway.ts crossTurn). */
  private turnCross(inst: Inst): void {
    const spread = inst.variant.kind.crossTurn;
    if (spread === undefined || !this.lens) return;
    const cam = this.lens.position;
    if (!Number.isFinite(cam.x)) return;
    _r.makeRotationY(crossTurn(Math.atan2(cam.x - inst.at.x, cam.z - inst.at.z) - inst.yaw, spread));
    inst.cur.copy(inst.place).multiply(_r);
  }

  /** Re-aim the crosses when the lens has moved; the ones that are rising follow on their own (pose). */
  private turnAll(): void {
    const cam = this.lens?.position;
    if (!cam || !Number.isFinite(cam.x)) return;
    if (Math.hypot(cam.x - this.turnedFor.x, cam.z - this.turnedFor.z) < 0.05) return;
    this.turnedFor.set(cam.x, 0, cam.z);
    for (const inst of this.turners) {
      this.turnCross(inst);
      if (!inst.rise) inst.pool!.set(inst.idx, inst.cur);
    }
  }

  /** World positions of the streetlight heads of every loaded tile. */
  *lamps(): Iterable<Lamp> {
    for (const list of this.lampsByTile.values()) yield* list;
  }

  /**
   * Every prop of a type in the loaded tiles, at the height its card stands (shrines for incense, rooftops for pigeons, carts for dogs). With `near`, only the tiles
   * whose square comes within `r` metres of the point are read: a question about the street round the hero does not walk the valley.
   */
  *sites(type: string, near?: { x: number; z: number; r: number }): Iterable<PropSite> {
    for (const map of [this.slots, this.extra]) {
      for (const s of map.values()) {
        // a tile is a square of TILE_SIZE_M from its origin (a set of props that belongs to no tile is always read)
        if (near && map === this.slots && Math.hypot(Math.max(s.origin.x - near.x, 0, near.x - s.origin.x - TILE_SIZE_M), Math.max(s.origin.z - near.z, 0, near.z - s.origin.z - TILE_SIZE_M)) > near.r) continue;
        const p = s.plan, at = typeIndex(p).get(type);
        if (at) for (const i of at) yield { type, x: s.origin.x + p.x[i]!, y: propBaseY(s.page, type, p.x[i]!, p.y[i]!, p.z[i]!), z: s.origin.z + p.z[i]!, rotY: p.rotY[i]!, scale: p.scale[i]! };
      }
    }
  }

  removeTile(id: TileId): void { this.hooks?.remove(id); this.remove(id, this.slots); }
  removeSet(id: string): void { this.remove(id, this.extra); }
  private remove(id: string, from: Map<string, TileSlot>): void {
    this.lampsByTile.delete(id);
    const slot = from.get(id);
    if (!slot) return;
    for (const cell of slot.cells.values()) if (cell.active) this.deactivate(cell);
    from.delete(id);
  }

  /** Start a prop's rise if it is near the focus (nearest first); the rest stay up. */
  private begin(inst: Inst): void {
    const kind = inst.variant.kind;
    this.finish(inst);
    if (kind.rises === false) return;
    const d = Math.hypot(inst.at.x - this.focus.x, inst.at.z - this.focus.z);
    if (d > RISE_RADIUS_M) return;
    const pools = this.partsOf(inst.variant);
    inst.rise = { t: -riseDelay(d, inst.phase), idx: pools.map((p) => p.alloc()) };
    inst.pool!.hide(inst.idx);
    this.risers.add(inst);
    this.pose(inst, 0);
  }

  /** End a rise: the parts are released; with `show` the settled mesh shows the prop again. */
  private finish(inst: Inst, show = true): void {
    const r = inst.rise;
    this.risers.delete(inst);
    if (!r) return;
    const pools = inst.variant.parts!;
    r.idx.forEach((i, k) => pools[k]!.release(i));
    if (show) { inst.pool!.set(inst.idx, inst.cur); this.placeBlob(inst, 1); }
    inst.rise = undefined;
  }

  /** Everything flat, then rising again from the nearest: the capture hook's restart(). */
  restart(focus: THREE.Vector3, budgetMs = Infinity): void {
    this.focus.copy(focus);
    this.time = 0; PROP_TIME.value = 0;
    for (const s of this.allSlots()) for (const cell of s.cells.values()) if (cell.active) this.deactivate(cell);
    this.refresh(true, true, budgetMs);
  }

  /** Pose a rising prop at progress p: the foot hinge turned by (1 - p) of its fold, then each card at its sampled pose. */
  private pose(inst: Inst, p: number): void {
    const { variant } = inst, kind = variant.kind, pools = variant.parts!, hy = kind.hingeY ?? 0, flat = kind.flat ?? -Math.PI / 2 + 0.01;
    _t1.makeTranslation(0, hy, 0); _t2.makeTranslation(0, -hy, 0);
    _r.makeRotationX(flat * (1 - p));
    _h.copy(inst.cur).multiply(_t1).multiply(_r).multiply(_t2);
    const k = Math.round(Math.min(1, Math.max(0, p)) * RISE_STEPS);
    variant.baked.parts.forEach((part, i) => {
      if (part.samples) { _s.fromArray(part.samples, k * 16); _m.multiplyMatrices(_h, _s); } else _m.multiplyMatrices(_h, part.local);
      const pool = pools[i]!; pool.mesh.setMatrixAt(inst.rise!.idx[i]!, _m); pool.mesh.instanceMatrix.needsUpdate = true;
    });
    this.placeBlob(inst, p);
  }

  /** Advance the fixed clock: the wind, the rises, the lit panes. */
  update(dt: number, focus: THREE.Vector3): void {
    this.time += dt; PROP_TIME.value = this.time;
    this.focus.copy(focus);
    this.layMore();
    this.refresh(false, false, this.budgetMs);
    this.turnAll();
    this.shadeAll();
    const b = this.batchQueue.shift();
    if (b !== undefined) this.batchKind(b);
    for (const v of this.variants.values()) {
      const m = v.baked.material;
      if (v.kind.glow && m.userData.glows) m.emissiveIntensity = v.kind.glow.gain * PANE_GLOW.value;
    }
    let swapped = false;
    for (const { kind, material } of this.batchPools) if (kind.glow && material.userData.glows) {
      material.emissiveIntensity = kind.glow.gain * PANE_GLOW.value;
      // the lit panes add nothing by day: their sheet is on the GPU from dusk to dawn only, one upload or release a frame
      const want = material.emissiveIntensity > 0 ? (material.userData.lamps as THREE.Texture) : NO_LAMPS;
      if (swapped || material.emissiveMap === want) continue;
      if (want === NO_LAMPS) material.emissiveMap!.dispose();
      material.emissiveMap = want; swapped = true;
    }
    for (const inst of this.risers) { // a finished rise leaves the set: a Set's iteration allows that, and no array is made each frame
      const r = inst.rise!;
      r.t += dt;
      if (r.t >= SETTLE_S) { this.finish(inst); continue; }
      this.pose(inst, riseCurve(r.t));
    }
  }

  /** Once per frame: pools with nothing in view are not drawn. `toLight`: from the scene toward the key light. */
  cull(frustum: THREE.Frustum, toLight: THREE.Vector3): void {
    const tan = Math.max(0.15, toLight.y / (Math.hypot(toLight.x, toLight.z) || 1e-6));
    // a prop is a few metres tall (a tree, a pole): its shadow reaches that over the tangent of the key's elevation
    const shadow = Math.min(60, PROP_HEIGHT_M / tan);
    for (const v of this.variants.values()) { v.settled.cull(frustum, shadow); if (v.parts) for (const p of v.parts) p.cull(frustum, shadow); }
    for (const b of this.batchPools) b.pool.cull(frustum, shadow);
    this.blobs?.cull(frustum, shadow);
  }

  /** How many props are rising right now (tests, the HUD). */
  get rising(): number { return this.risers.size; }
  /** While true (the loading screen is up) the props that come into reach stand at once instead of rising. */
  standing = false;
  /** True when nothing is left to lay out, bake or raise: every prop in reach of the focus stands. */
  get idle(): boolean { return !this.pending && this.risers.size === 0 && this.laying.length === 0 && this.batchQueue.length === 0 && this.batchHolds === 0; }
  /** Variants baked so far. */
  get baked(): number { return this.variants.size; }
}
