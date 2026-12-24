import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lonLatToLocal } from '@ktm/geo';
import { PaperRecipe, type Manifest, type ManifestHero } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { nextFrame, paceByFrame } from '../frame.ts';
import { freeSheetsAfterUpload, releaseSheets, sheetsOfPaced, stripPrints } from '../paper/flatten.ts';
import { buildPaperHero, insideRing, type PaperHero } from '../paper/landmarks/index.ts';
import { prints } from '../paper/prints/service.ts';
import { releasePrints, type PrintRecord } from '../paper/prints/replay.ts';
import { poolSize } from '../boot/width.ts';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import { addObjectWalls } from '../physics/meshWalls.ts';
import { WallBuilder, type WallGrid } from '../physics/walls.ts';
import type { WalkWorld } from '../physics/walker.ts';
import { applyHeroTransform, HERO_SPAWN_OFFSET_M, heroModelUrl, heroTransform } from './heroPlace.ts';
import { anchorHeight, frameHeightAt, type HeightFn, type TileHeights } from './heroFrame.ts';
export { applyHeroTransform, HERO_SPAWN_OFFSET_M, heroModelUrl, heroSpawn, heroTransform, type HeroTransform } from './heroPlace.ts';
export { frameHeightAt, type HeightFn } from './heroFrame.ts';

/** How far from a hero's anchor the terrain it stands on is taken (m): its stairs and terraces reach a few hundred metres at most. */
const HERO_GROUND_M = 250;
/** A paper hero whose ground (its footprint) is this near the player (m) is part of the start: `update` settles when these stand, and the far ones follow. */
export const NEAR_HERO_M = HERO_SPAWN_OFFSET_M; // a `?hero=` start stands this far from the anchor
/** A hero whose ground is this near the player (m) is built at once, during the loading screen too: the player sees its empty place. */
export const SOON_HERO_M = 350;
/** How often a hero whose walls wait is looked at again (ms). */
const WALLS_RETRY_MS = 500;
/** Heroes whose cards are printed at once: each holds its pictures until it is built, and the workers have other work. */
const PRINTS_AHEAD = 4;
/** Something that stands on the ground and would be trapped or thrown by walls appearing through it: a circle around it (m). */
export type Standing = { x: number; z: number; r: number };
/** Room left between a body and a hero's geometry before its walls go up around or beside it (m). */
const WALLS_MARGIN_M = 1;
/** A mesh flatter than this is paving a body stands on, not something that closes on it (m). */
const FLAT_M = 0.3;

/**
 * Where the walls of a placed hero would be, asked with a circle on the ground. `within`: inside the rectangle (in the
 * hero's frame) around all of them and his footprint: what stands there could be shut in, thrown or lifted. `touches`:
 * on a wall or solid itself, or under a terrace.
 */
export function heroReach(group: THREE.Object3D, built: Pick<PaperHero, 'solids' | 'heightAt'>, footprint: [number, number][] = []) {
  group.updateMatrixWorld(true);
  const toHero = group.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), box = new THREE.Box2(), p = new THREE.Vector2();
  const faces: [THREE.Vector2, THREE.Vector2, THREE.Vector2][] = []; // the collision triangles that stand up, seen from above
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q.userData.noCollide) return;
    m.multiplyMatrices(toHero, mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
    for (let i = 0, n = index?.count ?? pos.count; i + 2 < n; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(m)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      if (Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) < FLAT_M) continue;
      faces.push([new THREE.Vector2(a.x, a.z), new THREE.Vector2(b.x, b.z), new THREE.Vector2(c.x, c.z)]);
    }
  });
  for (const f of faces) for (const q of f) box.expandByPoint(q);
  for (const [x, z] of [...built.solids.flatMap((s) => s.ring), ...footprint]) box.expandByPoint(p.set(x, z));
  const local = (x: number, z: number) => { v.set(x, group.position.y, z).applyMatrix4(toHero); return new THREE.Vector2(v.x, v.z); };
  const side = new THREE.Line3(), at = new THREE.Vector3(), near = new THREE.Vector3();
  const nearEdge = (q: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2, reach: number) =>
    side.set(v.set(a.x, 0, a.y), near.set(b.x, 0, b.y)).closestPointToPoint(at.set(q.x, 0, q.y), true, near).distanceTo(at) <= reach;
  return {
    within: (x: number, z: number, r: number): boolean => box.distanceToPoint(local(x, z)) <= r + WALLS_MARGIN_M,
    touches: (x: number, z: number, r: number): boolean => {
      const q = local(x, z), reach = r + WALLS_MARGIN_M;
      if (box.distanceToPoint(q) > reach) return false;
      return (built.heightAt(q.x, q.y) ?? 0) > FLAT_M
        || built.solids.some((s) => insideRing(s.ring, q.x, q.y) || s.ring.some((a, i) => nearEdge(q, new THREE.Vector2(...a), new THREE.Vector2(...s.ring[(i + 1) % s.ring.length]!), reach)))
        || faces.some(([a, b, c]) => nearEdge(q, a, b, reach) || nearEdge(q, b, c, reach) || nearEdge(q, c, a, reach));
    },
  };
}

/** A point on the ground (m, east and south of the city origin). */
type Ground = { x: number; z: number };

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  releaseSheets(group);
  group.removeFromParent();
}

/** The walls of a placed paper hero: the upright cards of its meshes, and each solid volume as a closed outline from under the ground to its top. */
export function heroWalls(root: THREE.Object3D, solids: { ring: [number, number][]; height: number }[]): WallGrid {
  const b = new WallBuilder();
  addObjectWalls(b, root);
  const v = new THREE.Vector3();
  for (const s of solids) {
    const lo = v.set(0, -3, 0).applyMatrix4(root.matrixWorld).y, hi = v.set(0, s.height, 0).applyMatrix4(root.matrixWorld).y;
    b.ring(s.ring.map(([x, z]) => { v.set(x, 0, z).applyMatrix4(root.matrixWorld); return [v.x, v.z] as const; }), lo, hi);
  }
  return b.grid();
}

export class HeroLoader {
  private gltf = new GLTFLoader();
  private placed = new Map<string, THREE.Group>();
  private inFlight = new Set<string>();
  private failed = new Set<string>();
  private loaded: ReadonlyMap<string, unknown> = new Map();
  /** Paper heroes wanted and not yet started. They are built one at a time: a hero is a lot of drawing on this thread. */
  private queue = new Set<string>();
  /** For each hero queued or being built: the promise `update` hands out, and what settles it. */
  private waits = new Map<string, { done: Promise<void>; settle: () => void }>();
  private building = false;
  /** Ends the wait for a print: the queue changed, so what to build next may have. */
  private wake: () => void = () => {};
  /** The queued heroes that are built before the game is up: those a caller of `update` waits for, and those near the player. */
  private urgent = new Set<string>();
  private up: boolean;
  /**
   * `paper`: the paper textures a hero built from a recipe is printed on; `physics`: the rigid-body world, which collides with paper
   * heroes for the vehicles; `walk`: the walls the hero on foot is stopped by (his terraces and stairs are the ground, through `surfaceAt`).
   */
  constructor(private scene: THREE.Scene, private worldBase: string, private manifest: Manifest, private heightAt: HeightFn, private opts: { paper?: PaperTextures; physics?: Pick<PhysicsHost, 'addHero' | 'removeHero'>; walk?: WalkWorld; /** The loaded terrain tiles that touch a circle: the ground the print worker lays a hero's stairs on, as this thread will. */ heights?: (x: number, z: number, r: number) => TileHeights[]; /** What the player stands or sits in, once placed: a hero that appears through it gets its walls and surfaces after it has left. */ bodies?: () => Standing[]; /** Take away the parked vehicles the walls would go through: nobody moves them. */ clear?: (touches: (x: number, z: number, r: number) => boolean) => void; /** Where the player is: the nearest heroes are built first, and only those within `NEAR_HERO_M` are waited for. Absent: all are. */ focus?: () => Ground; /** Resolves when the game is up: a hero that is not near is built after it. */ later?: Promise<void>; /** Print in the worker even while the game still prints on this thread. */ worker?: boolean; /** Link a hero's programs and send its textures to the GPU before it is shown, a little a frame. */ precompile?: (o: THREE.Object3D) => Promise<void> } = {}) {
    this.up = !opts.later;
    void opts.later?.then(() => { this.up = true; void this.drain(); });
  }
  private built = new Map<string, PaperHero>();
  /** Placed heroes whose walls, colliders and walk surface wait for a body to get out of the way. */
  private unclosed = new Set<string>();
  /** The prints asked for ahead of their build: the workers draw the cards of several heroes side by side while this thread builds one. */
  private printing = new Map<string, Promise<PrintRecord[] | undefined>>();

  /**
   * `at`: where the player is being taken, when that is not where `focus` says he is.
   * Starts loading every hero whose manifest `tile` is in `loaded` and whose anchor height is available (heightAt not undefined);
   * removes+disposes heroes whose tile is no longer loaded (they may load again later). Returns a promise that settles when the
   * heroes near the player (all of them without `focus`) have loaded; it never rejects.
   */
  update(loaded: ReadonlyMap<string, unknown>, at?: Ground): Promise<void> {
    this.loaded = loaded;
    for (const [slug, g] of this.placed) if (!loaded.has(this.manifest.heroes[slug]!.tile)) this.remove(slug, g);
    for (const slug of this.queue) if (!loaded.has(this.manifest.heroes[slug]!.tile)) this.finish(slug);
    const focus = this.opts.focus && (at ?? this.opts.focus());
    const waited: Promise<void>[] = [];
    for (const [slug, hero] of Object.entries(this.manifest.heroes)) {
      if (!loaded.has(hero.tile) || this.placed.has(slug) || this.failed.has(slug)) continue;
      const a = lonLatToLocal(hero.lon, hero.lat);
      const gap = focus ? this.gap(slug, focus) : 0, near = gap <= NEAR_HERO_M;
      let done: Promise<void> | undefined = this.waits.get(slug)?.done;
      if (!done && !this.inFlight.has(slug) && this.heightAt(a.x, a.z) !== undefined) done = hero.paper ? this.enqueue(slug) : this.load(slug, hero);
      if (done && near) waited.push(done);
      if (gap <= SOON_HERO_M && this.queue.has(slug)) this.urgent.add(slug);
    }
    this.wake();
    void this.drain();
    return Promise.all(waited).then(() => undefined);
  }

  /** Take a placed hero out of the scene, the physics and the walk. */
  private remove(slug: string, group: THREE.Group): void {
    this.opts.physics?.removeHero(slug); this.opts.walk?.remove(`hero:${slug}`);
    this.built.delete(slug); this.unclosed.delete(slug); this.placed.delete(slug);
    disposeGroup(group);
  }

  /** The GPU lost the paper heroes' sheets, which only it held: build them again, in the order of any build (nearest first, one at a time). */
  reprint(): void {
    for (const [slug, g] of this.placed) if (this.manifest.heroes[slug]!.paper) this.remove(slug, g);
    void this.update(this.loaded);
  }

  /** How far a point is from the ground a hero stands on (m): from its anchor, less the reach of its footprint; 0 or less is on it. */
  private gap(slug: string, from: Ground): number {
    const h = this.manifest.heroes[slug]!, a = lonLatToLocal(h.lon, h.lat);
    const reach = Math.max(0, ...((h.footprint ?? []) as [number, number][]).map(([x, z]) => Math.hypot(x, z))) * h.scale;
    return Math.hypot(a.x - from.x, a.z - from.z) - reach;
  }

  private enqueue(slug: string): Promise<void> {
    let settle!: () => void;
    const done = new Promise<void>((resolve) => { settle = resolve; });
    this.waits.set(slug, { done, settle });
    this.queue.add(slug);
    return done;
  }

  private finish(slug: string): void {
    // Prints no build took: their tile went away while they waited. They are released when they come, unless the hero was
    // asked for again meanwhile: the service then answers both asks with the same records.
    void this.printing.get(slug)?.then((r) => { if (r && !this.printing.has(slug) && !this.inFlight.has(slug)) releasePrints(r); });
    this.printing.delete(slug);
    this.queue.delete(slug);
    this.urgent.delete(slug);
    this.waits.get(slug)?.settle();
    this.waits.delete(slug);
  }

  /** Of `slugs`, the hero nearest the player, as he is now. */
  private nearest(slugs: ReadonlySet<string>): string {
    const focus = this.opts.focus?.();
    let best = '', far = Infinity;
    for (const slug of slugs) {
      const d = focus ? this.gap(slug, focus) : 0;
      if (d < far) { best = slug; far = d; }
    }
    return best;
  }

  /** Build the queued heroes, one at a time, a frame apart: those around the player first, and until the game is up only those. */
  private async drain(): Promise<void> {
    if (this.building) return;
    this.building = true;
    try {
      // the far ones wait while one around the player is still to come: it gets the workers and this thread
      const next = () => (this.up && !this.urgent.size ? this.queue : this.urgent);
      for (let from = next(); from.size; from = next()) {
        this.printAhead(from);
        const slug = await this.readiest(from);
        if (slug === undefined) continue;
        this.queue.delete(slug);
        await this.buildPaper(slug, this.manifest.heroes[slug]!);
        this.finish(slug);
        await nextFrame();
      }
    } catch (e) {
      console.warn(`heroes: ${e instanceof Error ? e.message : String(e)}`); // the next update starts the queue again
    } finally {
      this.building = false;
    }
  }

  /**
   * The height (over BASE_ELEVATION_M, as terrain heights are) of the highest paper-hero walk surface at a world point (a terrace lid,
   * a stair tread), or undefined where none stands: the start of a player may stand on it instead of the terrain under it.
   */
  surfaceAt(x: number, z: number): number | undefined {
    let best: number | undefined;
    for (const [slug, built] of this.built) {
      if (this.unclosed.has(slug)) continue;
      const g = this.placed.get(slug)!, dx = x - g.position.x, dz = z - g.position.z, t = g.rotation.y, c = Math.cos(t), s = Math.sin(t);
      // world -> hero frame: the inverse of rotation.y = t
      const v = built.heightAt(dx * c - dz * s, dx * s + dz * c);
      if (v !== null && (best === undefined || g.position.y + v > best)) best = g.position.y + v;
    }
    return best;
  }

  /** The placed hero groups by slug (the temples the pigeons sit on). */
  groups(): ReadonlyMap<string, THREE.Group> { return this.placed; }

  /** The paper hero built for a slug (its stats, height and walk surface), if it was built from a recipe. */
  paper(slug: string): PaperHero | undefined { return this.built.get(slug); }

  /** The placed group for a slug, if loaded. */
  get(slug: string): THREE.Group | undefined { return this.placed.get(slug); }

  /** Ask for the cards of the heroes in `from`, nearest first: two at least, so that a small one can overtake a large one. */
  private printAhead(from: ReadonlySet<string>): void {
    const focus = this.opts.focus?.();
    const ahead = Math.max(2, poolSize(2, PRINTS_AHEAD + 1) - 1);
    for (const slug of [...from].sort((a, b) => (focus ? this.gap(a, focus) - this.gap(b, focus) : 0))) if (this.printing.size < ahead) void this.print(slug);
  }

  /** The hero of `from` to build now: the nearest whose cards are in, else the first to come. Undefined when the queue changed first. */
  private readiest(from: ReadonlySet<string>): Promise<string | undefined> {
    const focus = this.opts.focus?.();
    const asked = [...this.printing].filter(([slug]) => from.has(slug)).sort(([a], [b]) => (focus ? this.gap(a, focus) - this.gap(b, focus) : 0));
    if (!asked.length) return Promise.resolve(this.nearest(from));
    const changed = new Promise<undefined>((resolve) => { this.wake = () => resolve(undefined); });
    return Promise.race([...asked.map(([slug, printed]) => printed.then(() => slug)), changed]);
  }

  /** The cards of a queued hero, printed in the print worker where there is one; asked for once. */
  private print(slug: string): Promise<PrintRecord[] | undefined> {
    let printed = this.printing.get(slug);
    if (printed) return printed;
    const hero = this.manifest.heroes[slug]!;
    const recipe = PaperRecipe.safeParse(hero.paper); // a recipe that does not parse is reported by the build
    if (!this.opts.paper || !recipe.success) return Promise.resolve(undefined);
    // a print that cannot even be asked for is one that failed: the build draws its cards itself
    const asked = (async () => {
      // the worker prints on the same ground the build will stand on, so its cards are taken from the record
      const at = lonLatToLocal(hero.lon, hero.lat);
      const tiles = this.opts.heights?.(at.x, at.z, HERO_GROUND_M);
      return prints.prepare({ kind: 'hero', slug, recipe: recipe.data, footprint: hero.footprint as [number, number][] | undefined, frame: { lat: hero.lat, lon: hero.lon, rotationDeg: hero.rotationDeg }, tiles }, this.opts.worker);
    })().catch((e) => { console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)}`); return undefined; });
    printed = asked;
    this.printing.set(slug, printed);
    return printed;
  }

  /** A hero built from its paper recipe: no fetch, no model file. Its cards are printed in the print worker where there is one. */
  private async buildPaper(slug: string, hero: ManifestHero): Promise<void> {
    const { paper } = this.opts;
    if (!paper || !hero.paper) { this.failed.add(slug); console.warn(`hero ${slug}: no paper textures to print its recipe on`); return; }
    this.inFlight.add(slug);
    try {
      const footprint = hero.footprint as [number, number][] | undefined;
      const recipe = PaperRecipe.parse(hero.paper); // the manifest is read without the schema's defaults: a recipe takes them here
      const printed = this.print(slug);
      this.printing.delete(slug); // taken: this build releases them
      const records = await printed;
      // the tile went away while the cards were being printed: drop them
      if (!this.loaded.has(hero.tile) || this.placed.has(slug)) { if (records) releasePrints(records); return; }
      const build = () => buildPaperHero(recipe, { paper, footprint, heightAt: frameHeightAt(hero, this.heightAt), anchorHeight: anchorHeight(hero, this.heightAt) });
      const built = records ? prints.replay(records, build).result : build();
      // A landmark is hundreds of cards, each three draws with its own prints: what is drawn is its cards on a few sheets.
      // The cards stay in the group, hidden, for what reads them (the walk's collision, the walls, the perches).
      const sheets = await sheetsOfPaced(built.group, paper, paceByFrame(8));
      // the tile went away while the sheets were being made
      if (!this.loaded.has(hero.tile) || this.placed.has(slug)) { releaseSheets(sheets); return; }
      sheets.userData.noCollide = true;
      stripPrints(built.group, paper, sheets);
      freeSheetsAfterUpload(sheets);
      built.group.visible = false; built.group.userData.noSweep = true;
      const group = new THREE.Group(); group.name = `hero:${slug}`; group.add(sheets, built.group);
      applyHeroTransform(group, heroTransform(hero, this.heightAt));
      // a failed warm-up leaves the work to the first frame that draws it
      await this.opts.precompile?.(group).catch(() => undefined);
      if (!this.loaded.has(hero.tile) || this.placed.has(slug)) { releaseSheets(sheets); return; }
      this.scene.add(group);
      this.placed.set(slug, group); this.built.set(slug, built);
      this.unclosed.add(slug);
      this.close(slug, group, built.solids, heroReach(group, built, footprint as [number, number][] | undefined));
    } catch (e) {
      this.failed.add(slug); console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.inFlight.delete(slug);
    }
  }

  /**
   * Give a placed hero its walls, colliders and walk surface, once no body of the player's stands where they would go: they
   * would throw a vehicle, shut a walker in, or lift him onto a terrace. Parked vehicles there are taken away instead.
   */
  private close(slug: string, group: THREE.Group, solids: PaperHero['solids'], reach: ReturnType<typeof heroReach>): void {
    if (this.placed.get(slug) !== group) return; // its tile left while the walls waited
    if (this.opts.bodies?.().some((b) => reach.within(b.x, b.z, b.r))) { setTimeout(() => this.close(slug, group, solids, reach), WALLS_RETRY_MS); return; }
    this.unclosed.delete(slug);
    this.opts.clear?.(reach.touches);
    this.opts.physics?.addHero(slug, group, solids);
    this.opts.walk?.set(`hero:${slug}`, heroWalls(group, solids));
  }

  private async load(slug: string, hero: ManifestHero): Promise<void> {
    if (!hero.sha256) { this.failed.add(slug); console.warn(`hero ${slug}: neither a paper recipe nor a model`); return; }
    // a model file: a legacy hero, rebuilt as paper by its hero card
    const url = heroModelUrl(this.worldBase, slug, hero.sha256);
    this.inFlight.add(slug);
    try {
      const r = await fetch(url);
      if (!r.ok) { this.failed.add(slug); console.warn(`hero ${slug}: HTTP ${r.status} ${url}`); return; }
      const model = (await this.gltf.parseAsync(await r.arrayBuffer(), '')).scene;
      const group = new THREE.Group(); group.name = `hero:${slug}`; group.add(model);
      if (!this.loaded.has(hero.tile)) { disposeGroup(group); return; }
      applyHeroTransform(group, heroTransform(hero, this.heightAt));
      group.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
      this.scene.add(group);
      this.placed.set(slug, group);
    } catch (e) {
      this.failed.add(slug); console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)} ${url}`);
    } finally {
      this.inFlight.delete(slug);
    }
  }
}
