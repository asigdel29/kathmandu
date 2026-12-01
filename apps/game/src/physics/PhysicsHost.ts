import * as THREE from 'three';
import type { TileId } from '@ktm/geo';
import type { LoadedTile } from '../world/TileLoader.ts';
import type { KinematicBoxes } from './KinematicBoxes.ts';
import type { Physics } from './Physics.ts';

/** What the lazily loaded physics chunk exports (physics/rapier.ts). */
export type PhysicsKit = typeof import('./rapier.ts');

/** The tile and hero colliders the game has announced, kept so a world built later can be filled. */
interface HeroRecord { root: THREE.Object3D; solids: { ring: [number, number][]; height: number }[] }

/** Milliseconds of collider building per slice before the main thread is given back. */
const SLICE_MS = 6;
const yieldMain = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * The rigid-body physics, on call. Nothing here imports Rapier: the engine (about two megabytes of WebAssembly, written into the
 * script) comes in with one dynamic import, started by preload() or ready(). Until then the host only remembers which tiles and
 * heroes are in the world; when the engine is up it builds their colliders in short slices, nearest first, and only then
 * publishes `physics`. Walking needs none of this (see walker.ts): it is for vehicles.
 */
export class PhysicsHost {
  /** The engine's world, once it is loaded and every tile and hero announced so far has its colliders. */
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
  private loading?: Promise<Physics>;
  private focus = { x: 0, z: 0 };

  constructor(private importKit: () => Promise<PhysicsKit> = () => import('./rapier.ts')) {}

  /** The world is up and filled. */
  get isReady(): boolean { return this.live; }
  /** The chunk is on its way or here. */
  get started(): boolean { return this.loading !== undefined; }

  /** Where the tiles to build first lie: the colliders near it come before the far ones. */
  setFocus(x: number, z: number): void { this.focus.x = x; this.focus.z = z; }

  /** Start loading the engine in the background; a no-op once started. */
  preload(): void { void this.ready().catch((e: unknown) => console.warn('physics:', e)); }

  /** Load the engine (once) and resolve when its world holds every tile and hero in the game. */
  ready(): Promise<Physics> {
    if (this.live && this.physics) return Promise.resolve(this.physics);
    if (!this.loading) {
      this.loading = this.load().catch((e: unknown) => { this.loading = undefined; throw e; });
    }
    return this.loading;
  }

  private async load(): Promise<Physics> {
    const t0 = performance.now();
    const kit = await this.importKit();
    const engine = await kit.Physics.create();
    performance.measure('ktm:physics:engine', { start: t0, end: performance.now() });
    this.engine = engine;
    const t1 = performance.now();
    for (;;) {
      const jobs = this.pending();
      if (jobs.length === 0) break;
      let from = performance.now();
      for (const job of jobs) {
        job();
        if (performance.now() - from > SLICE_MS) { await yieldMain(); from = performance.now(); }
      }
    }
    // No await from the last empty check to here: nothing can have been announced in between.
    this.kit = kit; this.physics = engine; this.boxes = new kit.KinematicBoxes(engine); this.live = true;
    performance.measure('ktm:physics:colliders', { start: t1, end: performance.now() });
    return engine;
  }

  /** The colliders still to build, tiles nearest the focus first, then the heroes. */
  private pending(): (() => void)[] {
    const engine = this.engine!;
    const dist = (t: LoadedTile) => { const c = t.group.position; return Math.hypot(c.x + 400 - this.focus.x, c.z + 400 - this.focus.z); };
    const jobs: (() => void)[] = [];
    const todo = [...this.tiles.values()].filter((t) => this.builtTiles.get(t.id) !== t).sort((a, b) => dist(a) - dist(b));
    for (const t of todo) jobs.push(() => {
      if (this.tiles.get(t.id) !== t || this.builtTiles.get(t.id) === t) return;
      if (this.builtTiles.has(t.id)) engine.removeTile(t.id);
      engine.addTile(t); this.builtTiles.set(t.id, t);
    });
    for (const [slug, h] of this.heroes) {
      if (this.builtHeroes.get(slug) === h) continue;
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
