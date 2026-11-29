import * as THREE from 'three';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Prop } from '@ktm/schema';
import { PANE_GLOW, type PaperMaterials } from '../paper/index.ts';
import { bakeVariant, RISE_STEPS, type Baked } from '../paper/props/bake.ts';
import { kindOf, variantSeed, type KindSpec } from '../paper/props/kinds.ts';
import { applyBillboard, applySway, PROP_TIME, riseCurve, riseDelay } from '../paper/props/sway.ts';
import type { LoadedTile } from './TileLoader.ts';
import { dressFor } from '../paper/props/dressing.ts';
import { assignVariants, hash2, placeMatrix, RENDERED } from './propPlacement.ts';
import { LAMP_HEAD_HEIGHT_M, LAMP_HEAD_REACH_M } from './lighting.ts';
import type { Lamp } from './StreetLights.ts';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
/** Props within this distance (m) of the focus rise when their tile arrives or the scene restarts; the rest are simply up. */
export const RISE_RADIUS_M = 70;
const SETTLE_S = 1.4;

/** A growing instanced mesh: capacity doubles when it is full, so a pool costs what it holds. */
class Pool {
  mesh: THREE.InstancedMesh;
  free: number[] = [];
  next = 0;
  constructor(private scene: THREE.Scene, private geometry: THREE.BufferGeometry, private material: THREE.Material, readonly name: string, private cast: boolean, private counts: boolean, capacity = 64) {
    this.mesh = this.make(capacity);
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
    const i = this.free.pop();
    if (i !== undefined) return i;
    if (this.next >= this.mesh.instanceMatrix.count) {
      const old = this.mesh, bigger = this.make(old.instanceMatrix.count * 2);
      (bigger.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
      bigger.count = old.count; bigger.visible = old.visible;
      this.scene.remove(old); old.dispose();
      this.mesh = bigger;
    }
    this.mesh.count = Math.max(this.mesh.count, this.next + 1);
    this.mesh.visible = true;
    return this.next++;
  }
  set(i: number, m: THREE.Matrix4): void { this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.needsUpdate = true; }
  release(i: number): void { this.mesh.setMatrixAt(i, HIDDEN); this.mesh.instanceMatrix.needsUpdate = true; this.free.push(i); }
}

interface Variant { key: string; kind: KindSpec; baked: Baked; settled: Pool; parts?: Pool[] }
interface Rise { t: number; idx: number[] }
interface Inst { variant: Variant; idx: number; place: THREE.Matrix4; at: THREE.Vector3; rise?: Rise; phase: number }
interface TileSlot { insts: Inst[]; origin: { x: number; z: number }; props: readonly Prop[] }

export interface PropSite { x: number; y: number; z: number; rotY: number; scale: number }

const _m = new THREE.Matrix4(), _h = new THREE.Matrix4(), _s = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t1 = new THREE.Matrix4(), _t2 = new THREE.Matrix4();

export class PropsRenderer {
  private variants = new Map<string, Variant>();
  private slots = new Map<TileId, TileSlot>();
  private extra = new Map<string, TileSlot>();
  private lampsByTile = new Map<string, Lamp[]>();
  private risers = new Set<Inst>();
  private time = 0;
  private focus = new THREE.Vector3(NaN, 0, NaN);

  constructor(private scene: THREE.Scene, private mats: PaperMaterials) {}

  private variant(type: string, index: number): Variant | undefined {
    const key = `${type}:${index}`;
    let v = this.variants.get(key);
    if (v) return v;
    const kind = kindOf(type);
    if (!kind) return undefined;
    const root = kind.build({ paper: this.mats.paper, seed: variantSeed(type, index), variant: index });
    const baked = bakeVariant(root, this.mats.paper, { glowColor: kind.glow?.color });
    if (kind.sway) applySway(baked.material, kind.sway);
    if (kind.billboard !== undefined) applyBillboard(baked.material, kind.billboard);
    const settled = new Pool(this.scene, baked.geometry, baked.material, `props:${key}`, kind.castShadow !== false, true);
    v = { key, kind, baked, settled };
    this.variants.set(key, v);
    return v;
  }

  /** The rising parts of a variant: one pool per card that moves while it rises, built when first needed. */
  private partsOf(v: Variant): Pool[] {
    return (v.parts ??= v.baked.parts.map((p, i) => new Pool(this.scene, p.geometry, v.baked.material, `props:${v.key}:part${i}`, v.kind.castShadow !== false, false, 16)));
  }

  /** Bake every variant a kind can have, within a time budget per call: the first tiles bake what they need, the rest warm up in the background. Returns true when done. */
  prewarm(budgetMs = 6): boolean {
    const t0 = performance.now();
    for (const type of RENDERED) {
      const kind = kindOf(type);
      if (!kind) continue;
      for (let i = 0; i < kind.variants; i++) {
        if (this.variants.has(`${type}:${i}`)) continue;
        this.variant(type, i);
        if (performance.now() - t0 > budgetMs) return false;
      }
    }
    return true;
  }

  addTile(tile: LoadedTile): void {
    if (!tile.props || this.slots.has(tile.id)) return;
    this.slots.set(tile.id, this.add(tile.id, tileOrigin(tile.id), tile.props.props as Prop[]));
  }

  /** Dress a set of props that belong to no tile (the props showcase page). */
  addSet(id: string, origin: { x: number; z: number }, props: readonly Prop[], variants?: ArrayLike<number>): void {
    this.extra.set(id, this.add(id, origin, props, variants));
  }

  private add(id: string, o: { x: number; z: number }, list: readonly Prop[], given?: ArrayLike<number>): TileSlot {
    const kept = given ? list : list.filter((p) => RENDERED.has(p.type));
    // the pieces that stand with them (pots, tufts, crates), derived from the tile's own props
    const all: readonly Prop[] = given ? kept : [...kept, ...(dressFor(kept) as unknown as Prop[])];
    const variants = given ?? assignVariants(all);
    const insts: Inst[] = [];
    const lamps: Lamp[] = [];
    all.forEach((prop, n) => {
      const v = this.variant(prop.type, variants[n]!);
      if (!v) return;
      const place = placeMatrix(prop, o, new THREE.Matrix4());
      const idx = v.settled.alloc();
      v.settled.mesh.setMatrixAt(idx, place);
      const inst: Inst = { variant: v, idx, place, at: new THREE.Vector3(o.x + prop.x, prop.y, o.z + prop.z), phase: hash2(prop.x, prop.z, 3) };
      insts.push(inst);
      if (prop.type === 'streetlight') {
        const reach = LAMP_HEAD_REACH_M * prop.scale;
        lamps.push({ key: `${id}:${idx}`, x: o.x + prop.x + Math.cos(prop.rotY) * reach, y: prop.y + LAMP_HEAD_HEIGHT_M * prop.scale, z: o.z + prop.z - Math.sin(prop.rotY) * reach });
      }
    });
    for (const v of new Set(insts.map((i) => i.variant))) v.settled.mesh.instanceMatrix.needsUpdate = true;
    this.lampsByTile.set(id, lamps);
    if (Number.isFinite(this.focus.x)) for (const inst of insts) this.begin(inst);
    return { insts, origin: o, props: kept };
  }

  /** World positions of the streetlight heads of every loaded tile. */
  *lamps(): Iterable<Lamp> {
    for (const list of this.lampsByTile.values()) yield* list;
  }

  /** Every prop of a type in the loaded tiles (shrines for incense, rooftops for pigeons, carts for dogs). */
  *sites(type: string): Iterable<PropSite> {
    for (const s of [...this.slots.values(), ...this.extra.values()]) {
      for (const p of s.props) if (p.type === type) yield { x: s.origin.x + p.x, y: p.y, z: s.origin.z + p.z, rotY: p.rotY, scale: p.scale };
    }
  }

  removeTile(id: TileId): void { this.remove(id, this.slots); }
  removeSet(id: string): void { this.remove(id, this.extra); }
  private remove(id: string, from: Map<string, TileSlot>): void {
    this.lampsByTile.delete(id);
    const slot = from.get(id);
    if (!slot) return;
    for (const inst of slot.insts) { this.finish(inst, false); inst.variant.settled.release(inst.idx); }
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
    inst.variant.settled.mesh.setMatrixAt(inst.idx, HIDDEN);
    inst.variant.settled.mesh.instanceMatrix.needsUpdate = true;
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
    if (show) { inst.variant.settled.mesh.setMatrixAt(inst.idx, inst.place); inst.variant.settled.mesh.instanceMatrix.needsUpdate = true; }
    inst.rise = undefined;
  }

  /** Everything flat, then rising again from the nearest: the capture hook's restart(). */
  restart(focus: THREE.Vector3): void {
    this.focus.copy(focus);
    this.time = 0; PROP_TIME.value = 0;
    for (const s of [...this.slots.values(), ...this.extra.values()]) for (const inst of s.insts) this.begin(inst);
  }

  /** Pose a rising prop at progress p: the foot hinge turned by (1 - p) of its fold, then each card at its sampled pose. */
  private pose(inst: Inst, p: number): void {
    const { variant } = inst, kind = variant.kind, pools = variant.parts!, hy = kind.hingeY ?? 0, flat = kind.flat ?? -Math.PI / 2 + 0.01;
    _t1.makeTranslation(0, hy, 0); _t2.makeTranslation(0, -hy, 0);
    _r.makeRotationX(flat * (1 - p));
    _h.copy(inst.place).multiply(_t1).multiply(_r).multiply(_t2);
    const k = Math.round(Math.min(1, Math.max(0, p)) * RISE_STEPS);
    variant.baked.parts.forEach((part, i) => {
      if (part.samples) { _s.fromArray(part.samples, k * 16); _m.multiplyMatrices(_h, _s); } else _m.multiplyMatrices(_h, part.local);
      const pool = pools[i]!; pool.mesh.setMatrixAt(inst.rise!.idx[i]!, _m); pool.mesh.instanceMatrix.needsUpdate = true;
    });
  }

  /** Advance the fixed clock: the wind, the rises, the lit panes. */
  update(dt: number, focus: THREE.Vector3): void {
    this.time += dt; PROP_TIME.value = this.time;
    this.focus.copy(focus);
    for (const v of this.variants.values()) {
      const m = v.baked.material;
      if (v.kind.glow && m.userData.glows) m.emissiveIntensity = v.kind.glow.gain * PANE_GLOW.value;
    }
    for (const inst of [...this.risers]) {
      const r = inst.rise!;
      r.t += dt;
      if (r.t >= SETTLE_S) { this.finish(inst); continue; }
      this.pose(inst, riseCurve(r.t));
    }
  }

  /** How many props are rising right now (tests, the HUD). */
  get rising(): number { return this.risers.size; }
  /** Variants baked so far. */
  get baked(): number { return this.variants.size; }
}
