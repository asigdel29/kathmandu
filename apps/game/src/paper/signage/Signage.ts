/**
 * The printed words of the world as paper: shop boards hung on the ground-floor band of the facades, bus stops (a pole
 * with a number disc) and place tags lying on the page. A tile brings its `shops.json`, `stops.json` and `labels.json`;
 * its text atlas is built in slices when the hero comes near (cached per tile, evicted when far), and the boards are
 * drawn instanced by colour, one mesh per colour per tile. Boards and stops rise on their foot hinge like the props
 * around them; tags are paper lying on the page that fade with the lens' height. Road names are the HUD's (RoadNames.ts).
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M, TILE_SIZE_M, heightAt, tileOrigin, type TileId } from '@ktm/geo';
import type { BusStop, PlaceLabel, ShopBoard } from '@ktm/schema';
import { BOARD_COLOURS } from '@ktm/schema/board-colours';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { riseCurve, riseDelay } from '../props/sway.ts';
import { TAG_WIDTH_M, discYaw, tagOpacity } from './behaviour.ts';
import { linesOf } from './boardText.ts';
import { BOARD_INKS, DISC_M, STOP_INKS, TAG_INKS, stopItem } from './inks.ts';
import { BOARD_DEPTH_M, STOP, boardGeometry, signMaterial, stopGeometry, type SignMaterial } from './signMaterial.ts';
import { AtlasBuilder, boardItem, type AtlasItem, type TextAtlas } from './textAtlas.ts';

/** The board's lower edge above the page: over the awnings' mounting line (the pipeline's BOARD_BOTTOM_M). */
export const BOARD_BOTTOM_M = 3.04;
/** A tile's boards are drawn while the focus is within this distance (m) of its square; hidden again past the hysteresis. */
export const NEAR_M = 118;
const NEAR_HYSTERESIS_M = 30;
/** Signs within this distance (m) of the focus rise on their hinge when their tile arrives; the rest are simply up. */
export const RISE_RADIUS_M = 70;
const SETTLE_S = 1.4;
/** One place tag is a board this many times larger, lying flat. */
export const TAG_SCALE = 10;
/**
 * A tag lies flat, held this far (m) above the page: over the roofs. In the old cores every square metre of the page
 * is under a building, so a tag lying on the ground would be a tag under a roof. It casts no shadow.
 */
export const TAG_LIFT_M = 30;
/** Tiles whose atlas is kept in memory (the nearest ones); the others are rebuilt when the hero returns. */
const KEEP_ATLASES = 6;
/** A tile's tag atlas is built within this distance (m) of the focus and dropped beyond TAG_KEEP_M, so it never churns at the edge. */
const TAG_BUILD_M = 700, TAG_KEEP_M = 900;
/** CPU milliseconds per frame the atlas builds may take. */
export const BUILD_BUDGET_MS = 1.2;
const FLAT = -Math.PI / 2 + 0.01;

export interface TileSigns { shops?: { boards: ShopBoard[] }; stops?: { stops: BusStop[] }; labels?: { places: PlaceLabel[] } }
export interface SignageTile extends TileSigns { id: TileId; height: Float32Array; stepOffset(x: number, z: number): number }

interface Riser { mesh: THREE.InstancedMesh; i: number; t: number; foot: THREE.Matrix4; lift: THREE.Matrix4; settled: THREE.Matrix4; at: THREE.Vector3 }
/** `ready`: its shader program is linked (parallel compile); a pool is drawn once it is, so no frame waits on the link. */
interface Pool { mesh: THREE.InstancedMesh; mat: SignMaterial; count: number; ready?: boolean }
interface StopInst { x: number; z: number; rotY: number; foot: THREE.Matrix4; i: number; mesh: THREE.InstancedMesh; rising: boolean }
interface TileState {
  id: TileId; origin: { x: number; z: number }; data: SignageTile;
  near: boolean; builder?: AtlasBuilder; atlas?: TextAtlas; pools: Pool[]; stopPool?: Pool; stops: StopInst[];
  tagBuilder?: AtlasBuilder; tagAtlas?: TextAtlas; tagPool?: Pool; tagYaw: number;
  /** Frame number this tile was last near (the eviction order). */
  lastNear: number; built: boolean;
}

export interface SignageStats {
  tiles: number; boards: number; stops: number; tags: number; atlases: number; atlasBytes: number;
  drawCalls: number; builds: number; buildMs: number; frameMsAvg: number; frameMsMax: number; rising: number;
}

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The distance (m) from a point to a tile's square. */
function distToTile(origin: { x: number; z: number }, x: number, z: number): number {
  const dx = Math.max(origin.x - x, 0, x - (origin.x + TILE_SIZE_M)), dz = Math.max(origin.z - z, 0, z - (origin.z + TILE_SIZE_M));
  return Math.hypot(dx, dz);
}

export class Signage {
  private tiles = new Map<TileId, TileState>();
  private risers = new Set<Riser>();
  private time = 0;
  private frame = 0;
  private focus = new THREE.Vector3(NaN, 0, NaN);
  private boardGeo = boardGeometry();
  private stopGeo = stopGeometry();
  private turnedFor = new THREE.Vector2(NaN, NaN);
  private builds = 0;
  private buildMs = 0;
  private frameAvg = 0;
  private frameMax = 0;
  private frameMaxAt = 0;

  constructor(private scene: THREE.Scene, private paper: PaperTextures, private camera: THREE.Camera) {}
  /** Links the shader programs of an object in the background, so a pool is not drawn before its program is ready. */
  precompile?: (o: THREE.Object3D) => Promise<void>;

  /** A full-detail tile arrived: its printed words wait until the hero is near (boards) or the lens is high (tags). */
  addTile(tile: SignageTile): void {
    if (this.tiles.has(tile.id) || (!tile.shops && !tile.stops && !tile.labels)) return;
    this.tiles.set(tile.id, { id: tile.id, origin: tileOrigin(tile.id), data: tile, near: false, pools: [], stops: [], tagYaw: 0, lastNear: -1, built: false });
  }

  removeTile(id: TileId): void {
    const t = this.tiles.get(id); if (!t) return;
    this.drop(t);
    this.tiles.delete(id);
  }

  private drop(t: TileState, keepTags = false): void {
    for (const p of [...t.pools, t.stopPool, keepTags ? undefined : t.tagPool]) if (p) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mat.dispose(); for (const r of this.risers) if (r.mesh === p.mesh) this.risers.delete(r); }
    t.pools = []; t.stopPool = undefined; t.stops = [];
    t.atlas?.dispose(); t.atlas = undefined; t.builder = undefined; t.built = false;
    if (keepTags) return;
    t.tagPool = undefined;
    t.tagAtlas?.dispose(); t.tagAtlas = undefined; t.tagBuilder = undefined;
  }

  /** Everything flat, then rising again from the nearest: the capture hook's restart(). */
  restart(focus: THREE.Vector3): void {
    this.focus.copy(focus); this.time = 0; this.risers.clear();
    for (const t of this.tiles.values()) if (t.built) { this.arm(t, true); }
  }

  /** Meshes (pools) exist once the atlas is ready; start the rise of the signs near the focus. */
  private arm(t: TileState, rise: boolean): void {
    for (const p of t.pools) this.armPool(p, rise);
    if (t.stopPool) this.armPool(t.stopPool, rise);
    for (const s of t.stops) s.rising = false;
  }

  private armPool(p: Pool, rise: boolean): void {
    const mesh = p.mesh, meta = mesh.userData.sign as { foots: THREE.Matrix4[]; lifts: THREE.Matrix4[]; ats: THREE.Vector3[]; phase: number[] };
    for (const r of this.risers) if (r.mesh === mesh) this.risers.delete(r);
    for (let i = 0; i < meta.foots.length; i++) {
      const settled = new THREE.Matrix4().multiplyMatrices(meta.foots[i]!, meta.lifts[i]!);
      mesh.setMatrixAt(i, settled);
      if (!rise || !Number.isFinite(this.focus.x)) continue;
      const d = Math.hypot(meta.ats[i]!.x - this.focus.x, meta.ats[i]!.z - this.focus.z);
      if (d > RISE_RADIUS_M) continue;
      const r: Riser = { mesh, i, t: -riseDelay(d, meta.phase[i]!), foot: meta.foots[i]!, lift: meta.lifts[i]!, settled, at: meta.ats[i]! };
      this.risers.add(r);
      this.pose(r, 0);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private pose(r: Riser, p: number): void {
    _r.makeRotationX(FLAT * (1 - Math.min(1.4, Math.max(0, p))));
    _m.copy(r.foot).multiply(_r).multiply(r.lift);
    r.mesh.setMatrixAt(r.i, _m); r.mesh.instanceMatrix.needsUpdate = true;
  }

  // ---- building a tile's meshes ---------------------------------------------------------------------------------------

  private items(t: TileState): AtlasItem[] {
    const items: AtlasItem[] = [];
    for (const b of t.data.shops?.boards ?? []) items.push(boardItem(b));
    for (const s of t.data.stops?.stops ?? []) items.push(stopItem(s.id, s.refs));
    return items;
  }

  private tagItems(t: TileState): AtlasItem[] {
    return (t.data.labels?.places ?? []).map((p) => boardItem(this.tagBoard(p), 1));
  }

  /** A tag as a board in board metres: wide enough for its longest line at the rank's size, tall for one or two lines. */
  private tagBoard(p: PlaceLabel): { id: string; w: number; h: number; name?: string; nameNe?: string } {
    const lines = linesOf(p);
    return { id: `tag:${p.id}`, w: TAG_WIDTH_M[p.rank] / TAG_SCALE, h: lines.length > 1 ? 1.0 : 0.66, ...(p.name ? { name: p.name } : {}), ...(p.nameNe ? { nameNe: p.nameNe } : {}) };
  }

  private instancedGeometry(base: THREE.BufferGeometry, n: number): { geo: THREE.BufferGeometry; rect: THREE.InstancedBufferAttribute; dim: THREE.InstancedBufferAttribute } {
    const geo = base.clone();
    const rect = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), dim = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    geo.setAttribute('aRect', rect); geo.setAttribute('aDim', dim);
    return { geo, rect, dim };
  }

  private yawMatrix(x: number, y: number, z: number, rotY: number, out: THREE.Matrix4): THREE.Matrix4 {
    _q.setFromAxisAngle(UP, rotY); _p.set(x, y, z); _s.set(1, 1, 1);
    return out.compose(_p, _q, _s);
  }

  private buildMeshes(t: TileState, atlas: TextAtlas): void {
    const o = t.origin;
    const boards = t.data.shops?.boards ?? [];
    for (let c = 0; c < BOARD_COLOURS; c++) {
      const list = boards.filter((b) => b.colour === c && atlas.rects.has(b.id));
      if (!list.length) continue;
      const { geo, rect, dim } = this.instancedGeometry(this.boardGeo, list.length);
      const mat = signMaterial('board', this.paper, atlas, BOARD_INKS[c]!);
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      const foots: THREE.Matrix4[] = [], lifts: THREE.Matrix4[] = [], ats: THREE.Vector3[] = [], phase: number[] = [];
      list.forEach((b, i) => {
        const r = atlas.rects.get(b.id)!;
        rect.setXYZW(i, r[0], r[1], r[2], r[3]); dim.setXY(i, b.w, b.h);
        foots.push(this.yawMatrix(o.x + b.x, b.y, o.z + b.z, b.rotY, new THREE.Matrix4()));
        lifts.push(new THREE.Matrix4().makeTranslation(0, BOARD_BOTTOM_M, 0).multiply(new THREE.Matrix4().makeScale(b.w, b.h, 1)));
        ats.push(new THREE.Vector3(o.x + b.x, b.y, o.z + b.z)); phase.push(((i * 0.618) % 1));
      });
      mesh.userData.sign = { foots, lifts, ats, phase };
      this.finishMesh(mesh, mat, true, list.length, t.pools);
    }
    const stops = (t.data.stops?.stops ?? []).filter((s) => atlas.rects.has(`stop:${s.id}`));
    if (stops.length) {
      const { geo, rect, dim } = this.instancedGeometry(this.stopGeo, stops.length);
      const mat = signMaterial('stop', this.paper, atlas, STOP_INKS);
      const mesh = new THREE.InstancedMesh(geo, mat, stops.length);
      const foots: THREE.Matrix4[] = [], lifts: THREE.Matrix4[] = [], ats: THREE.Vector3[] = [], phase: number[] = [];
      stops.forEach((s, i) => {
        const r = atlas.rects.get(`stop:${s.id}`)!;
        rect.setXYZW(i, r[0], r[1], r[2], r[3]); dim.setXY(i, DISC_M, DISC_M);
        const foot = this.yawMatrix(o.x + s.x, s.y, o.z + s.z, s.rotY, new THREE.Matrix4());
        foots.push(foot); lifts.push(new THREE.Matrix4()); ats.push(new THREE.Vector3(o.x + s.x, s.y, o.z + s.z)); phase.push((i * 0.618) % 1);
        t.stops.push({ x: o.x + s.x, z: o.z + s.z, rotY: s.rotY, foot, i, mesh, rising: false });
      });
      mesh.userData.sign = { foots, lifts, ats, phase };
      t.stopPool = this.finishMesh(mesh, mat, true, stops.length, undefined);
    }
    t.built = true; t.atlas = atlas;
    this.arm(t, true);
    this.turnedFor.set(NaN, NaN);
  }

  private finishMesh(mesh: THREE.InstancedMesh, mat: SignMaterial, cast: boolean, count: number, into?: Pool[]): Pool {
    mesh.count = count; mesh.castShadow = cast; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
    const pool: Pool = { mesh, mat, count, ready: !this.precompile };
    mesh.visible = false;
    if (this.precompile) void this.precompile(mesh).then(() => { pool.ready = true; });
    into?.push(pool);
    return pool;
  }

  private buildTags(t: TileState, atlas: TextAtlas): void {
    const places = (t.data.labels?.places ?? []).filter((p) => atlas.rects.has(`tag:${p.id}`));
    if (!places.length) return;
    const { geo, rect, dim } = this.instancedGeometry(this.boardGeo, places.length);
    const mat = signMaterial('tag', this.paper, atlas, TAG_INKS);
    const mesh = new THREE.InstancedMesh(geo, mat, places.length);
    places.forEach((p, i) => {
      const b = this.tagBoard(p), r = atlas.rects.get(b.id)!;
      rect.setXYZW(i, r[0], r[1], r[2], r[3]); dim.setXY(i, b.w * TAG_SCALE, b.h * TAG_SCALE);
    });
    mesh.userData.places = places;
    t.tagPool = this.finishMesh(mesh, mat, false, places.length, undefined);
    mesh.visible = false; mesh.renderOrder = 2;
    t.tagAtlas = atlas;
    this.placeTags(t, this.tagYawNow());
  }

  private tagYawNow(): number { return Math.atan2(this.camera.position.x - (Number.isFinite(this.focus.x) ? this.focus.x : 0), this.camera.position.z - (Number.isFinite(this.focus.z) ? this.focus.z : 0)); }

  private placeTags(t: TileState, yaw: number): void {
    const pool = t.tagPool; if (!pool) return;
    const places = pool.mesh.userData.places as PlaceLabel[];
    const tilt = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    places.forEach((p, i) => {
      const b = this.tagBoard(p);
      const y = heightAt(t.data.height, p.x, p.z) - BASE_ELEVATION_M + t.data.stepOffset(p.x, p.z) + TAG_LIFT_M;
      this.yawMatrix(t.origin.x + p.x, y, t.origin.z + p.z, yaw, _m).multiply(tilt);
      _m.multiply(_r.makeTranslation(0, -b.h * TAG_SCALE / 2, 0)).multiply(_s2.makeScale(b.w * TAG_SCALE, b.h * TAG_SCALE, 3));
      pool.mesh.setMatrixAt(i, _m);
    });
    pool.mesh.instanceMatrix.needsUpdate = true;
    t.tagYaw = yaw;
  }

  // ---- the frame ------------------------------------------------------------------------------------------------------------

  update(dt: number, focus: THREE.Vector3): void {
    const t0 = performance.now();
    this.frame++; this.time += dt;
    this.focus.copy(focus);
    const cam = this.camera.position;
    const dist = Math.hypot(cam.x - focus.x, cam.y - focus.y, cam.z - focus.z);

    // which tiles are near: their boards are drawn, their atlas is built
    for (const t of this.tiles.values()) {
      const d = distToTile(t.origin, focus.x, focus.z);
      const was = t.near;
      t.near = d <= NEAR_M || (was && d <= NEAR_M + NEAR_HYSTERESIS_M);
      if (t.near) { t.lastNear = this.frame; if (!t.built && !t.builder && this.items(t).length) { t.builder = new AtlasBuilder(this.items(t)); } }
      for (const p of [...t.pools, t.stopPool]) if (p) p.mesh.visible = t.near && t.built && p.ready !== false;
      // the tags of a tile are built once the lens is high enough to show any (the tiles around the focus, nearest first)
      if (!t.tagPool && !t.tagBuilder && dist > 90 && d <= TAG_BUILD_M && (t.data.labels?.places.length ?? 0) > 0) t.tagBuilder = new AtlasBuilder(this.tagItems(t));
    }
    // build in slices, nearest tile first, inside the frame budget
    let budget = BUILD_BUDGET_MS;
    const pending = [...this.tiles.values()].filter((t) => (t.builder && !t.built) || (t.tagBuilder && !t.tagPool)).sort((a, b) => distToTile(a.origin, focus.x, focus.z) - distToTile(b.origin, focus.x, focus.z));
    for (const t of pending) {
      if (budget <= 0) break;
      const s = performance.now();
      if (t.builder && !t.built) {
        if (t.builder.step(budget)) { this.builds++; this.buildMs += performance.now() - s; this.buildMeshes(t, t.builder.atlas!); t.builder = undefined; }
        else this.buildMs += performance.now() - s;
      } else if (t.tagBuilder && !t.tagPool) {
        if (t.tagBuilder.step(budget)) { this.builds++; this.buildMeshes_tags(t); }
        this.buildMs += performance.now() - s;
      }
      budget -= performance.now() - s;
    }

    // the signs that are rising
    for (const r of [...this.risers]) {
      r.t += dt;
      if (r.t >= SETTLE_S) { r.mesh.setMatrixAt(r.i, r.settled); r.mesh.instanceMatrix.needsUpdate = true; this.risers.delete(r); continue; }
      this.pose(r, riseCurve(r.t));
    }

    // the stops' discs turn to the lens, and the tags to the camera's heading, only when the camera has moved
    if (Math.hypot(cam.x - this.turnedFor.x, cam.z - this.turnedFor.y) > 0.05 || !Number.isFinite(this.turnedFor.x)) {
      this.turnedFor.set(cam.x, cam.z);
      for (const t of this.tiles.values()) {
        if (!t.near) continue;
        for (const s of t.stops) {
          if (this.risers.size && [...this.risers].some((r) => r.mesh === s.mesh && r.i === s.i)) continue;
          const yaw = discYaw(s.rotY, Math.atan2(cam.x - s.x, cam.z - s.z));
          this.yawMatrix(s.x, s.foot.elements[13]!, s.z, yaw, _m);
          s.mesh.setMatrixAt(s.i, _m); s.mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
    const yaw = this.tagYawNow();
    for (const t of this.tiles.values()) {
      const pool = t.tagPool; if (!pool) continue;
      const places = pool.mesh.userData.places as PlaceLabel[];
      // one opacity per tile: the nearest rank in it decides (tags of one tile fade together)
      let o = 0; for (const p of places) o = Math.max(o, tagOpacity(dist, p.rank));
      pool.mat.signUniforms.uFade.value = o;
      pool.mat.transparent = o < 0.999;
      pool.mesh.visible = o > 0.01 && pool.ready !== false;
      if (pool.mesh.visible && Math.abs(Math.atan2(Math.sin(yaw - t.tagYaw), Math.cos(yaw - t.tagYaw))) > 0.01) this.placeTags(t, yaw);
    }

    // keep the board atlases of the nearest tiles; let the rest go (the small tag atlases are kept while the tile is within reach of a high lens)
    const kept = [...this.tiles.values()].filter((t) => t.atlas);
    if (kept.length > KEEP_ATLASES) {
      kept.sort((a, b) => b.lastNear - a.lastNear);
      for (const t of kept.slice(KEEP_ATLASES)) if (!t.near) this.drop(t, true);
    }
    for (const t of this.tiles.values()) {
      if (t.tagPool && distToTile(t.origin, focus.x, focus.z) > TAG_KEEP_M) { this.drop(t); }
    }

    const ms = performance.now() - t0;
    this.frameAvg += (ms - this.frameAvg) * 0.05;
    if (ms > this.frameMax || this.frame - this.frameMaxAt > 600) { this.frameMax = ms; this.frameMaxAt = this.frame; }
  }

  private buildMeshes_tags(t: TileState): void {
    const atlas = t.tagBuilder!.atlas!; t.tagBuilder = undefined;
    this.buildTags(t, atlas);
  }

  /** Build every near tile's atlas to the end now (the capture hook's frames wait for the print, not for the budget). */
  settle(focus: THREE.Vector3, tagsToo = false): void {
    this.focus.copy(focus);
    for (const t of this.tiles.values()) {
      const d = distToTile(t.origin, focus.x, focus.z);
      if (d <= NEAR_M && !t.built && this.items(t).length) {
        const b = t.builder ?? new AtlasBuilder(this.items(t));
        while (!b.step(1e6)) { /* until done */ }
        t.builder = undefined; this.builds++; this.buildMeshes(t, b.atlas!);
      }
      if (tagsToo && !t.tagPool && (t.data.labels?.places.length ?? 0) > 0) {
        const b = new AtlasBuilder(this.tagItems(t));
        while (!b.step(1e6)) { /* until done */ }
        this.builds++; this.buildTags(t, b.atlas!);
      }
    }
  }

  stats(): SignageStats {
    let boards = 0, stops = 0, tags = 0, atlases = 0, bytes = 0, calls = 0;
    for (const t of this.tiles.values()) {
      for (const p of t.pools) { boards += p.count; if (p.mesh.visible) calls++; }
      if (t.stopPool) { stops += t.stopPool.count; if (t.stopPool.mesh.visible) calls++; }
      if (t.tagPool) { tags += t.tagPool.count; if (t.tagPool.mesh.visible) calls++; }
      if (t.atlas) { atlases++; bytes += t.atlas.bytes; }
      if (t.tagAtlas) { atlases++; bytes += t.tagAtlas.bytes; }
    }
    return { tiles: this.tiles.size, boards, stops, tags, atlases, atlasBytes: bytes, drawCalls: calls, builds: this.builds, buildMs: Math.round(this.buildMs * 10) / 10, frameMsAvg: Math.round(this.frameAvg * 1000) / 1000, frameMsMax: Math.round(this.frameMax * 100) / 100, rising: this.risers.size };
  }
}

const _s2 = new THREE.Matrix4();
export { BOARD_DEPTH_M, STOP };
