import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lonLatToLocal } from '@ktm/geo';
import { PaperRecipe, type Manifest, type ManifestHero } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { buildPaperHero, type PaperHero } from '../paper/landmarks/index.ts';
import { prints } from '../paper/prints/service.ts';
import { releasePrints } from '../paper/prints/replay.ts';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import { addObjectWalls } from '../physics/meshWalls.ts';
import { WallBuilder, type WallGrid } from '../physics/walls.ts';
import type { WalkWorld } from '../physics/walker.ts';
import { applyHeroTransform, frameHeightAt, heroModelUrl, heroTransform, type HeightFn } from './heroPlace.ts';
export { applyHeroTransform, frameHeightAt, HERO_SPAWN_OFFSET_M, heroModelUrl, heroSpawn, heroTransform, type HeightFn, type HeroTransform } from './heroPlace.ts';

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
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
  /**
   * `paper`: the paper textures a hero built from a recipe is printed on; `physics`: the rigid-body world, which collides with paper
   * heroes for the vehicles; `walk`: the walls the hero on foot is stopped by (his terraces and stairs are the ground, through `surfaceAt`).
   */
  constructor(private scene: THREE.Scene, private worldBase: string, private manifest: Manifest, private heightAt: HeightFn, private opts: { paper?: PaperTextures; physics?: Pick<PhysicsHost, 'addHero' | 'removeHero'>; walk?: WalkWorld } = {}) {}
  private built = new Map<string, PaperHero>();

  /** Starts loading every hero whose manifest `tile` is in `loaded` and whose anchor height is available (heightAt not undefined); removes+disposes heroes whose tile is no longer loaded (they may load again later). Returns a promise that settles when the loads started by this call have finished (never rejects). */
  update(loaded: ReadonlyMap<string, unknown>): Promise<void> {
    this.loaded = loaded;
    for (const [slug, g] of this.placed) if (!loaded.has(this.manifest.heroes[slug]!.tile)) { this.opts.physics?.removeHero(slug); this.opts.walk?.remove(`hero:${slug}`); this.built.delete(slug); disposeGroup(g); this.placed.delete(slug); }
    const started: Promise<void>[] = [];
    for (const [slug, hero] of Object.entries(this.manifest.heroes)) {
      if (!loaded.has(hero.tile) || this.placed.has(slug) || this.inFlight.has(slug) || this.failed.has(slug)) continue;
      const a = lonLatToLocal(hero.lon, hero.lat);
      if (this.heightAt(a.x, a.z) === undefined) continue;
      started.push(this.load(slug, hero));
    }
    return Promise.all(started).then(() => undefined);
  }

  /**
   * The height (over BASE_ELEVATION_M, as terrain heights are) of the highest paper-hero walk surface at a world point (a terrace lid,
   * a stair tread), or undefined where none stands: the start of a player may stand on it instead of the terrain under it.
   */
  surfaceAt(x: number, z: number): number | undefined {
    let best: number | undefined;
    for (const [slug, built] of this.built) {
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

  /** A hero built from its paper recipe: no fetch, no model file. Its cards are printed in the print worker where there is one. */
  private async buildPaper(slug: string, hero: ManifestHero): Promise<void> {
    const { paper } = this.opts;
    if (!paper || !hero.paper) { this.failed.add(slug); console.warn(`hero ${slug}: no paper textures to print its recipe on`); return; }
    this.inFlight.add(slug);
    try {
      const footprint = hero.footprint as [number, number][] | undefined;
      const recipe = PaperRecipe.parse(hero.paper); // the manifest is read without the schema's defaults: a recipe takes them here
      const records = await prints.prepare({ kind: 'hero', slug, recipe, footprint });
      // the tile went away while the cards were being printed: drop them
      if (!this.loaded.has(hero.tile) || this.placed.has(slug)) { if (records) releasePrints(records); return; }
      const build = () => buildPaperHero(recipe, { paper, footprint, heightAt: frameHeightAt(hero, this.heightAt) });
      const built = records ? prints.replay(records, build).result : build();
      const group = new THREE.Group(); group.name = `hero:${slug}`; group.add(built.group);
      applyHeroTransform(group, heroTransform(hero, this.heightAt));
      this.scene.add(group);
      this.placed.set(slug, group); this.built.set(slug, built);
      this.opts.physics?.addHero(slug, group, built.solids);
      if (this.opts.walk) this.opts.walk.set(`hero:${slug}`, heroWalls(group, built.solids));
    } catch (e) {
      this.failed.add(slug); console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.inFlight.delete(slug);
    }
  }

  private async load(slug: string, hero: ManifestHero): Promise<void> {
    if (hero.paper) { await this.buildPaper(slug, hero); return; }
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
