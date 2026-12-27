import * as THREE from 'three';
import { heightAt, inGrid, parseTileId, tileId, tileIndexAt, tileOrigin, TILE_SIZE_M, type TileId } from '@ktm/geo';
import { armFold, armRise, armStanding, type BuildingPaper } from '../paper/index.ts';
import { tileGesture } from '../paper/buildings/gesture.ts';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import type { WalkWorld } from '../physics/walker.ts';
import type { TileProps } from './PropsGate.ts';
import { desiredTiles } from './rings.ts';
import { RETRY_LATER_MS } from './tileFetch.ts';
import type { Lod, LoadedTile, TileLoader } from './TileLoader.ts';

const MAX_CONCURRENT = 4;
/** The first view's tiles are fetched wider: their files are most of what the loading screen waits for. */
const MAX_CONCURRENT_START = 8;
/** Tiles beyond the first view that are fetched and built at once while the loading screen's start set is in force. */
const REST_CONCURRENT = 2;
/** How long after the loading screen goes the rest of the ring is let in gently, ms. */
const REST_GENTLE_MS = 20_000;

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  group.removeFromParent();
}

/** Metres between the smooth surface and the printed step top under (x, z) in a tile (0 where it is not a hill). */
function stepOffset(tile: LoadedTile, worldX: number, worldZ: number): number {
  const o = tileOrigin(tile.id);
  return tile.page.stepOffset(worldX - o.x, worldZ - o.z);
}

/**
 * Seconds a tile's rise starts after the nearest one: tiles farther from the hero than the one he stands in come in
 * a little later, so the flat-stack order (nearest first) holds across the whole ring and not only inside one tile.
 */
export function tileRiseBase(distM: number): number {
  return Math.min(0.5, Math.max(0, (distM - TILE_SIZE_M / 2) / 1600));
}

/** A tile's grid index as one number, so the per-vertex height lookups never build an id string. */
const indexKey = (i: number, j: number) => j * 1024 + i;

export class TileStreamer {
  private tiles = new Map<TileId, LoadedTile>();
  /** The same tiles by grid index (heightAt runs per vertex when the airfield and the paper are laid: no strings there). */
  private byIndex = new Map<number, LoadedTile>();
  /** Tiles that have been unloaded and are still folding flat; they leave the scene once the last building has landed. */
  private folding: { tile: LoadedTile; endsAt: number }[] = [];
  /** Tiles being fetched and built, by id and detail, so two reconciliations never load the same one twice. */
  private loading = new Map<string, Promise<void>>();
  /** The rings the latest reconciliation asked for: a tile that arrives after the camera moved on is dropped. */
  private want = new Map<TileId, Lod>();
  private wantKey = '';
  /** When the tiles that did not come are asked for again (`performance.now`, ms); 0 while none waits. */
  private retryAt = 0;
  private centerP: Promise<void> = Promise.resolve();
  private previewP: Promise<void> = Promise.resolve();
  private at = { i: 0, j: 0 };
  /**
   * Draw each full-detail tile from its LOD-1 variant first, when it has one: the ring is there for the first frame, the
   * full tiles stream in after it (nearest first) and replace their previews, rising. A test or capture run leaves this off.
   */
  previews = false;
  /** With `previews` on: false draws only the tile under the view from its variant (the first frame's), not the ring's tiles; their full files come straight away. */
  previewRing = true;
  /**
   * While true (the loading screen is up) a tile stands at once when it arrives: its buildings do not rise and the sound engine hears no flap,
   * so what the first view shows is already up when the screen goes.
   */
  standing = false;
  /** The tiles the first view shows (`startSet.ts`): they are fetched together, and before the rest of the ring. */
  private startIds?: ReadonlySet<TileId>;
  /** The rest of the ring (outside the start set) starts only once this settles: the loading screen's bytes and threads are for the first view. */
  private restGate: Promise<void> = Promise.resolve();
  holdRest(until: Promise<void>): void { this.restGate = until; }
  private restBusy = 0;
  private restSince = 0;
  private restWaiting: (() => void)[] = [];
  /** For the first seconds after the loading screen goes the rest of the ring is let in two tiles at a time; after that it is paced as any ring is. */
  private async restTurn(): Promise<boolean> {
    const now = performance.now();
    this.restSince ||= now;
    if (now - this.restSince > REST_GENTLE_MS) return false;
    if (this.restBusy >= REST_CONCURRENT) await new Promise<void>((r) => this.restWaiting.push(r));
    this.restBusy++;
    return true;
  }
  private restDone(): void { this.restBusy--; this.restWaiting.shift()?.(); }
  private gate: Promise<void> = Promise.resolve();
  /** Tiles other than the one a caller waits for start fetching only once `until` settles (the first frame goes out on the nearest tile's bytes alone). */
  hold(until: Promise<void>): void { this.gate = until; }
  private allP: Promise<void> = Promise.resolve();
  private focus = new THREE.Vector3();
  private level = 0;
  /** Links the shader programs of an object in the background (the renderer's parallel compile), so its first frame waits on nothing. */
  precompile?: (o: THREE.Object3D) => Promise<void>;
  /** A tile's group has been put in the scene complete, and is about to leave it: where its matrices are frozen and its bounds culled (render/). */
  onPlace?: (group: THREE.Group) => void;
  onRemove?: (group: THREE.Group) => void;
  /** Called as a tile of buildings starts to rise or fold (the sound engine's flaps); a gesture is one tile, not one building. */
  onGesture?: (g: { key: string; up: boolean; x: number; z: number; size: number; delay: number }) => void;

  /** Tiles that hold a landmark: kept as bare ground past the rings (`LANDMARK_RING`). */
  landmarks: ReadonlySet<TileId> = new Set();

  constructor(private scene: THREE.Scene, private physics: Pick<PhysicsHost, 'addTile' | 'removeTile'>, private walk: WalkWorld, private props: TileProps, private loader: TileLoader, private buildings?: BuildingPaper) {}

  /**
   * Reconcile loaded tiles with desiredTiles(tileIndexAt(pos), level). awaitCenter=true resolves when the lod-0 ring is
   * in; 'nearest', when the tile under the view is in at full detail; 'preview', when it is in drawn from its LOD-1 variant
   * (with `previews` on and a variant published; otherwise at full detail, as 'nearest'). `level` (rings.ts) thins the rings for a far camera; omitted, the last one holds. A call whose rings are those
   * of the last one does nothing; one whose rings changed starts at once, even while earlier tiles are still loading
   * (a free camera moves faster than tiles arrive), and what is no longer wanted is skipped or dropped on arrival.
   */
  async update(pos: THREE.Vector3, awaitCenter: boolean | 'nearest' | 'preview' = false, level = this.level): Promise<void> {
    if (this.retryAt && performance.now() >= this.retryAt && !this.busy) this.retry(); // a player who stands still gets them too
    this.focus.copy(pos);
    this.level = level;
    const c = tileIndexAt(pos.x, pos.z);
    this.at = c;
    const key = `${c.i},${c.j},${level}`;
    if (key !== this.wantKey) {
      this.wantKey = key;
      const { center, all, preview } = this.reconcile(c, awaitCenter === 'preview' ? 'preview' : awaitCenter === 'nearest' ? 'nearest' : 'all');
      this.centerP = center; this.allP = all; this.previewP = preview;
    }
    return awaitCenter === 'preview' ? this.previewP : awaitCenter === 'nearest' ? this.nearest() : awaitCenter ? this.centerP : this.allP;
  }

  /** Ask again for the tiles that did not come, at the next `update` (the network is back, or the wait is over). */
  retry(): void { if (this.retryAt) { this.retryAt = 0; this.wantKey = ''; } }

  /** The tile under the view at full detail (a preview there is replaced as it lands); settled at once when it is not wanted or already in. */
  private nearest(): Promise<void> {
    const c = this.at, here = inGrid(c.i, c.j) ? tileId(c.i, c.j) : undefined;
    return here && this.want.get(here) === 0 && this.tiles.get(here)?.lod !== 0 ? this.fetchTile(here, 0) : Promise.resolve();
  }

  /** Settles when the tile is in at full detail (at once when it is, or is not wanted that way): what a preview's owner waits on before it needs the tile's props, nav or physics. */
  whenFull(id: TileId): Promise<void> {
    // behind `hold()` like the rest of the ring: the full tile (the heaviest file of the start) does not take the connections from the first frame's late code
    return this.gate.then(() => (this.want.get(id) === 0 && this.tiles.get(id)?.lod !== 0 ? this.fetchTile(id, 0) : undefined));
  }

  /** Name the tiles the first view shows: from now on they come first and in parallel (`whenStartSet`). */
  startSet(ids: ReadonlySet<TileId>): void { this.startIds = ids; }

  /**
   * Settles when every tile of the start set is in at the detail the ring wants (a preview does not count: its full tile is the one that
   * stands). The tiles start at once, all of them together, once the first frame has let the ring go (`hold`).
   */
  async whenStartSet(): Promise<void> {
    await this.gate;
    const ids = this.startIds ? [...this.startIds] : [];
    await Promise.all(ids.map((id) => {
      const lod = this.want.get(id);
      const here = this.tiles.get(id);
      if (lod === undefined || (here && !here.preview && here.lod === lod)) return undefined;
      return this.fetchTile(id, lod);
    }));
  }

  /** True while tiles are still being fetched or built. */
  get busy(): boolean { return this.loading.size > 0; }

  private fetchTile(id: TileId, lod: Lod, preview = false): Promise<void> {
    const key = `${id}:${lod}${preview ? 'p' : ''}`;
    let p = this.loading.get(key);
    if (!p) {
      p = (async () => {
        try {
          const tile = await this.loader.load(id, lod, preview, () => this.want.get(id) === lod);
          if (!tile) return;
          await this.precompile?.(tile.group); // its shader programs are linked in the background before it is shown
          const here = this.tiles.get(id);
          // a preview lands only while nothing is there; the full tile that follows takes a preview's place at once,
          // and so does the second print of a tile whose road rule was late
          if (this.want.get(id) !== lod || (here && !here.roadLate && !(here.preview && !tile.preview))) { this.finish(tile); return; }
          if (here) this.unload(id, false);
          const standing = this.standing;
          if (here?.roadLate) this.standing = true; // it takes the place of the same tile: its buildings do not rise again
          this.add(tile);
          this.standing = standing;
        } catch (e) {
          if (this.want.get(id) === lod) { this.retryAt ||= performance.now() + RETRY_LATER_MS * (1 + Math.random()); console.warn(`tile ${id} lod ${lod}:`, e); }
        } finally { this.loading.delete(key); }
      })();
      this.loading.set(key, p);
    }
    return p;
  }

  /**
   * Starts one reconciliation; `center` settles when the lod-0 ring is in, `all` when every ring is, `preview` when the
   * tile under the view has something to draw. `mode` 'nearest' or 'preview': that tile goes first and the rest of the
   * ring starts once it has landed, so its fetch and its build have the whole thread. With `previews` on, the ring's
   * variants come next (nearest first), then the full tiles (nearest first), each replacing its variant.
   */
  private reconcile(c: { i: number; j: number }, mode: 'all' | 'nearest' | 'preview'): { center: Promise<void>; all: Promise<void>; preview: Promise<void> } {
    const want = desiredTiles(c, this.level, this.landmarks);
    this.want = want;
    // a tile that leaves the ring folds away; one that only changes detail (its replacement shows the same buildings) goes at once.
    // A preview stands in for a full tile, so it stays while the ring wants that tile at full detail.
    for (const [id, tile] of this.tiles) if (tile.preview ? want.get(id) !== 0 : want.get(id) !== tile.lod) this.unload(id, !want.has(id));

    const dist = (id: TileId) => { const t = parseTileId(id); return Math.max(Math.abs(t.i - c.i), Math.abs(t.j - c.j)); };
    // what the first view shows comes before the rest of the ring, each nearest first
    const rank = (id: TileId) => (this.startIds?.has(id) ? 0 : 1000) + dist(id);
    const queue = [...want].filter(([id, lod]) => { const t = this.tiles.get(id); return !t || (t.preview && lod === 0); }).sort((a, b) => rank(a[0]) - rank(b[0]));

    type Item = [TileId, Lod, boolean];
    const run = async (items: Item[]) => {
      let next = 0;
      const worker = async () => {
        while (next < items.length) {
          const [id, lod, preview] = items[next++]!;
          await this.gate; // held back until the first frame is up (hold())
          if (this.startIds && !this.startIds.has(id)) await this.restGate; // and what the first view does not show, until the loading screen has gone
          if (this.want.get(id) !== lod) continue; // the camera has moved on
          if (preview && this.tiles.has(id)) continue; // its full tile came first
          const there = this.tiles.get(id);
          if (there && there.lod === lod && !(there.preview && !preview)) continue; // an earlier reconciliation's load landed it while this one's queue waited
          // what the first view does not show comes two at a time: a Walk or a Drive asked for in the first seconds is not queued behind a hundred tiles' builds
          const rest = this.startIds !== undefined && !this.startIds.has(id);
          const turn = rest && (await this.restTurn());
          try { await this.fetchTile(id, lod, preview); } finally { if (turn) this.restDone(); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(this.startIds ? MAX_CONCURRENT_START : MAX_CONCURRENT, items.length) }, worker));
    };
    const here = inGrid(c.i, c.j) ? tileId(c.i, c.j) : undefined;
    const canPreview = (id: TileId) => this.previews && this.loader.hasVariant(id) && !this.tiles.has(id) && (this.previewRing || id === here);
    // The tile under the view alone: when the caller waits for it (a first frame, a hand-off to Walk) it goes first and
    // the rest of the ring starts once it has landed.
    const wantsHere = here !== undefined && queue.some(([id, lod]) => id === here && lod === 0);
    const leadIsPreview = mode === 'preview' && wantsHere && canPreview(here!);
    const lead = mode !== 'all' && wantsHere ? this.fetchTile(here!, 0, leadIsPreview) : undefined;
    const lod0 = queue.filter(([, lod]) => lod === 0);
    const previews: Item[] = lod0.filter(([id]) => canPreview(id) && !(leadIsPreview && id === here)).map(([id]) => [id, 0, true]);
    const fulls: Item[] = lod0.filter(([id]) => !(lead && !leadIsPreview && id === here)).map(([id]) => [id, 0, false]);
    const center = (async () => { await lead; await run(previews); await run(fulls); })();
    const all = center.then(() => run(queue.filter(([, lod]) => lod !== 0).map(([id, lod]): Item => [id, lod, false])));
    return { center, all, preview: lead ?? Promise.resolve() };
  }

  private now(): number { return this.buildings?.rise.time.value ?? 0; }

  private armTile(tile: LoadedTile): void {
    if (!tile.built || !this.buildings) return;
    const o = tileOrigin(tile.id);
    const d = Math.hypot(o.x + TILE_SIZE_M / 2 - this.focus.x, o.z + TILE_SIZE_M / 2 - this.focus.z);
    const base = tileRiseBase(d);
    if (this.standing) { armStanding(tile.built); this.buildings.active.add(tile.built); return; }
    armRise(tile.built, this.focus.x, this.focus.z, this.now(), base);
    this.buildings.active.add(tile.built);
    this.announce(tile, true, base);
  }

  /** Tell the sound engine a tile has started to rise or fold: one gesture, at the building that moves first. */
  private announce(tile: LoadedTile, up: boolean, delay: number): void {
    if (!this.onGesture || !tile.built) return;
    const g = tileGesture(tile.built, up);
    if (g) this.onGesture({ key: `${tile.id}|${up ? 'up' : 'down'}`, up, delay, ...g });
  }

  /** Called when a tile stands at the detail the ring wants (not for a preview, which a full tile replaces): the loading screen counts it in. */
  onTileIn?: (tile: LoadedTile) => void;

  private add(tile: LoadedTile): void {
    // a tile that is still folding away under the same id leaves the scene before its replacement stands up
    this.folding = this.folding.filter((f) => { if (f.tile.id !== tile.id) return true; this.finish(f.tile); return false; });
    this.tiles.set(tile.id, tile);
    if (!tile.preview) this.onTileIn?.(tile);
    { const t = parseTileId(tile.id); this.byIndex.set(indexKey(t.i, t.j), tile); }
    this.scene.add(tile.group);
    this.onPlace?.(tile.group);
    void tile.roadLate?.then((came) => { if (came && this.tiles.get(tile.id) === tile) void this.fetchTile(tile.id, tile.lod); });
    if (tile.lod === 0) {
      const t0 = performance.now();
      this.physics.addTile(tile); const t1 = performance.now();
      if (tile.walls) this.walk.set(tile.id, tile.walls);
      this.props.addTile(tile); const t2 = performance.now();
      this.armTile(tile);
      performance.measure('ktm:tile:physics.addTile', { start: t0, end: t1 });
      performance.measure('ktm:tile:props.addTile', { start: t1, end: t2 });
      performance.measure('ktm:tile:armTile', { start: t2, end: performance.now() });
    }
  }

  private unload(id: TileId, fold: boolean): void {
    const tile = this.tiles.get(id);
    if (!tile) return;
    if (tile.lod === 0) { this.physics.removeTile(id); this.walk.remove(id); this.props.removeTile(id); }
    this.tiles.delete(id);
    { const t = parseTileId(id); this.byIndex.delete(indexKey(t.i, t.j)); }
    // buildings fold flat the way they rose (farthest first); the tile leaves once the last one has landed
    if (fold && tile.built && this.buildings) { this.folding.push({ tile, endsAt: armFold(tile.built, this.now()) }); this.announce(tile, false, 0); }
    else this.finish(tile);
  }

  private finish(tile: LoadedTile): void {
    if (tile.built) this.buildings?.active.delete(tile.built);
    tile.page.dispose();
    this.onRemove?.(tile.group);
    disposeGroup(tile.group);
  }

  /** Once per frame, after the rise clock has advanced: folded tiles leave the scene. */
  tick(): void {
    if (this.folding.length === 0) return;
    const now = this.now();
    this.folding = this.folding.filter((f) => { if (f.endsAt > now) return true; this.finish(f.tile); return false; });
  }

  /**
   * Lay every loaded tile flat again and start the rise over from the rise clock's zero (the capture hook's restart):
   * tiles still folding away leave at once.
   */
  rearm(focus: THREE.Vector3): void {
    this.focus.copy(focus);
    for (const f of this.folding) this.finish(f.tile);
    this.folding = [];
    for (const tile of this.tiles.values()) this.armTile(tile);
  }

  /**
   * How far the printed ground differs from the smooth heightfield at (x, z): the offset that sets a figure's feet on the
   * step top of a contour hill (physics and walking keep the smooth surface). 0 off the hills and where no tile is loaded.
   */
  stepOffsetAt(worldX: number, worldZ: number): number {
    const c = tileIndexAt(worldX, worldZ);
    if (!inGrid(c.i, c.j)) return 0;
    const tile = this.tiles.get(tileId(c.i, c.j));
    return tile ? stepOffset(tile, worldX, worldZ) : 0;
  }

  /** Height of the printed ground at (x, z), over BASE_ELEVATION_M (see `TilePage.groundY`): where a paper animal stands. Undefined where `heightAt` is. */
  printedGroundAt(worldX: number, worldZ: number): number | undefined {
    const c = tileIndexAt(worldX, worldZ);
    const tile = inGrid(c.i, c.j) ? this.byIndex.get(indexKey(c.i, c.j)) : undefined;
    return tile?.page.groundY(worldX - tile.group.position.x, worldZ - tile.group.position.z);
  }

  /** Ground height at (x, z) of a loaded tile; undefined outside the grid (a free camera can look past the valley's edge) and where none is loaded. */
  heightAt(worldX: number, worldZ: number): number | undefined {
    const c = tileIndexAt(worldX, worldZ);
    if (!inGrid(c.i, c.j)) return undefined;
    const tile = this.byIndex.get(indexKey(c.i, c.j));
    if (!tile) return undefined;
    // the tile's group sits at its origin
    return heightAt(tile.height, worldX - tile.group.position.x, worldZ - tile.group.position.z);
  }

  /**
   * The detail a tile is held at under (x, z): 0 full, 1 buildings, 2 terrain; undefined where none is loaded or outside the
   * grid. A preview counts as the full detail it stands in for: the ring still wants that tile at full detail.
   */
  lodAt(worldX: number, worldZ: number): Lod | undefined {
    const c = tileIndexAt(worldX, worldZ);
    const tile = inGrid(c.i, c.j) ? this.byIndex.get(indexKey(c.i, c.j)) : undefined;
    return tile?.preview ? 0 : tile?.lod;
  }

  /** How many loaded tiles touch the circle (x, z, r): a change key for things laid over a place that must be laid again when its ground arrives. */
  countNear(x: number, z: number, r: number): number {
    let n = 0;
    for (const t of this.tiles.values()) {
      const o = t.group.position;
      const dx = Math.max(o.x - x, 0, x - (o.x + TILE_SIZE_M)), dz = Math.max(o.z - z, 0, z - (o.z + TILE_SIZE_M));
      if (dx * dx + dz * dz <= r * r) n++;
    }
    return n;
  }

  loaded(): ReadonlyMap<TileId, LoadedTile> { return this.tiles; }

  /** The id and height grid of every loaded tile that touches the circle (x, z, r): what the airfield's worker lays its sheets on. */
  heightsNear(x: number, z: number, r: number): { id: TileId; height: Float32Array }[] {
    const out: { id: TileId; height: Float32Array }[] = [];
    for (const t of this.tiles.values()) {
      const o = t.group.position;
      const dx = Math.max(o.x - x, 0, x - (o.x + TILE_SIZE_M)), dz = Math.max(o.z - z, 0, z - (o.z + TILE_SIZE_M));
      if (dx * dx + dz * dz <= r * r) out.push({ id: t.id, height: t.height });
    }
    return out;
  }

  /**
   * Settles when every tile within `r` metres of (x, z) that the ring wants at full detail is in: how far a walker may go
   * before the rest of the ring has arrived (its buildings and ground are what he walks into).
   */
  around(x: number, z: number, r: number): Promise<void> {
    const ids = new Set<TileId>();
    for (const dx of [-r, 0, r]) for (const dz of [-r, 0, r]) { const c = tileIndexAt(x + dx, z + dz); if (inGrid(c.i, c.j)) ids.add(tileId(c.i, c.j)); }
    return Promise.all([...ids].filter((id) => this.want.get(id) === 0 && this.tiles.get(id)?.lod !== 0).map((id) => this.fetchTile(id, 0))).then(() => undefined);
  }
}
