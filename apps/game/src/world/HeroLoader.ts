import * as THREE from 'three';
import { StandInMesh, standInGeometry } from './standIns.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lonLatToLocal } from '@ktm/geo';
import { PaperRecipe, type Manifest, type ManifestHero } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { nextFrame, paceByFrame } from '../frame.ts';
import { freeSheetsAfterUpload, pageBytes, releaseSheets, sheetBytes, sheetsOfPaced, shrinkPages, stripPrints } from '../paper/flatten.ts';
import { buildPaperHero, insideRing, type PaperHero } from '../paper/landmarks/index.ts';
import { setPrintDetail } from '../paper/lib/paperkit-2d.js';
import { freezeStatic, isFrozen, thaw } from '../render/frozen.ts';
import { DETAILS, detailBytes, FAR_DETAIL, FLOOR_DETAIL, nextPrint, planDetail, spotsOf, type DetailCard } from './heroDetail.ts';
import { prints } from '../paper/prints/service.ts';
import { recordPrints, releasePrints, type PrintRecord } from '../paper/prints/replay.ts';
import { poolSize } from '../boot/width.ts';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import { addObjectWalls } from '../physics/meshWalls.ts';
import { WallBuilder, type WallGrid } from '../physics/walls.ts';
import type { WalkWorld } from '../physics/walker.ts';
import { applyHeroTransform, HERO_SPAWN_OFFSET_M, heroModelUrl, heroTransform } from './heroPlace.ts';
import { anchorHeight, frameHeightAt, type HeightFn, type TileHeights } from './heroFrame.ts';
import { tileFile } from './tileFetch.ts';
export { applyHeroTransform, HERO_SPAWN_OFFSET_M, heroModelUrl, heroSpawn, heroTransform, type HeroTransform } from './heroPlace.ts';
export { frameHeightAt, type HeightFn } from './heroFrame.ts';

/** The cards that print the records' pictures, in the order of the prints (a print no card shows takes no room), where they stand in their hero. */
function cardsOf(root: THREE.Object3D, records: readonly PrintRecord[], detail: number | readonly number[]): DetailCard[] {
  const nth = new Map<unknown, number>(), cards: { spots: DetailCard['spots']; full: number }[] = [], meshes: Parameters<typeof spotsOf>[0][number][][] = [];
  for (const r of records) {
    if (r.outline || r.sig.startsWith('canvas:')) continue;
    if (r.canvas) nth.set(r.canvas, cards.length);
    cards.push({ spots: [], full: 0 });
    meshes.push([]);
  }
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
      const image = (m as THREE.MeshLambertMaterial).map?.image as HTMLCanvasElement | undefined, i = nth.get(image);
      if (i === undefined) continue;
      const k = typeof detail === 'number' ? detail : detail[i] ?? 1;
      meshes[i]!.push({ position: mesh.geometry.getAttribute('position').array, index: mesh.geometry.index?.array, matrix: mesh.matrixWorld.elements });
      cards[i]!.full = (image!.width * image!.height) / (k * k) * BYTES_PER_PIXEL;
    }
  });
  cards.forEach((c, i) => { c.spots = spotsOf(meshes[i]!); });
  return cards;
}

/** How far from a hero's anchor the terrain it stands on is taken (m): its stairs and terraces reach a few hundred metres at most. */
const HERO_GROUND_M = 250;
/** A paper hero whose ground (its footprint) is this near the player (m) is part of the start: `update` settles when these stand, and the far ones follow. */
export const NEAR_HERO_M = HERO_SPAWN_OFFSET_M; // a `?hero=` start stands this far from the anchor
/** A hero whose ground is this near the player (m) is built at once, during the loading screen too: the player sees its empty place. */
export const SOON_HERO_M = 350;
/** On a phone a landmark is built within `BUILD_HERO_M` of the player and dropped beyond `DROP_HERO_M` (m); the gap between keeps a player at the limit from having it built again and again. */
export const BUILD_HERO_M = 350, DROP_HERO_M = 450;
/** A phone holds this many landmarks in full, the nearest ones; a held one gives way only to one `HELD_EDGE_M` nearer (m). */
const PHONE_FULL = 2, HELD_EDGE_M = 50;
/**
 * A phone sharpens only the landmark the player is at, and no further than this; it starts a print no sooner than
 * `PRINT_PAUSE_MS` after the last, except to build that one. One print costs some hundred MB until it is collected,
 * and prints in a row stack. Neither rule applies behind the loading screen: the first builds are small (`FAR_DETAIL`), and the screen waits for them.
 */
export const PHONE_SHARPEST = DETAILS[1], PRINT_PAUSE_MS = 5000;
/** A stand-in gets its walls this near: a fast car can reach it before the landmark is built (m). */
const STAND_IN_WALLS_M = 150;
/** How often a hero whose walls wait is looked at again (ms). */
const WALLS_RETRY_MS = 500;
/** How often the densities of the landmarks' cards are planned again (ms), and the change that is worth a new print: this share, and these bytes. */
const REFINE_MS = 1000;
/** How often a worker is asked for a sharper print that does not come, before the landmark is left as it is. */
const PRINT_TRIES = 3;
/** Where no worker prints at all, the one density of every landmark, printed here at its first build: the second for a phone's budget. */
const ALONE_DETAIL = 0.25, ALONE_SMALL_DETAIL = FLOOR_DETAIL;
/** Under a budget below `SMALL_BUDGET` (a phone's), no ground page or water print keeps a side above `SMALL_PAGE_PX`, and the bleed on a sheet is narrower. */
const SMALL_BUDGET = 300e6, SMALL_PAGE_PX = 512, SMALL_GUTTER_PX = 2;
/** What a print's pixel costs on its sheet: four bytes, a third more for the mips, and the room the shelves leave empty. */
const BYTES_PER_PIXEL = 4 * (4 / 3) * 1.4;
/** Heroes whose cards are printed at once: each holds its pictures until it is built, and the workers have other work. */
const PRINTS_AHEAD = 4;
/** Something that stands on the ground and would be trapped or thrown by walls appearing through it: a circle around it (m). */
export type Standing = { x: number; z: number; r: number };
/** Room left between a body and a hero's geometry before its walls go up around or beside it (m). */
const WALLS_MARGIN_M = 1;
/** A mesh flatter than this is paving a body stands on, not something that closes on it (m). */
const FLAT_M = 0.3;

/** A triangle of a hero, seen from above. */
type Face = [THREE.Vector2, THREE.Vector2, THREE.Vector2];
/** A face that starts lower than this over the hero's ground stops a walker; a lintel over a door does not (m). */
const HEAD_M = 1.8;
/** The side of a square of the plan on which the way out of a hero is sought (m). */
const WAY_M = 0.5;

/** The sides of an outline. */
const sides = (ring: readonly THREE.Vector2[]): [THREE.Vector2, THREE.Vector2][] => ring.map((a, i) => [a, ring[(i + 1) % ring.length]!]);

/** Whether a point lies where a walker could not get out of `box` past the walls `edges`: a court with no way in. */
function enclosed(box: THREE.Box2, edges: [THREE.Vector2, THREE.Vector2][]): (x: number, z: number) => boolean {
  if (box.isEmpty()) return () => false;
  const x0 = box.min.x - 2 * WAY_M, z0 = box.min.y - 2 * WAY_M;
  const w = Math.ceil((box.max.x - x0) / WAY_M) + 3, h = Math.ceil((box.max.y - z0) / WAY_M) + 3;
  const cells = new Uint8Array(w * h); // 0 free and not reached, 1 wall, 2 reached from outside
  const p = new THREE.Vector2();
  for (const [a, b] of edges) {
    for (let i = 0, n = Math.ceil(a.distanceTo(b) / (WAY_M / 2)); i <= n; i++) {
      p.lerpVectors(a, b, n ? i / n : 0);
      cells[Math.floor((p.y - z0) / WAY_M) * w + Math.floor((p.x - x0) / WAY_M)] = 1;
    }
  }
  const open = [0];
  cells[0] = 2;
  while (open.length) {
    const at = open.pop()!, x = at % w;
    for (const to of [x > 0 ? at - 1 : -1, x < w - 1 ? at + 1 : -1, at - w, at + w]) {
      if (to >= 0 && to < cells.length && cells[to] === 0) { cells[to] = 2; open.push(to); }
    }
  }
  return (x, z) => {
    const i = Math.floor((x - x0) / WAY_M), j = Math.floor((z - z0) / WAY_M);
    return i >= 0 && i < w && j >= 0 && j < h && cells[j * w + i] === 0;
  };
}

/**
 * Where the walls of a placed hero would be: whether a circle on the ground touches one of its standing faces or solids,
 * lies under a terrace, or stands where they would shut him in. Flat paving is ground, not a wall.
 */
export function heroReach(group: THREE.Object3D, built: Pick<PaperHero, 'solids' | 'heightAt'>): (x: number, z: number, r: number) => boolean {
  group.updateMatrixWorld(true);
  const toHero = group.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), box = new THREE.Box2(), p = new THREE.Vector2();
  const faces: Face[] = [], low: Face[] = []; // the collision triangles that stand up, seen from above; those low enough to stop a walker
  let shut: ((x: number, z: number) => boolean) | undefined;
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q.userData.noCollide) return;
    m.multiplyMatrices(toHero, mesh.matrixWorld);
    const pos = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
    for (let i = 0, n = index?.count ?? pos.count; i + 2 < n; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(m)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      if (Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) < FLAT_M) continue;
      const face: Face = [new THREE.Vector2(a.x, a.z), new THREE.Vector2(b.x, b.z), new THREE.Vector2(c.x, c.z)];
      faces.push(face);
      if (Math.min(a.y, b.y, c.y) < HEAD_M) low.push(face);
    }
  });
  for (const f of faces) for (const q of f) box.expandByPoint(q);
  for (const s of built.solids) for (const [x, z] of s.ring) box.expandByPoint(p.set(x, z));
  const side = new THREE.Line3(), at = new THREE.Vector3(), near = new THREE.Vector3();
  const nearEdge = (q: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2, reach: number) =>
    side.set(v.set(a.x, 0, a.y), near.set(b.x, 0, b.y)).closestPointToPoint(at.set(q.x, 0, q.y), true, near).distanceTo(at) <= reach;
  return (x, z, r) => {
    v.set(x, group.position.y, z).applyMatrix4(toHero);
    const q = new THREE.Vector2(v.x, v.z), reach = r + WALLS_MARGIN_M;
    if ((built.heightAt(q.x, q.y) ?? 0) > FLAT_M) return true;
    if (box.distanceToPoint(q) > reach) return false;
    shut ??= enclosed(box, [...low.flatMap(sides), ...built.solids.flatMap((s) => sides(s.ring.map((c) => new THREE.Vector2(...c))))]);
    if (shut(q.x, q.y)) return true;
    return built.solids.some((s) => insideRing(s.ring, q.x, q.y) || s.ring.some((a, i) => nearEdge(q, new THREE.Vector2(...a), new THREE.Vector2(...s.ring[(i + 1) % s.ring.length]!), reach)))
      || faces.some(([a, b, c]) => nearEdge(q, a, b, reach) || nearEdge(q, b, c, reach) || nearEdge(q, c, a, reach));
  };
}

/** A point on the ground (m, east and south of the city origin). */
type Ground = { x: number; z: number };

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  releaseSheets(group);
  group.removeFromParent();
}

/** How far the ground a hero stands on reaches from its anchor (m): the farthest corner of its footprint. */
function reachOf(hero: ManifestHero): number {
  return Math.max(0, ...((hero.footprint ?? []) as [number, number][]).map(([x, z]) => Math.hypot(x, z))) * hero.scale;
}

/** How far a point is from the ground a hero stands on (m): from its anchor, less the reach of its footprint; 0 or less is on it. */
function gapTo(hero: ManifestHero, from: Ground): number {
  const a = lonLatToLocal(hero.lon, hero.lat);
  return Math.hypot(a.x - from.x, a.z - from.z) - reachOf(hero);
}

/**
 * The landmarks of `slugs` that a player at `from` is at, the one to sharpen first: those whose ground holds him, the smallest
 * first (a temple in a square before the square); with none, the nearest within `NEAR_HERO_M`.
 */
export function atPlayer(slugs: Iterable<string>, heroes: Manifest['heroes'], from: Ground): string[] {
  const by = [...slugs].map((slug) => ({ slug, gap: gapTo(heroes[slug]!, from), reach: reachOf(heroes[slug]!) }));
  const holds = by.filter((h) => h.gap <= 0).sort((a, b) => a.reach - b.reach);
  const near = by.filter((h) => h.gap <= NEAR_HERO_M).sort((a, b) => a.gap - b.gap).slice(0, 1);
  return (holds.length ? holds : near).map((h) => h.slug);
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
  /** A phone's: the masses that stand where a landmark is not built, each in the world's frame; those with walls; the one mesh. */
  private masses = new Map<string, THREE.BufferGeometry | null>();
  private walled = new Map<string, THREE.Mesh>();
  private standIns?: StandInMesh;
  /** Where the player is being taken: what is near it is kept while he is on the way. */
  private bound?: Ground;
  /** When the last build or second print ended. */
  private printedAt = 0;

  /**
   * `paper`: the paper textures a hero built from a recipe is printed on; `physics`: the rigid-body world, which collides with paper
   * heroes for the vehicles; `walk`: the walls the hero on foot is stopped by (his terraces and stairs are the ground, through `surfaceAt`).
   */
  constructor(private scene: THREE.Scene, private worldBase: string, private manifest: Manifest, private heightAt: HeightFn, private opts: { paper?: PaperTextures; physics?: Pick<PhysicsHost, 'addHero' | 'removeHero'>; walk?: WalkWorld; /** The loaded terrain tiles that touch a circle: the ground the print worker lays a hero's stairs on, as this thread will. */ heights?: (x: number, z: number, r: number) => TileHeights[]; /** What the player stands or sits in, once placed: a hero that appears through it gets its walls and surfaces after it has left. */ bodies?: () => Standing[]; /** Take away the parked vehicles the walls would go through: nobody moves them. */ clear?: (touches: (x: number, z: number, r: number) => boolean) => void; /** The walls wait: the player's own things may be moved out of their way. */ waiting?: (touches: (x: number, z: number, r: number) => boolean) => void; /** The most bytes of texture the paper heroes may hold: they are printed coarse and sharpened near the player. Absent: full. */ budget?: number; /** Where the player is: the nearest heroes are built first, and only those within `NEAR_HERO_M` are waited for. Absent: all are. */ focus?: () => Ground; /** Resolves when the game is up: a hero that is not near is built after it. */ later?: Promise<void>; /** Print in the worker even while the game still prints on this thread. */ worker?: boolean; /** Link a hero's programs and send its textures to the GPU before it is shown, a little a frame. */ precompile?: (o: THREE.Object3D) => Promise<void> } = {}) {
    this.up = !opts.later;
    if (opts.budget && opts.budget < SMALL_BUDGET && opts.focus) this.standIns = new StandInMesh(scene);
    if (opts.budget) setInterval(() => void this.refine(), REFINE_MS);
    void opts.later?.then(() => { this.up = true; void this.drain(); });
  }
  private built = new Map<string, PaperHero>();
  /** Placed heroes whose walls, colliders and walk surface wait for a body to get out of the way. */
  private unclosed = new Set<string>();
  /** The cards of the placed paper heroes and the density each is printed at (kept only under a budget). */
  private detail = new Map<string, { cards: DetailCard[]; detail: number[] }>();
  /** The ground each paper hero was built on, as it was asked for: a print made again later must stand exactly where the first does. */
  private grounds = new Map<string, { tiles?: TileHeights[]; heights: Map<string, number | undefined> }>();
  /** The prints asked for ahead of their build: the workers draw the cards of several heroes side by side while this thread builds one. */
  private printing = new Map<string, Promise<PrintRecord[] | undefined>>();

  /** How often the worker has failed to print a landmark again. */
  private tries = new Map<string, number>();
  /** The density a landmark is first built at, and the smallest it is printed at. */
  private floor(): number { return this.opts.budget && this.opts.budget < SMALL_BUDGET ? FAR_DETAIL : FLOOR_DETAIL; }

  /**
   * `at`: where the player is being taken, when that is not where `focus` says he is.
   * Starts loading every hero whose manifest `tile` is in `loaded` and whose anchor height is available (heightAt not undefined);
   * removes+disposes heroes whose tile is no longer loaded (they may load again later). Returns a promise that settles when the
   * heroes near the player (all of them without `focus`) have loaded; it never rejects.
   */
  update(loaded: ReadonlyMap<string, unknown>, at?: Ground): Promise<void> {
    this.loaded = loaded;
    if (at) this.bound = at;
    const focus = this.opts.focus && (at ?? this.opts.focus());
    /** A phone: how far a hero is from the player, or from where he is being taken, whichever is nearer. */
    const away = (slug: string) => (this.standIns ? Math.min(this.gap(slug, focus!), this.bound ? this.gap(slug, this.bound) : Infinity) : 0);
    const held = (slug: string) => this.placed.has(slug) || this.queue.has(slug) || this.inFlight.has(slug);
    const full = this.standIns && new Set(Object.keys(this.manifest.heroes)
      .filter((slug) => loaded.has(this.manifest.heroes[slug]!.tile) && !this.failed.has(slug))
      .map((slug) => ({ slug, gap: away(slug), held: held(slug) }))
      .filter((h) => h.gap <= (h.held ? DROP_HERO_M : BUILD_HERO_M))
      .sort((a, b) => a.gap - (a.held ? HELD_EDGE_M : 0) - (b.gap - (b.held ? HELD_EDGE_M : 0)))
      .slice(0, PHONE_FULL).map((h) => h.slug));
    const gone = (slug: string) => !loaded.has(this.manifest.heroes[slug]!.tile) || (full && !full.has(slug));
    for (const [slug, g] of this.placed) if (gone(slug)) this.remove(slug, g);
    for (const slug of this.queue) if (gone(slug)) this.finish(slug);
    const waited: Promise<void>[] = [];
    for (const [slug, hero] of Object.entries(this.manifest.heroes)) {
      if (!loaded.has(hero.tile) || this.placed.has(slug) || this.failed.has(slug)) continue;
      if (hero.paper && full && !full.has(slug)) continue;
      const a = lonLatToLocal(hero.lon, hero.lat);
      const gap = focus ? this.gap(slug, focus) : 0, near = gap <= NEAR_HERO_M;
      let done: Promise<void> | undefined = this.waits.get(slug)?.done;
      if (!done && !this.inFlight.has(slug) && this.heightAt(a.x, a.z) !== undefined) done = hero.paper ? this.enqueue(slug) : this.load(slug, hero);
      if (done && near) waited.push(done);
      if (gap <= SOON_HERO_M && this.queue.has(slug)) this.urgent.add(slug);
    }
    this.stand(focus);
    this.wake();
    void this.drain();
    return Promise.all(waited).then(() => { if (at && this.bound === at) this.bound = undefined; });
  }

  /**
   * Settles when every paper hero asked for within `SOON_HERO_M` of the player is built, or given up: `update` waits only for the
   * one beside him, and the others are what he sees from there.
   */
  soon(): Promise<void> {
    const focus = this.opts.focus?.();
    const near = [...this.waits].filter(([slug]) => !focus || this.gap(slug, focus) <= SOON_HERO_M);
    return Promise.all(near.map(([, wait]) => wait.done)).then(() => undefined);
  }

  /** Take a placed hero out of the scene, the physics and the walk. */
  private remove(slug: string, group: THREE.Group): void {
    this.opts.physics?.removeHero(slug); this.opts.walk?.remove(`hero:${slug}`);
    this.built.delete(slug); this.unclosed.delete(slug); this.placed.delete(slug); this.detail.delete(slug); this.grounds.delete(slug);
    disposeGroup(group);
    this.stand(this.opts.focus?.()); // in the same frame as the landmark goes: never bare ground
  }

  /** A phone: a mass for every landmark of a tile that is in and is not placed, with walls for those the player is near. */
  private stand(focus: Ground | undefined): void {
    if (!this.standIns) return;
    const shown = new Map<string, THREE.BufferGeometry>();
    for (const [slug, hero] of Object.entries(this.manifest.heroes)) {
      const want = !!hero.paper && this.loaded.has(hero.tile) && !this.placed.has(slug);
      let mass = this.masses.get(slug);
      if (want && mass === undefined) {
        const a = lonLatToLocal(hero.lon, hero.lat);
        if (this.heightAt(a.x, a.z) === undefined) continue;
        const t = heroTransform(hero, this.heightAt), local = frameHeightAt(hero, this.heightAt);
        mass = standInGeometry(hero.paper, (x, z) => local(x, z) ?? 0) ?? null;
        mass?.applyMatrix4(new THREE.Matrix4().makeRotationY(t.rotationY).scale(new THREE.Vector3(t.scale, t.scale, t.scale)).setPosition(t.position.x, t.position.y, t.position.z));
        this.masses.set(slug, mass);
      }
      if (want && mass) shown.set(slug, mass);
      const near = want && !!mass && !!focus && this.gap(slug, focus) <= STAND_IN_WALLS_M;
      const wall = this.walled.get(slug);
      if (near && !wall) this.wall(slug, mass!);
      else if (!want && wall) { this.walled.delete(slug); this.opts.walk?.remove(`standin:${slug}`); this.opts.physics?.removeHero(`standin:${slug}`); }
    }
    this.standIns.show(shown);
  }

  /** Walls and a collider for a stand-in, unless a body of the player's is where they would go: asked again at the next update. */
  private wall(slug: string, mass: THREE.BufferGeometry): void {
    const mesh = new THREE.Mesh(mass);
    const touches = heroReach(mesh, { heightAt: () => null, solids: [] });
    if (this.opts.bodies?.().some((b) => touches(b.x, b.z, b.r))) return;
    this.walled.set(slug, mesh);
    this.opts.clear?.(touches);
    this.opts.physics?.addHero(`standin:${slug}`, mesh);
    this.opts.walk?.set(`standin:${slug}`, heroWalls(mesh, []));
  }

  /** The GPU lost the paper heroes' sheets, which only it held: build them again, in the order of any build (nearest first, one at a time). */
  reprint(): void {
    for (const [slug, g] of this.placed) if (this.manifest.heroes[slug]!.paper) this.remove(slug, g);
    void this.update(this.loaded);
  }

  /** `gapTo` a hero of the manifest. */
  private gap(slug: string, from: Ground): number {
    return gapTo(this.manifest.heroes[slug]!, from);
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
    // the far ones wait while one around the player is still to come: it gets the workers and this thread
    const next = () => (this.up && !this.urgent.size ? this.queue : this.urgent);
    for (let from = next(); from.size; from = next()) {
      if (!this.standIns || !this.up) this.printAhead(from); // in play a phone prints one at a time; the loading screen waits for these, so they go side by side
      const slug = await this.readiest(from);
      if (slug === undefined) continue;
      const wait = this.printedAt + PRINT_PAUSE_MS - Date.now(), player = this.opts.focus?.();
      if (this.standIns && this.up && wait > 0 && player && this.gap(slug, player) > NEAR_HERO_M) {
        // until the pause is over, or the queue changes: the player may have come to one
        await new Promise<void>((resolve) => { const t = setTimeout(resolve, wait); this.wake = () => { clearTimeout(t); resolve(); }; });
        continue;
      }
      this.queue.delete(slug);
      // a build that throws costs its own landmark only, until the next update asks for it again
      await this.buildPaper(slug, this.manifest.heroes[slug]!).catch((e) => console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)}`));
      this.finish(slug);
      this.printedAt = Date.now();
      await nextFrame();
    }
    this.building = false;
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
  private print(slug: string, detail: number | number[] | undefined = this.opts.budget ? this.floor() : undefined): Promise<PrintRecord[] | undefined> {
    let printed = this.printing.get(slug);
    if (printed) return printed;
    const hero = this.manifest.heroes[slug]!;
    const recipe = PaperRecipe.safeParse(hero.paper); // a recipe that does not parse is reported by the build
    if (!this.opts.paper || !recipe.success) return Promise.resolve(undefined);
    // a print that cannot even be asked for is one that failed: the build draws its cards itself
    const asked = (async () => {
      // the worker prints on the same ground the build will stand on, so its cards are taken from the record
      const at = lonLatToLocal(hero.lon, hero.lat);
      const tiles = this.grounds.get(slug)?.tiles ?? this.opts.heights?.(at.x, at.z, HERO_GROUND_M);
      this.ground(slug).tiles = tiles;
      return prints.prepare({ kind: 'hero', slug, recipe: recipe.data, footprint: hero.footprint as [number, number][] | undefined, frame: { lat: hero.lat, lon: hero.lon, rotationDeg: hero.rotationDeg }, tiles, ...(detail === undefined ? {} : { detail }) }, this.opts.worker, !!this.standIns && !this.up); // the loading screen of a phone waits for it: shared between the workers
    })().catch((e) => { console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)}`); return undefined; });
    printed = asked;
    this.printing.set(slug, printed);
    return printed;
  }

  /** A hero's page and sheets from its printed cards, or undefined if its tile went while they were made (`again`: it stands already). */
  private async make(slug: string, hero: ManifestHero, paper: PaperTextures, recipe: PaperRecipe, records: PrintRecord[] | undefined, detail: number | number[] | undefined, again = false): Promise<{ built: PaperHero; sheets: THREE.Group; cards: DetailCard[] } | undefined> {
    const gone = () => !this.loaded.has(hero.tile) || this.placed.has(slug) !== again;
    if (gone()) { if (records) releasePrints(records); return; }
    const footprint = hero.footprint as [number, number][] | undefined;
    const { heights } = this.ground(slug);
    const heightAt: HeightFn = (x, z) => { const key = `${x},${z}`; if (!heights.has(key)) heights.set(key, this.heightAt(x, z)); return heights.get(key); };
    const build = () => buildPaperHero(recipe, { paper, footprint, heightAt: frameHeightAt(hero, heightAt), anchorHeight: anchorHeight(hero, heightAt) });
    const small = !!this.opts.budget && this.opts.budget < SMALL_BUDGET;
    // No worker at all: the cards are drawn here, once, and never again, as a print on this thread stops the game.
    const alone = !records && detail !== undefined && !prints.available;
    setPrintDetail(alone ? (small ? ALONE_SMALL_DETAIL : ALONE_DETAIL) : detail ?? null); // for what the record does not answer
    let built: PaperHero;
    try {
      if (records) built = prints.replay(records, build).result;
      else if (detail === undefined || alone) built = build();
      else { // the worker's print did not come: drawn here at its smallest, and noted so that the worker is asked again for more
        const here = recordPrints(build, (c) => c as unknown as ImageBitmap);
        built = here.result;
        records = here.records.map((r) => ({ ...r, canvas: r.image as unknown as HTMLCanvasElement }));
      }
    } finally { setPrintDetail(null); }
    const cards = detail === undefined || !records ? [] : cardsOf(built.group, records, detail);
    // A landmark is hundreds of cards, each three draws with its own prints: what is drawn is its cards on a few sheets.
    // The cards stay in the group, hidden, for what reads them (the walk's collision, the walls, the perches).
    const sheets = await sheetsOfPaced(built.group, paper, paceByFrame(8), undefined, small ? SMALL_GUTTER_PX : undefined);
    if (gone()) { releaseSheets(sheets); return; }
    if (small) shrinkPages(sheets, SMALL_PAGE_PX);
    sheets.userData.bytes = sheetBytes(sheets); // while the canvases still have their size
    stripPrints(built.group, paper, sheets);
    freeSheetsAfterUpload(sheets);
    return { built, sheets, cards };
  }

  private ground(slug: string): { tiles?: TileHeights[]; heights: Map<string, number | undefined> } {
    let g = this.grounds.get(slug);
    if (!g) { g = { heights: new Map() }; this.grounds.set(slug, g); }
    return g;
  }

  /** Cards as they stand in the world, from how they stand in their hero. */
  private placeCards(cards: DetailCard[], group: THREE.Object3D): DetailCard[] {
    group.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    return cards.map((c) => ({ full: c.full, spots: c.spots.map((s) => { v.set(s.x, 0, s.z).applyMatrix4(group.matrixWorld); return { x: v.x, z: v.z, r: s.r }; }) }));
  }

  /** Print again, one at a time, the landmark whose cards are farthest from the densities planned for where the player is now. */
  private async refine(): Promise<void> {
    const focus = this.opts.focus?.();
    if (!this.opts.budget || !this.opts.paper || !focus || this.building || !this.up || this.queue.size || this.urgent.size) return;
    const here = this.standIns && atPlayer(this.placed.keys(), this.manifest.heroes, focus);
    if (here && (!here.length || Date.now() - this.printedAt < PRINT_PAUSE_MS)) return;
    // the pages beside the sheets are not printed again, and take their part of the budget first
    let room = this.opts.budget;
    // and so does what the sheets take over their cards' own pictures (bleed, the empty ends of shelves)
    for (const [slug, g] of this.placed) {
      const now = this.detail.get(slug);
      room -= pageBytes(g) + Math.max(0, ((g.children[0]?.userData.bytes as number | undefined) ?? 0) - (now ? detailBytes(now.cards, now.detail) : 0));
    }
    const plan = planDetail(this.detail, focus, room, this.floor());
    let next: ReturnType<typeof nextPrint>;
    if (!here) next = nextPrint(this.detail, plan, room);
    // a phone: only one the player is at changes, and the next of them when that one has nothing left to print
    else for (const at of here) {
      const only = new Map([...this.detail].map(([slug, now]) => [slug, slug === at ? plan.get(slug)!.map((k) => Math.min(k, PHONE_SHARPEST)) : [...now.detail]]));
      if ((next = nextPrint(this.detail, only, room))) break;
    }
    if (!next) return;
    const { slug, detail } = next, hero = this.manifest.heroes[slug]!, group = this.placed.get(slug)!;
    this.building = true;
    try {
      const recipe = PaperRecipe.parse(hero.paper);
      const printed = this.print(slug, detail);
      this.printing.delete(slug);
      const records = await printed;
      if (!records) { // asked again at the next turn, a few times
        const failed = (this.tries.get(slug) ?? 0) + 1;
        this.tries.set(slug, failed);
        if (failed >= PRINT_TRIES) this.detail.delete(slug);
        return;
      }
      this.tries.delete(slug);
      const made = await this.make(slug, hero, this.opts.paper, recipe, records, detail, true);
      if (!made) return;
      made.built.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); // the cards in the scene stand for these
      made.sheets.userData.noCollide = true;
      await this.opts.precompile?.(made.sheets).catch(() => undefined);
      const state = this.detail.get(slug);
      if (!state || this.placed.get(slug) !== group) { disposeGroup(made.sheets); return; }
      // the new sheets come in the same frame as the old go: never a frame without
      const old = group.children[0]!, rest = group.children.slice(1);
      const frozen = isFrozen(group); // a placed hero's matrices are no longer worked out: the new sheets need theirs once
      if (frozen) thaw(group);
      group.clear();
      group.add(made.sheets, ...rest);
      if (frozen) freezeStatic(group);
      disposeGroup(old);
      state.detail = detail;
    } catch (e) {
      console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.printedAt = Date.now();
      this.building = false;
      void this.drain();
    }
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
      const made = await this.make(slug, hero, paper, recipe, await printed, this.opts.budget ? this.floor() : undefined);
      if (!made) return;
      const { built, sheets, cards } = made;
      sheets.userData.noCollide = true;
      built.group.visible = false; built.group.userData.noSweep = true;
      const group = new THREE.Group(); group.name = `hero:${slug}`; group.add(sheets, built.group);
      applyHeroTransform(group, heroTransform(hero, this.heightAt));
      // a failed warm-up leaves the work to the first frame that draws it
      await this.opts.precompile?.(group).catch(() => undefined);
      if (!this.loaded.has(hero.tile) || this.placed.has(slug)) { releaseSheets(sheets); return; }
      this.scene.add(group);
      this.placed.set(slug, group); this.built.set(slug, built);
      this.stand(this.opts.focus?.());
      if (cards.length) this.detail.set(slug, { cards: this.placeCards(cards, group), detail: cards.map(() => this.floor()) });
      this.unclosed.add(slug);
      this.close(slug, group, built.solids, heroReach(group, built));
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
  private close(slug: string, group: THREE.Group, solids: PaperHero['solids'], touches: ReturnType<typeof heroReach>): void {
    if (this.placed.get(slug) !== group) return; // its tile left while the walls waited
    if (this.opts.bodies?.().some((b) => touches(b.x, b.z, b.r))) {
      this.opts.waiting?.(touches);
      setTimeout(() => this.close(slug, group, solids, touches), WALLS_RETRY_MS);
      return;
    }
    this.unclosed.delete(slug);
    this.opts.clear?.(touches);
    this.opts.physics?.addHero(slug, group, solids);
    this.opts.walk?.set(`hero:${slug}`, heroWalls(group, solids));
  }

  private async load(slug: string, hero: ManifestHero): Promise<void> {
    if (!hero.sha256) { this.failed.add(slug); console.warn(`hero ${slug}: neither a paper recipe nor a model`); return; }
    // a model file: a legacy hero, rebuilt as paper by its hero card
    const url = heroModelUrl(this.worldBase, slug, hero.sha256);
    this.inFlight.add(slug);
    try {
      const file = await tileFile(url, (r) => r.arrayBuffer(), { wanted: () => this.loaded.has(hero.tile) });
      if (!file) { this.failed.add(slug); console.warn(`hero ${slug}: HTTP 404 ${url}`); return; }
      const model = (await this.gltf.parseAsync(file, '')).scene;
      const group = new THREE.Group(); group.name = `hero:${slug}`; group.add(model);
      if (!this.loaded.has(hero.tile)) { disposeGroup(group); return; }
      applyHeroTransform(group, heroTransform(hero, this.heightAt));
      group.traverse((m) => { if (m instanceof THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; } });
      this.scene.add(group);
      this.placed.set(slug, group);
    } catch (e) {
      if (!this.loaded.has(hero.tile)) return; // its tile left while it was waited for: asked again when the tile is back
      this.failed.add(slug); console.warn(`hero ${slug}: ${e instanceof Error ? e.message : String(e)} ${url}`);
    } finally {
      this.inFlight.delete(slug);
    }
  }
}
