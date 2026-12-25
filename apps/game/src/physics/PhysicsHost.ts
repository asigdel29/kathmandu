import * as THREE from 'three';
import type { TileId } from '@ktm/geo';
import type { LoadedTile } from '../world/TileLoader.ts';
import type { KinematicBoxes } from './KinematicBoxes.ts';
import type { Physics } from './Physics.ts';
import { nextFrame } from '../frame.ts';

/** What the lazily loaded physics chunk exports (physics/rapier.ts). */
export type PhysicsKit = typeof import('./rapier.ts');

/** The tile and hero colliders the game has announced, kept so a world built later can be filled. */
interface HeroRecord { root: THREE.Object3D; solids: { ring: [number, number][]; height: number }[] }

/** Milliseconds of collider building per slice before the main thread is given back. */
const SLICE_MS = 6;
const yieldMain = () => new Promise<void>((r) => setTimeout(r, 0));
/** Tile edge, m: a tile's group stands at its north-west corner. */
const TILE_M = 800;
/** A landmark reaches about this far from where its root stands, m (the widest is a stupa's terrace). */
const HERO_REACH_M = 150;
/**
 * A tile whose square comes within this distance (m) of the focus, and a hero that stands within it, is built before the world is
 * published: a vehicle stood at the focus has ground and walls round it. The fastest vehicle covers it in about ten seconds, and
 * the tiles past it are built within a second or two.
 */
export const NEAR_M = 300;

/**
 * The rigid-body physics, on call. Nothing here imports Rapier: the engine (about two megabytes of WebAssembly, written into the
 * script) comes in with one dynamic import, started by preload() or ready(). Until then the host only remembers which tiles and
 * heroes are in the world. When the engine is up it builds the colliders round the focus in short slices and publishes `physics`;
 * the colliders of the tiles farther out follow, one a frame, nearest first (a valley of triangle meshes built in one go held the
 * switch to Drive for half a second). Walking needs none of this (see walker.ts): it is for vehicles.
 */
export class PhysicsHost {
  /** The engine's world, once it is loaded and the tiles and heroes round the focus have their colliders. */
  physics?: Physics;
  /** The chunk's exports, once loaded (the vehicle bodies and the traffic boxes are made from them). */
  kit?: PhysicsKit;
  /** Kinematic boxes for the traffic near a driven vehicle; made with the world. */
  boxes?: KinematicBoxes;

  private tiles = new Map<TileId, LoadedTile>();
  private heroes = new Map<string, HeroRecord>();
  private builtTiles = new Map<TileId, LoadedTile>();
  private builtHeroes = new Map<string, HeroRecord>();
  private engine?: Physics;
  private live = false;
  /** The chunk and its empty world, on their way or here. */
  private starting?: Promise<{ kit: PhysicsKit; engine: Physics }>;
  /** The chunk did not come: `preload` (every frame near a vehicle) leaves it, `ready` asks again. */
  private failed = false;
  /** The answer to `ready` that is being worked out. */
  private readying?: Promise<Physics>;
  /** The far tiles being built behind the game. */
  private filling?: Promise<void>;
  private focus = { x: 0, z: 0 };

  /** `giveBack`: what the build of the far tiles waits on between two of them (a frame of the game). */
  constructor(private importKit: () => Promise<PhysicsKit> = () => import('./rapier.ts'), private giveBack: () => Promise<void> = nextFrame) {}

  /** The world is up, with the colliders round the focus it was asked for. */
  get isReady(): boolean { return this.live; }
  /** The chunk is on its way or here. */
  get started(): boolean { return this.starting !== undefined; }

  /** Where a vehicle is about to stand: the colliders round it are built before `ready` answers, the rest nearest first. */
  setFocus(x: number, z: number): void { this.focus.x = x; this.focus.z = z; }

  /** Start loading the engine in the background; a no-op once started, or after a failed load. */
  preload(): void { if (!this.failed) void this.ready().catch((e: unknown) => console.warn('physics:', e)); }

  /**
   * Load the engine (once) and resolve when its world holds every tile and hero within `reach` metres of the focus. The rest is
   * built after, behind the game; `settled` waits for that too.
   */
  ready(reach = NEAR_M): Promise<Physics> {
    if (this.live && this.physics && this.pending(reach).length === 0) return Promise.resolve(this.physics);
    return (this.readying ??= this.bring(reach).finally(() => { this.readying = undefined; }));
  }

  /** Resolves when every tile and hero announced so far has its colliders (the world was asked for with `ready` or `preload`). */
  async settled(): Promise<void> {
    await this.ready();
    await this.fill();
  }

  private start(): Promise<{ kit: PhysicsKit; engine: Physics }> {
    return (this.starting ??= (async () => {
      const t0 = performance.now();
      const kit = await this.importKit();
      const engine = await kit.Physics.create();
      performance.measure('ktm:physics:engine', { start: t0, end: performance.now() });
      this.engine = engine;
      return { kit, engine };
    })().catch((e: unknown) => { this.starting = undefined; this.failed = true; throw e; }));
  }

  private async bring(reach: number): Promise<Physics> {
    const { kit, engine } = await this.start();
    const t1 = performance.now();
    for (;;) {
      const jobs = this.pending(reach);
      if (jobs.length === 0) break;
      let from = performance.now();
      for (const job of jobs) {
        job();
        if (performance.now() - from > SLICE_MS) { await yieldMain(); from = performance.now(); }
      }
    }
    // No await from the last empty check to here: nothing within reach can have been announced in between.
    if (!this.live) { this.kit = kit; this.physics = engine; this.boxes = new kit.KinematicBoxes(engine); this.live = true; }
    performance.measure('ktm:physics:colliders', { start: t1, end: performance.now() });
    void this.fill();
    return engine;
  }

  /** Build what is still missing, a frame of the game and then one collider, nearest the focus first. One run at a time. */
  private fill(): Promise<void> {
    return (this.filling ??= (async () => {
      while (this.pending(Infinity).length > 0) {
        await this.giveBack(); // the frame comes first: the one that follows the switch carries no far tile
        this.pending(Infinity)[0]?.();
      }
    })().finally(() => { this.filling = undefined; }));
  }

  /** The colliders still to build within `reach` metres of the focus: tiles nearest the focus first, then the heroes. */
  private pending(reach: number): (() => void)[] {
    const engine = this.engine!;
    const f = this.focus;
    // how far the focus is from a tile's square (0 inside it), and from the middle of the tile for the order
    const gap = (t: LoadedTile) => { const c = t.group.position; return Math.hypot(Math.max(c.x - f.x, 0, f.x - c.x - TILE_M), Math.max(c.z - f.z, 0, f.z - c.z - TILE_M)); };
    const dist = (t: LoadedTile) => { const c = t.group.position; return Math.hypot(c.x + TILE_M / 2 - f.x, c.z + TILE_M / 2 - f.z); };
    const jobs: (() => void)[] = [];
    const todo = [...this.tiles.values()].filter((t) => this.builtTiles.get(t.id) !== t && gap(t) <= reach).sort((a, b) => dist(a) - dist(b));
    for (const t of todo) jobs.push(() => {
      if (this.tiles.get(t.id) !== t || this.builtTiles.get(t.id) === t) return;
      if (this.builtTiles.has(t.id)) engine.removeTile(t.id);
      engine.addTile(t); this.builtTiles.set(t.id, t);
    });
    for (const [slug, h] of this.heroes) {
      if (this.builtHeroes.get(slug) === h) continue;
      if (Math.hypot(h.root.position.x - f.x, h.root.position.z - f.z) > reach + HERO_REACH_M) continue;
      jobs.push(() => { if (this.heroes.get(slug) !== h || this.builtHeroes.get(slug) === h) return; engine.addHero(slug, h.root, h.solids); this.builtHeroes.set(slug, h); });
    }
    return jobs;
  }

  addTile(tile: LoadedTile): void {
    this.tiles.set(tile.id, tile);
    if (this.live) { if (this.builtTiles.has(tile.id)) this.engine!.removeTile(tile.id); this.engine!.addTile(tile); this.builtTiles.set(tile.id, tile); }
  }

  removeTile(id: TileId): void {
    this.tiles.delete(id);
    if (this.builtTiles.delete(id)) this.engine!.removeTile(id);
  }

  addHero(slug: string, root: THREE.Object3D, solids: { ring: [number, number][]; height: number }[] = []): void {
    const rec = { root, solids };
    this.heroes.set(slug, rec);
    if (this.live) { this.engine!.addHero(slug, root, solids); this.builtHeroes.set(slug, rec); }
  }

  removeHero(slug: string): void {
    this.heroes.delete(slug);
    if (this.builtHeroes.delete(slug)) this.engine!.removeHero(slug);
  }

  /** One fixed step of the world; nothing happens before it is up. */
  step(dt: number): void { if (this.live) { this.engine!.step(dt); this.steps++; } }

  /** How many times the world has stepped: a body made after the Nth step is known to the world from the (N+1)th on. */
  steps = 0;
}
