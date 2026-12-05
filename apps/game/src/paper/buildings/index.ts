/**
 * Paper buildings: printed facades and roofs, the rise on a crease, and the plain card of the far ring.
 * `BuildingPaper` owns the shared prints, materials and rise clock; the tile loader dresses each tile's buildings with
 * it and the streamer arms and folds them (docs/paper-spec.md, TYPES and MOTION).
 */
import * as THREE from 'three';
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { PrintAtlas, roofKindFor } from './atlas.ts';
import { armFold, armRise, armStanding, bakeTile, installStatic, classifyBuildings, type BuiltTile } from './bake.ts';
import { dressRequest, runDress, type DressResult, type WallParts } from '../../world/dressJob.ts';
import { tileWork } from '../../world/tileWork.ts';
import { facadeRoofMaterial, facadeWallMaterial, plainBuildingMaterial, risingDepthMaterial } from './material.ts';
import { FACADE_STYLES, ROOF_KINDS } from './prints.ts';
import { RiseClock } from './rise.ts';
import { stylesOf } from '../../world/lod1.ts';

export { armFold, armRise, armStanding, bakeTile, chooseVariants, type BuiltTile } from './bake.ts';
export { groupBuildings, type BuildingGroup } from './groups.ts';
export { PrintAtlas } from './atlas.ts';
export * from './rise.ts';
export { BANDS, CELL_M, FACADE_STYLES, ROOF_KINDS, VARIANTS, paintFacade, paintRoof } from './prints.ts';

/** What `dress` can be asked for besides the buildings. */
export interface DressOpts {
  /** Work out the walls the hero on foot is stopped by (streets: the lanes of the nav graph, 4 floats each, world metres, which no wall stands in). */
  walls?: { streets: ArrayLike<number> };
  /** Where the walls go (grid parts, to be wrapped by `WallGrid`). */
  out?: DressOut;
  /** Runs a step that touches the scene (default: at once). */
  light?: <T>(fn: () => T) => Promise<T>;
}
export interface DressOut { outline?: WallParts; kept?: WallParts }

const _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _s = new THREE.Sphere();

export class BuildingPaper {
  readonly rise = new RiseClock();
  readonly atlas: PrintAtlas;
  readonly wall: THREE.MeshLambertMaterial;
  readonly roof: THREE.MeshLambertMaterial;
  readonly plain: THREE.MeshLambertMaterial;
  private depthWall: THREE.MeshDepthMaterial;
  private depthRoof: THREE.MeshDepthMaterial;
  /** The dressed tiles that are in the scene (rising, standing or folding). */
  readonly active = new Set<BuiltTile>();

  constructor(paper: PaperTextures, renderer?: THREE.WebGLRenderer) {
    this.atlas = new PrintAtlas(renderer);
    this.wall = facadeWallMaterial(paper, this.atlas, this.rise);
    this.roof = facadeRoofMaterial(paper, this.atlas, this.rise);
    this.plain = plainBuildingMaterial(paper);
    this.depthWall = risingDepthMaterial('wall', this.rise);
    this.depthRoof = risingDepthMaterial('roof', this.rise);
  }

  /**
   * Paint every facade and roof print now, before the first frame. A free camera that zooms in from far out would
   * otherwise bake them on the way down, each a 100-200 ms block while it moves; baked here they are a one-off 2-3 s
   * under the loading screen.
   */
  async prewarm(pace: () => Promise<void> = () => new Promise<void>((r) => setTimeout(r, 0)), background = false): Promise<void> {
    const styles = FACADE_STYLES.map((_, i) => i), kinds = ROOF_KINDS.map((_, i) => i);
    await this.atlas.ensure(styles, kinds, pace, background);
  }

  /**
   * Dress a loaded tile's building meshes. Full detail (lod 0): printed, rising, casting shadows; the prints the tile
   * needs are painted first (yielding between prints). The far ring gets plain card. A preview (`'preview'`, the LOD-1
   * variant standing in for a full tile that has not arrived) gets plain card walls and printed roofs, standing. The
   * arithmetic (the buildings, their variants, the walls to walk into) is done in a worker where there is one; `light`
   * runs each step that touches the scene (the loader starts it on a frame of its own).
   */
  async dress(meshes: THREE.Mesh[], originX: number, originZ: number, lod: 0 | 1 | 'preview', opts: DressOpts = {}): Promise<BuiltTile | undefined> {
    const light = opts.light ?? (<T>(fn: () => T) => Promise.resolve(fn()));
    if (lod === 'preview') {
      const roofs = meshes.filter((m) => m.userData.layer === 'roofs');
      const kinds = new Set<number>();
      for (const m of roofs) for (const s of stylesOf(m)) { const name = FACADE_STYLES[s] ?? 'rcc_unfinished'; kinds.add(roofKindFor(name, name === 'tile_roof')); }
      await this.atlas.ensure([], kinds);
      return light(() => {
        for (const m of meshes) {
          m.castShadow = true; m.receiveShadow = true;
          if (m.userData.layer === 'roofs') { m.material = this.roof; m.customDepthMaterial = this.depthRoof; } else m.material = this.plain;
        }
        return undefined;
      });
    }
    if (lod !== 0) {
      return light(() => { for (const m of meshes) { m.material = this.plain; m.castShadow = true; m.receiveShadow = true; } return undefined; });
    }
    const { walls, roofs } = classifyBuildings(meshes);
    const origin = { x: originX, z: originZ };
    let result: DressResult | undefined = tileWork.available ? await tileWork.dress(dressRequest(meshes, origin, opts.walls, true)) : undefined;
    // Without a worker the same job runs here, in a step of its own.
    if (!result) result = await light(() => runDress(dressRequest(meshes, origin, opts.walls, false)));
    const bake = result.bake;
    if (opts.out) { opts.out.outline = result.outline; opts.out.kept = result.kept; }
    if (!bake || (!walls && !roofs)) return light(() => { for (const m of meshes) m.material = this.plain; return undefined; });
    const styles = new Set(bake.grouping.groups.map((g) => g.style));
    const roofKinds = new Set(bake.grouping.groups.map((g) => roofKindFor(FACADE_STYLES[g.style] ?? 'rcc_unfinished', g.pitched)));
    await this.atlas.ensure(styles, roofKinds);
    return light(() => {
      const built = installStatic(walls, roofs, originX, originZ, bake);
      for (const [m, mat, depth] of [[built.walls, this.wall, this.depthWall], [built.roofs, this.roof, this.depthRoof]] as const) {
        if (!m) continue;
        m.material = mat; m.customDepthMaterial = depth; m.castShadow = true; m.receiveShadow = true;
      }
      armStanding(built);
      return built;
    });
  }

  /** Standing pieces in frame: the buildings whose bounding sphere meets the view (a wall at the frame's edge counts). */
  cardsInFrame(camera: THREE.Camera): number {
    camera.updateMatrixWorld();
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _f.setFromProjectionMatrix(_m);
    let n = 0;
    for (const b of this.active) {
      for (const g of b.grouping.groups) {
        _s.center.set(b.originX + g.cx, g.baseY + g.height / 2, b.originZ + g.cz);
        _s.radius = Math.max(g.radius, g.height / 2);
        if (_f.intersectsSphere(_s)) n++;
      }
    }
    return n;
  }
}

export { armFold as foldTile };
