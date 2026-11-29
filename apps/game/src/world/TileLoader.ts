import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { tileOrigin, type TileId } from '@ktm/geo';
import { Nav, Places, PropsFile, TileMeta, Transit, type Manifest } from '@ktm/schema';
import { groundPaper, PALETTE, printGround, type BuildingPaper, type BuiltTile, type PaperMaterials } from '../paper/index.ts';
import { createRoadMarkings, roadMaterialFor, type RoadMaterials } from './roadMarkings.ts';

export type Lod = 0 | 1 | 2; // 0 = everything + physics, 1 = terrain+buildings+roads, 2 = terrain only
export interface LoadedTile { id: TileId; lod: Lod; group: THREE.Group; meta: TileMeta; height: Float32Array; props?: PropsFile; nav?: Nav; /** Optional activity data of a full-detail tile (docs/contracts.md section 14); absent on tiles published without it. */ places?: Places; transit?: Transit; buildings?: THREE.Mesh[]; /** The dressed buildings of a full-detail tile (printed, rising). */ built?: BuiltTile }

/** Building, ground, road and river materials shared by every tile: the interim paper look (see paper/materials.ts). */
export interface SurfaceMaterials { buildings: BuildingPaper; terrain: THREE.Material; roads: RoadMaterials; water: THREE.Material }

export function createSurfaceMaterials(mats: PaperMaterials, buildings: BuildingPaper): SurfaceMaterials {
  const cream = mats.matte(PALETTE.plaster, { decal: true });
  const p = mats.paper;
  return {
    buildings,
    terrain: groundPaper(p, { color: '#ffffff', vertexColors: true, key: 'terrain' }),
    roads: {
      asphalt: groundPaper(p, { color: PALETTE.road, kerb: true, key: 'asphalt' }), unpaved: groundPaper(p, { color: '#C2B394', kerb: true, key: 'unpaved' }),
      pathDirt: groundPaper(p, { color: '#CDBF9E', key: 'dirt' }), pathCobble: groundPaper(p, { color: '#B09178', kerb: true, key: 'cobble' }),
      dash: cream, zebra: cream,
    },
    water: mats.matte(PALETTE.water),
  };
}

export class TileLoader {
  private gltf = new GLTFLoader();
  constructor(private base: string, private manifest: Manifest, private surfaces: SurfaceMaterials) {}

  private url(id: TileId, file: string): string { return `${this.base}tiles/${id}/${this.manifest.tiles[id]!.hash}/${file}`; }
  private async json<T>(id: TileId, file: string, schema: { parse(v: unknown): T }): Promise<T> { const r = await fetch(this.url(id, file)); if (!r.ok) throw new Error(`${file}: ${r.status}`); return schema.parse(await r.json()); }
  /** An optional artifact: undefined when the tile was published without it (404) or the file does not parse; the game goes on. */
  private async optional<T>(id: TileId, file: string, schema: { parse(v: unknown): T }): Promise<T | undefined> {
    try {
      const r = await fetch(this.url(id, file));
      if (!r.ok) return undefined;
      return schema.parse(await r.json());
    } catch (e) { console.warn(`tile ${id} ${file}:`, e); return undefined; }
  }
  private async glb(id: TileId, file: string): Promise<THREE.Group | undefined> {
    const r = await fetch(this.url(id, file)); if (r.status === 404) return undefined; if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return (await this.gltf.parseAsync(await r.arrayBuffer(), '')).scene;
  }

  async load(id: TileId, lod: Lod): Promise<LoadedTile | undefined> {
    if (!this.manifest.tiles[id]) return undefined;
    const o = tileOrigin(id);
    const group = new THREE.Group(); group.name = id; group.position.set(o.x, 0, o.z);
    const [meta, heightBuf, terrain] = await Promise.all([this.json(id, 'meta.json', TileMeta), fetch(this.url(id, 'height.f32')).then((r) => r.arrayBuffer()), this.glb(id, 'terrain.glb')]);
    const height = new Float32Array(heightBuf);
    if (terrain) {
      terrain.traverse((m) => { if (m instanceof THREE.Mesh) { printGround(m.geometry); m.material = this.surfaces.terrain; m.receiveShadow = true; } });
      group.add(terrain);
    }
    const tile: LoadedTile = { id, lod, group, meta, height };
    if (lod <= 1) {
      const [b, r, w] = await Promise.all([this.glb(id, 'buildings.glb'), this.glb(id, 'roads.glb'), this.glb(id, 'water.glb')]);
      tile.buildings = [];
      b?.updateMatrixWorld(true);
      b?.traverse((m) => { if (m instanceof THREE.Mesh) tile.buildings!.push(m); });
      // Full-detail tiles get printed, rising buildings; the far ring plain card (no print, no rise).
      tile.built = await this.surfaces.buildings.dress(tile.buildings, o.x, o.z, lod === 0 ? 0 : 1);
      r?.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.receiveShadow = true;
        const mat = roadMaterialFor((m.material as THREE.Material).name, meta.zone, this.surfaces.roads);
        if (mat) m.material = mat;
      });
      w?.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = this.surfaces.water; m.receiveShadow = true; m.renderOrder = 2; } });
      for (const g of [b, r, w]) if (g) group.add(g);
    }
    if (lod === 0) {
      [tile.props, tile.nav] = await Promise.all([this.json(id, 'props.json', PropsFile), this.json(id, 'nav.json', Nav)]);
      [tile.places, tile.transit] = await Promise.all([this.optional(id, 'places.json', Places), this.optional(id, 'transit.json', Transit)]);
      // Lane dashes and zebra crossings come from the nav graph, so only the full-detail ring has them.
      group.add(createRoadMarkings(tile.nav, height, this.surfaces.roads));
    }
    return tile;
  }
}
