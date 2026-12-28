import * as THREE from 'three';
import { heightAt, inGrid, parseTileId, tileId, tileIndexAt, tileOrigin, TILE_SIZE_M, type TileId } from '@ktm/geo';
import { armFold, armRise, armStanding, type BuildingPaper } from '../paper/index.ts';
import { tileGesture } from '../paper/buildings/gesture.ts';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import type { WalkWorld } from '../physics/walker.ts';
import type { TileProps } from './PropsGate.ts';
import { desiredTiles, ringTiles } from './rings.ts';
import { RETRY_LATER_MS } from './tileFetch.ts';
import type { Lod, LoadedTile, TileLoader } from './TileLoader.ts';

const MAX_CONCURRENT = 4;
/** The first view's tiles are fetched wider: their files are most of what the loading screen waits for. */
const MAX_CONCURRENT_START = 8;
/** For the free camera: enough tiles to keep every request in use (`MAX_OPEN`, tileFetch.ts), and few enough that a tile the view turns to does not queue behind many. */
const MAX_CONCURRENT_ROAM = 6;
/** Tiles beyond the first view that are fetched and built at once while the loading screen's start set is in force. */
const REST_CONCURRENT = 2;
/** How long after the loading screen goes the rest of the ring is let in gently, ms. */
const REST_GENTLE_MS = 20_000;
/** How far ahead of a moving view the nearest tile is looked for: this many seconds of its speed, and at most this many metres. */
const AHEAD_S = 0.6, AHEAD_M = TILE_SIZE_M;
/** The lowest and highest ground a tile may have, for the test of whether the view shows it (its heights are not known before it is in), m. */
const LOW_M = -50, HIGH_M = 400;
const _box = new THREE.Box3(), _matrix = new THREE.Matrix4(), _lead = new THREE.Vector3();

/** What a tile of the ring still needs. BARE: nothing is drawn there. FINER: what is drawn has less detail than the ring wants. SPARE: it has more. */
const BARE = 0, FINER = 1, SPARE = 2;
/** One load to start: the tile, its detail, whether it is drawn from its LOD-1 variant first, and whether it is one of the rest (off the screen, or not of the first view). */
interface Item { id: TileId; lod: Lod; preview: boolean; rest: boolean }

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
  private restGate?: Promise<void>;
  holdRest(until: Promise<void>): void {
    this.restGate = until;
    void until.then(() => { this.restSince = performance.now(); this.pump(); });
  }
  /** When the rest of the ring was let go (`performance.now`, ms); 0 while it is held. */
  private restSince = 0;
  /** Loads the queue has started and that are not over: all of them, and those of tiles the first view did not show. */
  private active = 0;
  private restBusy = 0;
  private gate: Promise<void> = Promise.resolve();
  /** Tiles other than the one a caller waits for start fetching only once `until` settles (the first frame goes out on the nearest tile's bytes alone). */
  hold(until: Promise<void>): void {
    this.gate = until; this.held = true;
    void until.then(() => { this.held = false; this.pump(); });
  }
  private held = false;
  private allP: Promise<void> = Promise.resolve();
  private focus = new THREE.Vector3();
  /** Where a moving view is about to be: the queue takes the tile nearest to this point first. */
  private ahead = new THREE.Vector3();
  private focusAt = 0;
  private level = 0;
  /**
   * True while the player looks round with the free camera, after the first view. A tile then stands the moment it arrives, none
   * folds away, the tiles the picture shows come first (`look`), and those that leave the ring stay for a while (`spareTiles`).
   */
  roaming = false;
  /**
   * While `roaming`: tiles that may be held over a full ring's number. The one that left first goes first, off the screen before on it.
   * 0 means that memory is short: then a full tile that serves as a plain one goes as soon as it is off the screen (`look`), and of the
   * tiles set `aside` only those in the picture come back.
   */
  spareTiles = 0;
  /** Tiles that are drawn though the ring no longer has them, the one that left first in front. */
  private kept = new Set<TileId>();
  /** The full tiles that serve as plain ones now (no physics, walls or props), by id: one is whole again at once when the ring wants it so. */
  private plain = new Map<TileId, LoadedTile>();
  /** Tiles held but not drawn: past the last ring step the valley overview is the picture. They stand again at once on the way back. */
  private aside: LoadedTile[] = [];
  /** Loads that ended without a tile, by key: not asked for again before the next reconciliation. */
  private failed = new Set<string>();
  /** Set while the tile under the view is loaded ahead of everything else (`update` with 'nearest' or 'preview'). */
  private lead?: Promise<void>;
  /** Callers that wait for tiles of a ring, each with what it still waits for. */
  private waits: { items: [TileId, Lod][]; done: () => void }[] = [];
  /** What the camera shows, once `look` has been called. */
  private frustum?: THREE.Frustum;
  /** Tiles put in the scene so far: a held picture is drawn again when this changes. */
  landed = 0;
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
    this.follow(pos);
    this.level = level;
    const c = tileIndexAt(pos.x, pos.z);
    this.at = c;
    const key = `${c.i},${c.j},${level},${this.roaming}`;
    if (key !== this.wantKey) {
      this.wantKey = key;
      const { center, all, preview } = this.reconcile(awaitCenter === 'preview' ? 'preview' : awaitCenter === 'nearest' ? 'nearest' : 'all');
      this.centerP = center; this.allP = all; this.previewP = preview;
    }
    return awaitCenter === 'preview' ? this.previewP : awaitCenter === 'nearest' ? this.nearest() : awaitCenter ? this.centerP : this.allP;
  }

  /** Ask again for the tiles that did not come, at the next `update` (the network is back, or the wait is over). */
  retry(): void { if (this.retryAt) { this.retryAt = 0; this.wantKey = ''; } }

  /** Take the view's new place, and from its speed the point it is heading for. */
  private follow(pos: THREE.Vector3): void {
    const now = performance.now(), s = (now - this.focusAt) / 1000;
    if (s <= 0) { this.focus.copy(pos); this.ahead.copy(pos); return; }
    this.focusAt = now;
    const lead = _lead.subVectors(pos, this.focus).setY(0).multiplyScalar(AHEAD_S / s).clampLength(0, AHEAD_M);
    // eased over a quarter of a second or so: a drag comes in jerks
    const was = this.ahead.sub(this.focus);
    this.ahead.lerpVectors(was, lead, Math.min(1, s * 6)).add(pos);
    this.focus.copy(pos);
  }

  /** What the camera shows now: the queue takes those tiles first. Called each frame, after the camera has moved. */
  look(camera: THREE.Camera): void {
    (this.frustum ??= new THREE.Frustum()).setFromProjectionMatrix(_matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (this.roaming && !this.spareTiles) for (const id of this.plain.keys()) if (!this.inView(id)) { this.unload(id, false); this.pump(); }
  }

  private inView(id: TileId): boolean {
    if (!this.frustum) return true;
    const o = tileOrigin(id);
    _box.min.set(o.x, LOW_M, o.z); _box.max.set(o.x + TILE_SIZE_M, HIGH_M, o.z + TILE_SIZE_M);
    return this.frustum.intersectsBox(_box);
  }

  /** True while the view shows a place where the ring wants a tile and none is drawn. A tile that did not come is not waited for: it is asked for again later. */
  get missingInView(): boolean {
    for (const [id, lod] of this.want) if (!this.tiles.has(id) && !this.failed.has(`${id}:${lod}`) && this.inView(id)) return true;
    return false;
  }

  /** The tile under the view; undefined past the edge of the grid. */
  private here(): TileId | undefined { return inGrid(this.at.i, this.at.j) ? tileId(this.at.i, this.at.j) : undefined; }

  /** The tile under the view at full detail (a preview there is replaced as it lands); settled at once when it is not wanted or already in. */
  private nearest(): Promise<void> {
    const here = this.here();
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
      let dropped = false; // the ring did not want it for a moment: the load gave up, and that is no failure
      p = (async () => {
        try {
          const tile = await this.loader.load(id, lod, preview, () => { const wanted = this.want.get(id) === lod; dropped ||= !wanted; return wanted; });
          if (!tile) { if (!dropped) this.failed.add(key); return; }
          await this.precompile?.(tile.group); // its shader programs are linked in the background before it is shown
          const here = this.tiles.get(id);
          // a preview lands only while nothing is there; any other tile takes the place of one with another detail at once,
          // and so does the second print of a tile whose road rule was late
          if (this.want.get(id) !== lod || (here && !here.roadLate && (preview || this.need(id, lod) === undefined))) { this.finish(tile); return; }
          if (here) this.unload(id, false);
          const standing = this.standing;
          if (here?.roadLate) this.standing = true; // it takes the place of the same tile: its buildings do not rise again
          this.add(tile);
          this.standing = standing;
        } catch (e) {
          if (!dropped && this.want.get(id) === lod) { this.failed.add(key); this.retryAt ||= performance.now() + RETRY_LATER_MS * (1 + Math.random()); console.warn(`tile ${id} lod ${lod}:`, e); }
        } finally { this.loading.delete(key); this.settle(); this.pump(); }
      })();
      this.loading.set(key, p);
    }
    return p;
  }

  /** What the tile still needs to stand as the ring wants it; undefined when it does. */
  private need(id: TileId, lod: Lod): typeof BARE | typeof FINER | typeof SPARE | undefined {
    const t = this.tiles.get(id);
    if (!t) return BARE;
    if (t.preview) return lod === 0 ? FINER : SPARE; // it stands in for the full tile
    if (this.plain.has(id)) return SPARE; // the full tile: far more than a plain one needs to hold in memory
    if (t.lod === lod) return undefined;
    return t.lod > lod ? FINER : SPARE;
  }

  /**
   * Starts one reconciliation; `center` settles when the lod-0 ring is in, `all` when every ring is, `preview` when the
   * tile under the view has something to draw. `mode` 'nearest' or 'preview': that tile goes first and the rest of the
   * ring starts once it has landed, so its fetch and its build have the whole thread. What comes next is `next`'s choice.
   *
   * A tile whose detail changes stays drawn until its replacement has landed; only its physics, walls and props follow the ring at once.
   */
  private reconcile(mode: 'all' | 'nearest' | 'preview'): { center: Promise<void>; all: Promise<void>; preview: Promise<void> } {
    const want = desiredTiles(this.at, this.level, this.landmarks);
    this.want = want;
    this.failed.clear(); // a view that moves on asks again
    for (const tile of this.aside.splice(0)) {
      this.show(tile);
      if (this.roaming && !this.spareTiles && !this.inView(tile.id)) this.unload(tile.id, false); // its print is on the GPU; one that loads again sends it when it is seen
    }
    // of tiles that leave together the last to come in are the first to go: those are the farthest, with the least on them
    for (const [id, tile] of [...this.tiles].reverse()) {
      const lod = want.get(id);
      if (lod === undefined && !this.roaming) { this.unload(id, true); continue; } // it folds away
      if (lod === 0) this.makeFull(id); else if (tile.lod === 0) this.makePlain(tile);
      if (lod === undefined) this.kept.add(id); else this.kept.delete(id);
    }
    this.trim();
    if (this.roaming && want.size === 0) for (const [id, tile] of this.tiles) {
      if (!this.spareTiles && this.plain.has(id)) { this.unload(id, false); continue; }
      this.drop(id);
      this.onRemove?.(tile.group);
      this.scene.remove(tile.group);
      this.aside.push(tile);
    }

    // The tile under the view alone: when the caller waits for it (a first frame, a hand-off to Walk) it goes first and
    // the rest of the ring starts once it has landed.
    const here = this.here();
    const lead = mode !== 'all' && here && want.get(here) === 0 && this.need(here, 0) !== undefined ? this.fetchTile(here, 0, mode === 'preview' && this.canPreview(here)) : undefined;
    this.lead = lead;
    void lead?.then(() => { if (this.lead === lead) { this.lead = undefined; this.pump(); } });
    const wait = (items: [TileId, Lod][]) => new Promise<void>((done) => { this.waits.push({ items, done }); });
    const center = wait([...want].filter(([, lod]) => lod === 0)), all = wait([...want]);
    this.settle();
    this.fill();
    return { center, all, preview: lead ?? Promise.resolve() };
  }

  /** Let tiles go until no more are held than a full ring and `spareTiles`. */
  private trim(): void {
    const room = Math.max(ringTiles(), this.want.size) + this.spareTiles;
    while (this.kept.size > 0 && this.want.size + this.kept.size > room) {
      let first: TileId | undefined;
      for (const id of this.kept) { if (!this.inView(id)) { first = id; break; } first ??= id; }
      this.unload(first!, false);
    }
  }

  /** A full tile that the ring wants with less, or not at all, is a plain picture of the same buildings: no physics, walls or props. */
  private makePlain(tile: LoadedTile): void {
    this.leavePlay(tile.id);
    const { nav: _nav, props: _props, propPlan: _plan, walls: _walls, ...rest } = tile;
    this.plain.set(tile.id, tile);
    this.put({ ...rest, lod: 1 });
  }

  /** The other way: the full tile is still here, so it is whole again at once. */
  private makeFull(id: TileId): void {
    const tile = this.plain.get(id);
    if (!tile) return;
    this.plain.delete(id);
    this.put(tile);
    this.enterPlay(tile);
    this.watchRoad(tile); // the rule may have come meanwhile
  }

  private canPreview(id: TileId): boolean {
    return this.previews && !this.tiles.has(id) && this.loader.hasVariant(id) && !this.failed.has(`${id}:0p`) && (this.previewRing || this.roaming || id === this.here());
  }

  /**
   * The load to start now, chosen again each time a place is free, so the queue follows the camera. In play and behind the loading
   * screen: the first view's tiles before the others, the full ring's variants (with `previews` on), its full tiles, and when those are in
   * the outer rings, each nearest first. For the free camera: bare ground in the picture first, then what lacks detail there, then
   * the full tiles there that a lighter one replaces (they hold the most memory), then the same off the screen, each nearest to
   * the view's centre and to where it is heading.
   */
  private next(): Item | undefined {
    let best: Item | undefined, least = Infinity;
    const roam = this.roaming && this.frustum !== undefined;
    const gentle = this.startIds !== undefined && this.restBusy >= REST_CONCURRENT && performance.now() - this.restSince < REST_GENTLE_MS;
    // in play the outer rings wait until the full tiles are in: those are what a walker stands on
    const fulls = !roam && [...this.want].some(([id, lod]) => lod === 0 && this.need(id, 0) !== undefined && !this.failed.has(`${id}:0`));
    for (const [id, lod] of this.want) {
      const need = this.need(id, lod);
      if (need === undefined || (fulls && lod !== 0)) continue;
      const preview = lod === 0 && need === BARE && this.canPreview(id);
      const key = `${id}:${lod}`;
      if (this.loading.has(key) || this.loading.has(`${key}p`) || (!preview && this.failed.has(key))) continue;
      const start = this.startIds?.has(id) ?? true;
      const seen = roam ? this.inView(id) : start;
      if (!start && this.restGate && !this.restSince) continue; // what the first view does not show waits until the loading screen has gone
      if (!seen && gentle) continue; // and comes two at a time then: a Walk or a Drive asked for in the first seconds is not queued behind the whole ring's builds
      let rank: number;
      if (roam) {
        const o = tileOrigin(id);
        rank = ((seen ? 0 : 3) + need) * 1e6 + Math.hypot(o.x + TILE_SIZE_M / 2 - this.ahead.x, o.z + TILE_SIZE_M / 2 - this.ahead.z);
      } else {
        const t = parseTileId(id);
        rank = (preview ? 0 : lod === 0 ? 1 : 2) * 1e6 + (start ? 0 : 1e3) + Math.max(Math.abs(t.i - this.at.i), Math.abs(t.j - this.at.j));
      }
      if (rank < least) { least = rank; best = { id, lod, preview, rest: !seen }; }
    }
    return best;
  }

  /**
   * Start loads on a task of their own. Those who waited for a tile go on first: at the start that can hold the thread for
   * seconds, and a request sent before it would run out of time with its answer unread.
   */
  private pump(): void { this.due ||= setTimeout(() => { this.due = undefined; this.fill(); }); }
  private due?: ReturnType<typeof setTimeout>;

  /** Start loads while there is room for them. */
  private fill(): void {
    if (this.held || this.lead) return;
    const room = this.roaming ? MAX_CONCURRENT_ROAM : this.startIds ? MAX_CONCURRENT_START : MAX_CONCURRENT;
    while (this.active < room) {
      const item = this.next();
      if (!item) return;
      const { id, lod, preview, rest } = item;
      this.active++; if (rest) this.restBusy++;
      void this.fetchTile(id, lod, preview).then(() => { this.active--; if (rest) this.restBusy--; this.pump(); });
    }
  }

  /** A load is over or the ring has changed: those who waited for it go on. */
  private settle(): void {
    this.waits = this.waits.filter((w) => {
      w.items = w.items.filter(([id, lod]) => this.want.get(id) === lod && this.need(id, lod) !== undefined && !this.failed.has(`${id}:${lod}`));
      if (w.items.length) return true;
      w.done(); return false;
    });
  }

  private now(): number { return this.buildings?.rise.time.value ?? 0; }

  private armTile(tile: LoadedTile): void {
    if (!tile.built || !this.buildings) return;
    const o = tileOrigin(tile.id);
    const d = Math.hypot(o.x + TILE_SIZE_M / 2 - this.focus.x, o.z + TILE_SIZE_M / 2 - this.focus.z);
    const base = tileRiseBase(d);
    if (this.standing || this.roaming) { armStanding(tile.built); this.buildings.active.add(tile.built); return; }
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
    this.show(tile);
    if (!tile.preview) this.onTileIn?.(tile);
    this.watchRoad(tile);
    if (tile.lod === 0) {
      this.enterPlay(tile);
      const t0 = performance.now();
      this.armTile(tile);
      performance.measure('ktm:tile:armTile', { start: t0, end: performance.now() });
    }
  }

  /** A tile printed without its road rule is printed again when the rule comes, if it is still the one drawn. */
  private watchRoad(tile: LoadedTile): void {
    void tile.roadLate?.then((came) => { if (came && this.tiles.get(tile.id) === tile) void this.fetchTile(tile.id, tile.lod); });
  }

  /** The tile is the one drawn at its place. */
  private put(tile: LoadedTile): void {
    this.tiles.set(tile.id, tile);
    const t = parseTileId(tile.id);
    this.byIndex.set(indexKey(t.i, t.j), tile);
  }

  /** Its ground stands in the scene from now on. */
  private show(tile: LoadedTile): void {
    this.put(tile);
    this.landed++;
    this.scene.add(tile.group);
    this.onPlace?.(tile.group);
  }

  /** No tile is the one drawn at its place. */
  private drop(id: TileId): void {
    this.tiles.delete(id);
    const t = parseTileId(id);
    this.byIndex.delete(indexKey(t.i, t.j));
  }

  /** A full tile takes part in play: its colliders, the walls a walker meets, its props. */
  private enterPlay(tile: LoadedTile): void {
    const t0 = performance.now();
    this.physics.addTile(tile); const t1 = performance.now();
    if (tile.walls) this.walk.set(tile.id, tile.walls);
    this.props.addTile(tile);
    performance.measure('ktm:tile:physics.addTile', { start: t0, end: t1 });
    performance.measure('ktm:tile:props.addTile', { start: t1, end: performance.now() });
  }

  /** Its part in play is over. */
  private leavePlay(id: TileId): void { this.physics.removeTile(id); this.walk.remove(id); this.props.removeTile(id); }

  private unload(id: TileId, fold: boolean): void {
    const tile = this.tiles.get(id);
    if (!tile) return;
    if (tile.lod === 0) this.leavePlay(id);
    this.drop(id); this.kept.delete(id); this.plain.delete(id);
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
   * grid. A tile that stands in for the full one on its way counts as full; one that the ring no longer has counts as not loaded.
   */
  lodAt(worldX: number, worldZ: number): Lod | undefined {
    const c = tileIndexAt(worldX, worldZ);
    const tile = inGrid(c.i, c.j) ? this.byIndex.get(indexKey(c.i, c.j)) : undefined;
    const lod = tile && this.want.get(tile.id);
    return lod === undefined || lod === 0 ? lod : tile!.lod;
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
