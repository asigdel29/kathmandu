import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { BASE_ELEVATION_M, HEIGHTMAP_N, TILE_SIZE_M, tileOrigin, type TileId } from '@ktm/geo';
import type { LoadedTile } from '../world/TileLoader.ts';
import { CHUNK_TRIS, runSteps, triangleChunk, type BuildStep, type MeshChunk } from './chunks.ts';
export type { BuildStep } from './chunks.ts';

export class Physics {
  static async create(): Promise<Physics> { await RAPIER.init(); return new Physics(new RAPIER.World({ x: 0, y: -9.81, z: 0 })); }
  private colliders = new Map<TileId, RAPIER.Collider[]>();
  /** The build of each tile in progress: a step of a build that was removed or replaced finds another token (or none) and does nothing. */
  private tileBuilds = new Map<TileId, object>();
  private constructor(readonly world: RAPIER.World) {}

  step(dt: number): void { this.world.timestep = Math.min(dt, 1 / 30); this.world.step(); }

  /** One step of the world as it stands, with nothing moving yet: the engine's first step with colliders in it is slow (its code runs cold). */
  warm(): void { this.step(1 / 60); }

  /** The tile's colliders at once (what a test or a tool wants); the game builds them piece by piece (`tileSteps`). */
  addTile(tile: LoadedTile): void { runSteps(this.tileSteps(tile)); }

  /**
   * The pieces that build a tile's colliders, in order: the heightfield, then each building mesh as triangle meshes of a few thousand
   * triangles each (a tile's one mesh has some 40,000: built whole it holds the thread for 60 to 80 ms). Running them all is `addTile`.
   * `removeTile` (or a new `tileSteps` for the same tile) cancels the pieces not yet run.
   */
  tileSteps(tile: LoadedTile): BuildStep[] {
    const id = tile.id, token = {};
    this.tileBuilds.set(id, token);
    const alive = () => this.tileBuilds.get(id) === token;
    const list: RAPIER.Collider[] = [];
    this.colliders.set(id, list);
    const steps: BuildStep[] = [() => {
      if (!alive()) return;
      const o = tileOrigin(id);
      // Heightfield: Rapier wants column-major heights and a scale covering the whole extent; it is centred on the collider translation.
      // Rapier matrix rows run along local z and columns along local x, so element (row r = z index, col c = x index) lives at c * N + r.
      // height.f32 is row-major with rows north->south (z increasing) and columns west->east (x increasing).
      const n = HEIGHTMAP_N - 1;
      const heights = new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N);
      for (let r = 0; r < HEIGHTMAP_N; r++) for (let c = 0; c < HEIGHTMAP_N; c++) heights[c * HEIGHTMAP_N + r] = tile.height[r * HEIGHTMAP_N + c]! - BASE_ELEVATION_M;
      const hf = RAPIER.ColliderDesc.heightfield(n, n, heights, { x: TILE_SIZE_M, y: 1, z: TILE_SIZE_M }).setTranslation(o.x + TILE_SIZE_M / 2, 0, o.z + TILE_SIZE_M / 2);
      list.push(this.world.createCollider(hf));
    }];
    for (const mesh of tile.buildings ?? []) steps.push(...this.meshSteps(mesh, alive, list));
    return steps;
  }

  /** A building mesh in world space as pieces: its vertices moved in blocks, then each run of triangles a collider of its own. */
  private meshSteps(mesh: THREE.Mesh, alive: () => boolean, list: RAPIER.Collider[]): BuildStep[] {
    const pos = mesh.geometry.getAttribute('position');
    let out!: Float32Array, idx!: Uint32Array, remap!: Int32Array;
    const BLOCK = 30000;
    const steps: BuildStep[] = [() => {
      if (!alive()) return;
      mesh.updateMatrixWorld(true);
      out = new Float32Array(pos.count * 3);
      idx = mesh.geometry.index ? new Uint32Array(mesh.geometry.index.array) : new Uint32Array([...Array(pos.count).keys()]);
      remap = new Int32Array(pos.count).fill(-1);
    }];
    for (let from = 0; from < pos.count; from += BLOCK) steps.push(() => {
      if (!alive()) return;
      const v = new THREE.Vector3(), to = Math.min(pos.count, from + BLOCK);
      for (let i = from; i < to; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    });
    const tris = (mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3;
    for (let first = 0; first < tris; first += CHUNK_TRIS) steps.push(() => this.chunkStep(() => triangleChunk(out, idx, first, CHUNK_TRIS, remap), alive, list));
    return steps;
  }

  private chunkStep(chunk: () => MeshChunk, alive: () => boolean, list: RAPIER.Collider[]): void {
    if (!alive()) return;
    const c = chunk();
    if (c.indices.length) list.push(this.world.createCollider(RAPIER.ColliderDesc.trimesh(c.vertices, c.indices)));
  }

  removeTile(id: TileId): void { this.tileBuilds.delete(id); for (const c of this.colliders.get(id) ?? []) this.world.removeCollider(c, false); this.colliders.delete(id); }

  private heroColliders = new Map<string, RAPIER.Collider[]>();
  private heroBuilds = new Map<string, object>();
  /** A hero's colliders at once (see `heroSteps`). */
  addHero(slug: string, root: THREE.Object3D, solids: { ring: [number, number][]; height: number }[] = []): void { runSteps(this.heroSteps(slug, root, solids)); }

  /**
   * The pieces that build a paper hero's colliders: every card under `root` (not the ones marked `noCollide`: flags, finials, the printed page)
   * as triangle meshes, which carry the stair treads and the terrace lids the character walks on (a hero's cards run to hundreds of thousands
   * of triangles: pieces of a few thousand each), and each solid volume as a convex prism so the walk cannot slip between the slices of a dome.
   */
  heroSteps(slug: string, root: THREE.Object3D, solids: { ring: [number, number][]; height: number }[] = []): BuildStep[] {
    this.removeHero(slug);
    const token = {};
    this.heroBuilds.set(slug, token);
    const alive = () => this.heroBuilds.get(slug) === token;
    const list: RAPIER.Collider[] = [];
    this.heroColliders.set(slug, list);
    let verts!: Float32Array, idx!: Uint32Array, remap!: Int32Array;
    // the cards' triangles are counted by the first piece, which queues the pieces that build from them
    const gather: BuildStep = () => {
      if (!alive()) return;
      root.updateMatrixWorld(true);
      const vs: number[] = [], is: number[] = [], v = new THREE.Vector3();
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.noCollide) return;
        const pos = mesh.geometry.getAttribute('position'), base = vs.length / 3;
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); vs.push(v.x, v.y, v.z); }
        if (mesh.geometry.index) for (const i of mesh.geometry.index.array) is.push(base + i);
        else for (let i = 0; i < pos.count; i++) is.push(base + i);
      });
      verts = new Float32Array(vs); idx = new Uint32Array(is); remap = new Int32Array(vs.length / 3).fill(-1);
      const next: BuildStep[] = [];
      for (let first = 0; first < idx.length / 3; first += CHUNK_TRIS) next.push(() => this.chunkStep(() => triangleChunk(verts, idx, first, CHUNK_TRIS, remap), alive, list));
      next.push(() => {
        if (!alive()) return;
        const v2 = new THREE.Vector3();
        for (const s of solids) {
          const pts: number[] = [];
          for (const [x, z] of s.ring) for (const y of [-3, s.height]) { v2.set(x, y, z).applyMatrix4(root.matrixWorld); pts.push(v2.x, v2.y, v2.z); }
          const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
          if (hull) list.push(this.world.createCollider(hull));
        }
      });
      return next;
    };
    return [gather];
  }

  removeHero(slug: string): void { this.heroBuilds.delete(slug); for (const c of this.heroColliders.get(slug) ?? []) this.world.removeCollider(c, false); this.heroColliders.delete(slug); }

  /** World Y of the first surface straight below (x, fromY, z). New colliders join scene queries on the next step(). */
  castDown(x: number, z: number, fromY = 2000): number | undefined {
    const hit = this.world.castRay(new RAPIER.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 }), fromY + 10000, true);
    return hit ? fromY - hit.timeOfImpact : undefined;
  }
}
