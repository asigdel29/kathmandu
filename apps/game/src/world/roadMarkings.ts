import * as THREE from 'three';
import { BASE_ELEVATION_M, HEIGHTMAP_N, HEIGHT_STEP } from '@ktm/geo';
import type { Nav } from '@ktm/schema';

/** Ribbon height above the flattened terrain (mirrors ROAD_LIFT in the pipeline), then the marking lift on top of it. */
const RIBBON_LIFT_M = 0.08;
const MARKING_LIFT_M = 0.035;

/** Road surfaces by the material name the pipeline writes into roads.glb, and the paint. */
export interface RoadMaterials { asphalt: THREE.Material; unpaved: THREE.Material; pathDirt: THREE.Material; pathCobble: THREE.Material; dash: THREE.Material; zebra: THREE.Material }

/** The surface for a roads.glb layer: paths are cobbled in the `*-core` zones and dirt elsewhere. */
export function roadMaterialFor(layer: string, zone: string, mats: RoadMaterials): THREE.Material | undefined {
  if (layer === 'asphalt') return mats.asphalt;
  if (layer === 'unpaved') return mats.unpaved;
  if (layer === 'path') return zone.endsWith('-core') ? mats.pathCobble : mats.pathDirt;
  return undefined;
}

// Markings: geometry built from nav.json, so it needs no pipeline change and only exists where nav does (lod 0).

export interface MarkingGeometry { positions: number[]; uvs: number[]; indices: number[] }
export interface RoadMarkings { dash: MarkingGeometry; zebra: MarkingGeometry; crossings: number }

const MARKED = new Set(['primary', 'secondary']);
const DASH_WIDTH_M = 0.18;
const DASH_STEP_M = 5;
export const ZEBRA_DEPTH_M = 3;
const ZEBRA_EDGE_MARGIN_M = 0.4;
const ZEBRA_STEP_M = 4;

/** Height of the rendered terrain (world Y, m) at tile-local (x, z): piecewise planar on the mesh triangles, as the pipeline builds them. */
export function meshY(height: Float32Array, x: number, z: number): number {
  const M = HEIGHTMAP_N - 1;
  const fx = Math.min(Math.max(x / HEIGHT_STEP, 0), M), fz = Math.min(Math.max(z / HEIGHT_STEP, 0), M);
  const c = Math.min(Math.floor(fx), M - 1), r = Math.min(Math.floor(fz), M - 1), tx = fx - c, tz = fz - r;
  const a = r * HEIGHTMAP_N + c, A = height[a]!, B = height[a + 1]!, D = height[a + HEIGHTMAP_N]!, E = height[a + HEIGHTMAP_N + 1]!;
  const h = tx + tz <= 1 ? A + (B - A) * tx + (D - A) * tz : E + (D - E) * (1 - tx) + (B - E) * (1 - tz);
  return h - BASE_ELEVATION_M;
}

const empty = (): MarkingGeometry => ({ positions: [], uvs: [], indices: [] });

/** A strip along a->b of `width`, subdivided every `step` m, u in metres from u0, v in 0..1 across. Normals face up. */
function strip(g: MarkingGeometry, ax: number, az: number, bx: number, bz: number, width: number, step: number, u0: number, y: (x: number, z: number) => number): void {
  const len = Math.hypot(bx - ax, bz - az); if (len < 0.5) return;
  const dx = (bx - ax) / len, dz = (bz - az) / len, px = -dz * width / 2, pz = dx * width / 2;
  const n = Math.max(1, Math.ceil(len / step)), base = g.positions.length / 3;
  for (let i = 0; i <= n; i++) {
    const t = (len * i) / n, x = ax + dx * t, z = az + dz * t;
    g.positions.push(x - px, y(x - px, z - pz), z - pz, x + px, y(x + px, z + pz), z + pz);
    g.uvs.push(u0 + t, 0, u0 + t, 1);
  }
  for (let i = 0; i < n; i++) { const a = base + i * 2; g.indices.push(a, a + 1, a + 3, a, a + 3, a + 2); }
}

/**
 * Lane dashes along the centre line of every primary/secondary edge, and a zebra crossing on each arm of every
 * 3+-way node that touches one. Tile-local coordinates; Y follows the same terrain surface the road ribbons use.
 */
export function buildRoadMarkings(nav: Nav, height: Float32Array): RoadMarkings {
  const dash = empty(), zebra = empty();
  const node = new Map(nav.nodes.map((n) => [n.id, n]));
  const arms = new Map<string, { other: string; width: number; marked: boolean }[]>();
  const push = (id: string, a: { other: string; width: number; marked: boolean }) => { const l = arms.get(id); if (l) l.push(a); else arms.set(id, [a]); };
  for (const e of nav.edges) {
    if (e.lanes === 0) continue; // pedestrian-only ways take no part in junctions or crossings
    const marked = MARKED.has(e.cls);
    push(e.from, { other: e.to, width: e.width, marked }); push(e.to, { other: e.from, width: e.width, marked });
  }
  const y = (x: number, z: number) => meshY(height, x, z) + RIBBON_LIFT_M + MARKING_LIFT_M;
  const junctionWidth = (id: string) => Math.max(...(arms.get(id) ?? []).map((a) => a.width), 0);
  const isJunction = (id: string) => (arms.get(id)?.length ?? 0) >= 3;

  for (const e of nav.edges) {
    if (!MARKED.has(e.cls)) continue;
    const a = node.get(e.from), b = node.get(e.to); if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.z - a.z); if (len < 1) continue;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    // Paint stops short of a junction so it never runs through the crossing roads.
    const trimA = isJunction(e.from) ? junctionWidth(e.from) / 2 + 1 : 0, trimB = isJunction(e.to) ? junctionWidth(e.to) / 2 + 1 : 0;
    if (len <= trimA + trimB + 2) continue;
    strip(dash, a.x + dx * trimA, a.z + dz * trimA, b.x - dx * trimB, b.z - dz * trimB, DASH_WIDTH_M, DASH_STEP_M, 0, y);
  }

  let crossings = 0;
  for (const [id, list] of arms) {
    if (list.length < 3 || !list.some((a) => a.marked)) continue;
    const n = node.get(id); if (!n) continue;
    const reach = junctionWidth(id) / 2 + 2;
    for (const arm of list) {
      if (!arm.marked) continue;
      const o = node.get(arm.other); if (!o) continue;
      const len = Math.hypot(o.x - n.x, o.z - n.z);
      if (len < reach + ZEBRA_DEPTH_M + 1) continue;
      const dx = (o.x - n.x) / len, dz = (o.z - n.z) / len, px = -dz, pz = dx;
      const half = arm.width / 2 - ZEBRA_EDGE_MARGIN_M;
      const cols = Math.max(1, Math.ceil((half * 2) / ZEBRA_STEP_M)), base = zebra.positions.length / 3;
      for (let c = 0; c <= cols; c++) {
        const s = -half + (2 * half * c) / cols;
        for (const d of [reach, reach + ZEBRA_DEPTH_M]) {
          const x = n.x + dx * d + px * s, z = n.z + dz * d + pz * s;
          zebra.positions.push(x, y(x, z), z);
          zebra.uvs.push(s + half, d - reach);
        }
      }
      for (let c = 0; c < cols; c++) { const k = base + c * 2; zebra.indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      crossings++;
    }
  }
  return { dash, zebra, crossings };
}

function toGeometry(m: MarkingGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uvs, 2));
  g.setIndex(m.indices);
  g.computeVertexNormals();
  return g;
}

/** Group of the dash and zebra meshes for one tile (empty meshes are left out). Placed in the tile group, so coordinates stay tile-local. */
export function createRoadMarkings(nav: Nav, height: Float32Array, mats: RoadMaterials): THREE.Group {
  const group = new THREE.Group(); group.name = 'markings';
  const m = buildRoadMarkings(nav, height);
  for (const [name, geo, mat] of [['dash', m.dash, mats.dash], ['zebra', m.zebra, mats.zebra]] as const) {
    if (geo.indices.length === 0) continue;
    const mesh = new THREE.Mesh(toGeometry(geo), mat);
    mesh.name = name; mesh.receiveShadow = true; mesh.renderOrder = 1;
    group.add(mesh);
  }
  return group;
}
