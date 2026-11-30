import * as THREE from 'three';
import { cloneMaterial, glowingPaper, PRACTICALS, type PaperMaterials } from '../paper/index.ts';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Prop } from '@ktm/schema';
import type { LoadedTile } from './TileLoader.ts';
import { modelFile, placeMatrix, RENDERED, tintHex, variantOf, type PropType } from './propPlacement.ts';
import { LAMP_HEAD_HEIGHT_M, LAMP_HEAD_REACH_M } from './lighting.ts';
import type { Lamp } from './StreetLights.ts';
import { withSway } from '../weather/wind.ts';

const CAPACITY = 20_000;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Night glow of the `_lamp` vertex attribute: streetlight lens and shrine butter lamp (the spec's practicals). */
const GLOW: Partial<Record<PropType, { color: string; gain: number }>> = {
  streetlight: { color: PRACTICALS.shopBulb, gain: 2.5 },
  shrine: { color: PRACTICALS.butterLamp, gain: 1.6 },
};
/** Thin geometry that costs more in the shadow pass than it shows there. */
/** Cloth that hangs from a rail and moves in the wind. */
const SWAYS = new Set<PropType>(['prayer_flags', 'banner']);
const NO_SHADOW = new Set<PropType>(['wires', 'prayer_flags', 'puddle', 'banner']);

/** Visible stand-in while a model loads or when its file is missing: a 0.5 m grey post. */
function fallbackGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.5, 1.5, 0.5); g.translate(0, 0.75, 0); return g;
}

/**
 * The instanced material for a loaded model: matte paper in the file's vertex colours (COLOR_0) and the per-instance
 * tint, plus a lit-pane glow where the model has a `_lamp` mask.
 */
function modelMaterial(type: PropType, geometry: THREE.BufferGeometry, mats: PaperMaterials): THREE.Material {
  const glow = GLOW[type];
  const vertexColors = geometry.hasAttribute('color'), uv = geometry.hasAttribute('uv');
  if (glow && geometry.hasAttribute('_lamp')) {
    return glowingPaper(uv ? mats.paper : null, { vertexColors, attr: '_lamp', type: 'float', expr: '_lamp', color: glow.color, gain: glow.gain, key: `prop-${type}-${vertexColors}-${uv}` });
  }
  return mats.matte('#ffffff', { vertexColors, uv });
}

interface Pool { key: string; type: PropType; mesh: THREE.InstancedMesh; free: number[]; next: number }

export class PropsRenderer {
  private pools = new Map<string, Pool>();
  private slots = new Map<TileId, { pool: Pool; index: number }[]>();
  private lampsByTile = new Map<TileId, Lamp[]>();
  private gltf?: Promise<typeof import('three/addons/loaders/GLTFLoader.js')>;
  private models = new Map<string, Promise<THREE.Mesh | undefined>>();
  private color = new THREE.Color();
  /** Anything else that hangs from a tile's props (the Tihar strings) follows the tile in and out. */
  hooks?: { add(tile: LoadedTile): void; remove(id: TileId): void };

  constructor(private scene: THREE.Scene, private mats: PaperMaterials, private modelsBase = '/models/props/') {}

  /** Load public/models/props/<file>.glb once; the first mesh of the file is the prop. */
  private loadModel(file: string): Promise<THREE.Mesh | undefined> {
    let p = this.models.get(file);
    if (p) return p;
    p = (async () => {
      const url = `${this.modelsBase}${file}.glb`;
      try {
        // The dev server may answer unknown paths with index.html, so check the content type.
        const head = await fetch(url, { method: 'HEAD' });
        if (!head.ok || !(head.headers.get('content-type') ?? '').includes('gltf')) return undefined;
        this.gltf ??= import('three/addons/loaders/GLTFLoader.js');
        const { GLTFLoader } = await this.gltf;
        const gltf = await new GLTFLoader().loadAsync(url);
        let found: THREE.Mesh | undefined;
        gltf.scene.traverse((o) => { if (!found && o instanceof THREE.Mesh) found = o; });
        return found;
      } catch { return undefined; }
    })();
    this.models.set(file, p);
    return p;
  }

  /** Swap the stand-in for the model once it has loaded; the pool stays hidden until then. */
  private async attachModel(pool: Pool, file: string): Promise<void> {
    const mesh = await this.loadModel(file);
    if (mesh) {
      pool.mesh.geometry.dispose();
      pool.mesh.geometry = mesh.geometry;
      (pool.mesh.material as THREE.Material).dispose();
      const m = modelMaterial(pool.type, mesh.geometry, this.mats);
      pool.mesh.material = SWAYS.has(pool.type) ? withSway(cloneMaterial(m), mesh.geometry) : m;
    }
    pool.mesh.visible = true;
  }

  private pool(type: PropType, variant: number): Pool | undefined {
    if (!RENDERED.has(type)) return undefined; // taxi_spawn, ped_spawn: not rendered
    const key = `${type}:${variant}`;
    let p = this.pools.get(key);
    if (p) return p;
    const material = cloneMaterial(this.mats.matte('#8a7f72', { uv: false }));
    const mesh = new THREE.InstancedMesh(fallbackGeometry(), material, CAPACITY);
    mesh.name = `props:${key}`;
    mesh.count = 0; mesh.castShadow = !NO_SHADOW.has(type); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    p = { key, type, mesh, free: [], next: 0 };
    this.pools.set(key, p);
    this.scene.add(mesh);
    void this.attachModel(p, modelFile(type, variant));
    return p;
  }

  addTile(tile: LoadedTile): void {
    if (!tile.props || this.slots.has(tile.id)) return;
    const o = tileOrigin(tile.id);
    const used: { pool: Pool; index: number }[] = [];
    const m = new THREE.Matrix4();
    const touched = new Set<Pool>();
    const lamps: Lamp[] = [];
    for (const prop of tile.props.props as Prop[]) {
      const p = this.pool(prop.type, variantOf(prop.type, prop.x, prop.z));
      if (!p) continue;
      const index = p.free.pop() ?? (p.next < CAPACITY ? p.next++ : -1);
      if (index < 0) continue;
      p.mesh.setMatrixAt(index, placeMatrix(prop, o, m));
      const tint = tintHex(prop.type, prop.x, prop.z);
      if (tint !== undefined || p.mesh.instanceColor) p.mesh.setColorAt(index, this.color.setHex(tint ?? 0xffffff));
      p.mesh.count = Math.max(p.mesh.count, index + 1);
      used.push({ pool: p, index });
      touched.add(p);
      if (prop.type === 'streetlight') {
        // The lamp head: up the pole and out to the side of the arm, rotated with the instance.
        const reach = LAMP_HEAD_REACH_M * prop.scale;
        lamps.push({ key: `${tile.id}:${index}`, x: o.x + prop.x + Math.cos(prop.rotY) * reach, y: prop.y + LAMP_HEAD_HEIGHT_M * prop.scale, z: o.z + prop.z - Math.sin(prop.rotY) * reach });
      }
    }
    for (const p of touched) { p.mesh.instanceMatrix.needsUpdate = true; if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; }
    this.slots.set(tile.id, used);
    this.lampsByTile.set(tile.id, lamps);
    this.hooks?.add(tile);
  }

  /** World positions of the streetlight heads of every loaded tile. */
  *lamps(): Iterable<Lamp> {
    for (const list of this.lampsByTile.values()) yield* list;
  }

  removeTile(id: TileId): void {
    this.lampsByTile.delete(id);
    this.hooks?.remove(id);
    const used = this.slots.get(id);
    if (!used) return;
    const touched = new Set<Pool>();
    for (const { pool, index } of used) {
      pool.mesh.setMatrixAt(index, HIDDEN);
      pool.free.push(index);
      touched.add(pool);
    }
    for (const p of touched) p.mesh.instanceMatrix.needsUpdate = true;
    this.slots.delete(id);
  }
}
