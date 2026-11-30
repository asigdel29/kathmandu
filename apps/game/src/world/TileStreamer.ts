import * as THREE from 'three';
import { heightAt, inGrid, parseTileId, tileId, tileIndexAt, tileOrigin, TILE_SIZE_M, type TileId } from '@ktm/geo';
import { armFold, armRise, type BuildingPaper } from '../paper/index.ts';
import { tileGesture } from '../paper/buildings/gesture.ts';
import type { Physics } from '../physics/Physics.ts';
import type { PropsRenderer } from './PropsRenderer.ts';
import { desiredTiles } from './rings.ts';
import type { Lod, LoadedTile, TileLoader } from './TileLoader.ts';

const MAX_CONCURRENT = 4;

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

export class TileStreamer {
  private tiles = new Map<TileId, LoadedTile>();
  /** Tiles that have been unloaded and are still folding flat; they leave the scene once the last building has landed. */
  private folding: { tile: LoadedTile; endsAt: number }[] = [];
  /** Tiles being fetched and built, by id and detail, so two reconciliations never load the same one twice. */
  private loading = new Map<string, Promise<void>>();
  /** The rings the latest reconciliation asked for: a tile that arrives after the camera moved on is dropped. */
  private want = new Map<TileId, Lod>();
  private wantKey = '';
  private centerP: Promise<void> = Promise.resolve();
  private allP: Promise<void> = Promise.resolve();
  private focus = new THREE.Vector3();
  private level = 0;
  /** Called as a tile of buildings starts to rise or fold (the sound engine's flaps); a gesture is one tile, not one building. */
  onGesture?: (g: { key: string; up: boolean; x: number; z: number; size: number; delay: number }) => void;

  constructor(private scene: THREE.Scene, private physics: Physics, private props: PropsRenderer, private loader: TileLoader, private buildings?: BuildingPaper) {}

  /**
   * Reconcile loaded tiles with desiredTiles(tileIndexAt(pos), level). awaitCenter=true resolves when the lod-0 ring is
   * in. `level` (rings.ts) thins the rings for a far camera; omitted, the last one holds. A call whose rings are those
   * of the last one does nothing; one whose rings changed starts at once, even while earlier tiles are still loading
   * (a free camera moves faster than tiles arrive), and what is no longer wanted is skipped or dropped on arrival.
   */
  async update(pos: THREE.Vector3, awaitCenter = false, level = this.level): Promise<void> {
    this.focus.copy(pos);
    this.level = level;
    const c = tileIndexAt(pos.x, pos.z);
    const key = `${c.i},${c.j},${level}`;
    if (key !== this.wantKey) {
      this.wantKey = key;
      const { center, all } = this.reconcile(c);
      this.centerP = center; this.allP = all;
    }
    return awaitCenter ? this.centerP : this.allP;
  }

  /** True while tiles are still being fetched or built. */
  get busy(): boolean { return this.loading.size > 0; }

  private fetchTile(id: TileId, lod: Lod): Promise<void> {
    const key = `${id}:${lod}`;
    let p = this.loading.get(key);
    if (!p) {
      p = (async () => {
        try {
          const tile = await this.loader.load(id, lod);
          if (!tile) return;
          if (this.want.get(id) === lod && !this.tiles.has(id)) this.add(tile); else this.finish(tile);
        } catch (e) { console.warn(`tile ${id} lod ${lod}:`, e); } finally { this.loading.delete(key); }
      })();
      this.loading.set(key, p);
    }
    return p;
  }

  /** Starts one reconciliation; `center` settles when the lod-0 ring is in, `all` when every ring is. */
  private reconcile(c: { i: number; j: number }): { center: Promise<void>; all: Promise<void> } {
    const want = desiredTiles(c, this.level);
    this.want = want;
    // a tile that leaves the ring folds away; one that only changes detail (its replacement shows the same buildings) goes at once
    for (const [id, tile] of this.tiles) if (want.get(id) !== tile.lod) this.unload(id, !want.has(id));

    const dist = (id: TileId) => { const t = parseTileId(id); return Math.max(Math.abs(t.i - c.i), Math.abs(t.j - c.j)); };
    const queue = [...want].filter(([id]) => !this.tiles.has(id)).sort((a, b) => dist(a[0]) - dist(b[0]));

    const run = async (items: [TileId, Lod][]) => {
      let next = 0;
      const worker = async () => {
        while (next < items.length) {
          const [id, lod] = items[next++]!;
          if (this.want.get(id) !== lod) continue; // the camera has moved on
          await this.fetchTile(id, lod);
        }
      };
      await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT, items.length) }, worker));
    };
    const center = run(queue.filter(([, lod]) => lod === 0));
    const all = center.then(() => run(queue.filter(([, lod]) => lod !== 0)));
    return { center, all };
  }

  private now(): number { return this.buildings?.rise.time.value ?? 0; }

  private armTile(tile: LoadedTile): void {
    if (!tile.built || !this.buildings) return;
    const o = tileOrigin(tile.id);
    const d = Math.hypot(o.x + TILE_SIZE_M / 2 - this.focus.x, o.z + TILE_SIZE_M / 2 - this.focus.z);
    const base = tileRiseBase(d);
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

  private add(tile: LoadedTile): void {
    // a tile that is still folding away under the same id leaves the scene before its replacement stands up
    this.folding = this.folding.filter((f) => { if (f.tile.id !== tile.id) return true; this.finish(f.tile); return false; });
    this.tiles.set(tile.id, tile);
    this.scene.add(tile.group);
    if (tile.lod === 0) { this.physics.addTile(tile); this.props.addTile(tile); this.armTile(tile); }
  }

  private unload(id: TileId, fold: boolean): void {
    const tile = this.tiles.get(id);
    if (!tile) return;
    if (tile.lod === 0) { this.physics.removeTile(id); this.props.removeTile(id); }
    this.tiles.delete(id);
    // buildings fold flat the way they rose (farthest first); the tile leaves once the last one has landed
    if (fold && tile.built && this.buildings) { this.folding.push({ tile, endsAt: armFold(tile.built, this.now()) }); this.announce(tile, false, 0); }
    else this.finish(tile);
  }

  private finish(tile: LoadedTile): void {
    if (tile.built) this.buildings?.active.delete(tile.built);
    tile.page.dispose();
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

  /** Ground height at (x, z) of a loaded tile; undefined outside the grid (a free camera can look past the valley's edge) and where none is loaded. */
  heightAt(worldX: number, worldZ: number): number | undefined {
    const c = tileIndexAt(worldX, worldZ);
    if (!inGrid(c.i, c.j)) return undefined;
    const tile = this.tiles.get(tileId(c.i, c.j));
    if (!tile) return undefined;
    const o = tileOrigin(tile.id);
    return heightAt(tile.height, worldX - o.x, worldZ - o.z);
  }

  loaded(): ReadonlyMap<TileId, LoadedTile> { return this.tiles; }
}
