/** Check prop feet and attachments against the triangles of a printed hill. */
import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { BASE_ELEVATION_M, HEIGHTMAP_N, HEIGHT_STEP, heightAt, tileOrigin } from '@ktm/geo';
import type { Prop } from '@ktm/schema';
import { installCanvas } from '../paper/buildings/testing.ts';
import { buildPage, PANE_GLOW, PaperMaterials, type TilePage } from '../paper/index.ts';
import { paperTextures } from '../paper/lib/paperkit-3d.js';
import { planProps } from '../paper/props/plan.ts';
import { TiharStrings } from '../paper/tiharStrings.ts';
import { CORD_HEIGHT_M } from '../weather/strings.ts';
import { LAMP_HEAD_HEIGHT_M } from './lighting.ts';
import { PropsRenderer } from './PropsRenderer.ts';
import type { LoadedTile } from './TileLoader.ts';

const id = 'x14_y17';
const origin = tileOrigin(id);
// A 32 m rise over 100 m between two flat areas. Each triangle lies on the same plane as its cell.
const height = Float32Array.from({ length: HEIGHTMAP_N ** 2 }, (_, i) =>
  BASE_ELEVATION_M + 5 + 4 * Math.min(8, Math.max(0, i % HEIGHTMAP_N - 16)));
let mats: PaperMaterials;
let hill: TilePage;
let smooth: TilePage;

beforeAll(async () => {
  installCanvas();
  vi.stubGlobal('document', { createElement: () => new OffscreenCanvas(1, 1) });
  const paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
  mats = new PaperMaterials(paper);
  const input = { id, lod: 0 as const, zone: 'old-core', height, neighbour: () => undefined, tints: new Float32Array(height.length * 3), paper };
  hill = await buildPage(input);
  smooth = await buildPage({ ...input, flat: () => true });
});

afterAll(() => {
  hill.dispose();
  smooth.dispose();
  vi.unstubAllGlobals();
});

/** Use the tile elevation, not the printed surface, for the input props. */
function prop(type: Prop['type'], x: number, lift = 0): Prop {
  const z = 317;
  return { type, x, z, y: heightAt(height, x, z) - BASE_ELEVATION_M + lift, rotY: 0, scale: 1 };
}

/** A full-detail tile with no other scene content. */
function tileFor(props: Prop[]): LoadedTile {
  return {
    id, lod: 0, height, page: hill, props: { props }, group: new THREE.Group(), waterTris: new Float32Array(),
    meta: { zone: 'old-core' } as LoadedTile['meta'],
  };
}

/** Read the top face directly from the mesh, independent of its height lookup. */
function ground(page: TilePage, p: Prop): number {
  const ray = new THREE.Raycaster(new THREE.Vector3(p.x, 100, p.z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObject(page.group)[0]!.point.y;
}

/** Read the foot of a visible card from its instance matrix. */
function footY(scene: THREE.Scene, type: string): number {
  const mesh = scene.children.find((o) => o.visible && o.name.startsWith(`props:${type}:`));
  if (!(mesh instanceof THREE.InstancedMesh)) throw new Error(`No visible ${type}`);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  return new THREE.Vector3().setFromMatrixPosition(matrix).y;
}

it('raises a shrine and lowers a lamp onto different steps, then reuses the plan on a smooth page', () => {
  const shrine = prop('shrine', 250);
  const lamp = { ...prop('streetlight', 293.75), scale: 1.25 };
  const props = [shrine, lamp];
  const tile = { ...tileFor(props), propPlan: planProps(props) };
  const scene = new THREE.Scene();
  const renderer = new PropsRenderer(scene, mats);
  renderer.standing = true;
  const shrineY = ground(hill, shrine);
  const lampY = ground(hill, lamp);
  expect(shrineY - shrine.y).toBeGreaterThan(2.9);
  expect(lampY - lamp.y).toBeLessThan(-2.9);

  renderer.addTile(tile);
  renderer.update(0, new THREE.Vector3(origin.x + shrine.x, shrineY, origin.z + shrine.z));
  expect(footY(scene, 'shrine')).toBeCloseTo(shrineY);
  expect(footY(scene, 'planter')).toBeCloseTo(shrineY);
  expect(footY(scene, 'streetlight')).toBeCloseTo(lampY);
  expect([...renderer.sites('shrine')][0]!.y).toBeCloseTo(shrineY);
  expect([...renderer.lamps()][0]!.y).toBeCloseTo(lampY + LAMP_HEAD_HEIGHT_M * lamp.scale);

  renderer.removeTile(id);
  renderer.addTile({ ...tile, page: smooth });
  expect(footY(scene, 'shrine')).toBeCloseTo(ground(smooth, shrine));
  expect(footY(scene, 'streetlight')).toBeCloseTo(ground(smooth, lamp));
  expect([...renderer.lamps()]).toHaveLength(1);
  expect([...tile.propPlan.y.slice(0, 2)]).toEqual([shrine.y, lamp.y]);
});

it('keeps the authored lift on the hill and leaves the flat valley alone without a precomputed plan', () => {
  const raised = prop('vendor_cart', 250, 0.4);
  const valley = prop('tree', 70);
  const renderer = new PropsRenderer(new THREE.Scene(), mats);
  renderer.addTile(tileFor([raised, valley]));
  expect([...renderer.sites('vendor_cart')][0]!.y).toBeCloseTo(ground(hill, raised) + 0.4);
  expect([...renderer.sites('tree')][0]!.y).toBeCloseTo(ground(hill, valley));
});

it('keeps wall, roof and utility anchors fixed and ties the light cord to the adjusted lamp', () => {
  const lamp = prop('streetlight', 293.75);
  const pole = prop('powerpole', 275);
  const fixed = [
    prop('sign', 275), prop('awning', 275), prop('shutter', 275), prop('water_tank', 275, 9),
    pole, prop('transformer', 275),
  ];
  const props = [lamp, ...fixed, prop('wires', 275, 7.8)];
  const tile = tileFor(props);
  const scene = new THREE.Scene();
  const renderer = new PropsRenderer(scene, mats);
  renderer.addTile(tile);
  expect(ground(hill, pole) - pole.y).toBeGreaterThan(2.9);
  for (const p of fixed) expect([...renderer.sites(p.type)][0]!.y, p.type).toBe(p.y);
  expect([...renderer.sites('wires')]).toHaveLength(0);

  const strings = new TiharStrings(scene, mats.paper);
  strings.addTile(tile);
  strings.setEnabled(true);
  const cord = (strings.group.children[0] as THREE.Mesh).geometry.getAttribute('position');
  expect((cord.getY(0) + cord.getY(1)) / 2).toBeCloseTo(ground(hill, lamp) + CORD_HEIGHT_M);
});

it('leaves no trench at a hill foot: a prop and the walker stand at the terrain height', () => {
  // past the upper edge of the hill, where the sheet used to slope down to the lowest step
  const cart = prop('vendor_cart', 353);
  expect(ground(hill, cart)).toBeCloseTo(cart.y);
  expect(heightAt(height, cart.x, cart.z) - BASE_ELEVATION_M + hill.stepOffset(cart.x, cart.z)).toBeCloseTo(cart.y);
  const scene = new THREE.Scene();
  const renderer = new PropsRenderer(scene, mats);
  renderer.standing = true;
  renderer.addTile(tileFor([cart]));
  renderer.update(0, new THREE.Vector3(origin.x + cart.x, cart.y, origin.z + cart.z));
  expect(footY(scene, 'vendor_cart')).toBeCloseTo(cart.y);
});

it('stands the companion pieces on the ground under their own feet, not at their parent height', () => {
  const awning = prop('awning', 250);
  const scene = new THREE.Scene();
  const renderer = new PropsRenderer(scene, mats);
  renderer.standing = true;
  renderer.addTile({ ...tileFor([awning]), page: smooth });
  renderer.update(0, new THREE.Vector3(origin.x + awning.x, awning.y, origin.z + awning.z));
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3();
  let seen = 0;
  for (const mesh of scene.children) {
    if (!(mesh instanceof THREE.InstancedMesh) || !mesh.visible || !/^props:(tuft|planter|crates):/.test(mesh.name)) continue;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      if (matrix.determinant() === 0) continue; // a free slot
      at.setFromMatrixPosition(matrix);
      expect(at.y).toBeCloseTo(ground(smooth, { ...awning, x: at.x - origin.x, z: at.z - origin.z }), 3);
      seen++;
    }
  }
  expect(seen).toBeGreaterThanOrEqual(3);
});

it('reads the printed ground as the drawn triangles, also where the sheet stands above a step', async () => {
  // a low mound: at its edge the sheet still rises to the mound while the step top is already below it
  const mound = Float32Array.from({ length: HEIGHTMAP_N ** 2 }, (_, i) => BASE_ELEVATION_M + (i % HEIGHTMAP_N < 20 ? 0 : 11.5));
  const paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
  const page = await buildPage({ id, lod: 0, zone: 'old-core', height: mound, neighbour: () => undefined, tints: new Float32Array(mound.length * 3), paper });
  for (let x = 200; x < 350; x += 0.7) expect(page.groundY(x, 317), `x ${x}`).toBeCloseTo(ground(page, { ...prop('tree', 0), x }), 3);
  page.dispose();
});

it('leaves a figure on open ground where the walk has it, also in a cell that is not flat', async () => {
  // 2 m bumps: no hill, and at a cell's centre the bilinear height and the drawn triangles differ
  const bumps = Float32Array.from({ length: HEIGHTMAP_N ** 2 }, (_, i) => BASE_ELEVATION_M + 2 * ((i % HEIGHTMAP_N) % 2) * (Math.floor(i / HEIGHTMAP_N) % 2));
  const paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
  const page = await buildPage({ id, lod: 0, zone: 'old-core', height: bumps, neighbour: () => undefined, tints: new Float32Array(bumps.length * 3), paper });
  expect(page.stepOffset(HEIGHT_STEP / 2, HEIGHT_STEP / 2)).toBeCloseTo(0);
  page.dispose();
});

it('draws each print from the batch sheet alone, and holds the lit panes on the GPU from dusk to dawn only', () => {
  const renderer = new PropsRenderer(new THREE.Scene(), mats);
  renderer.batching = true;
  while (!renderer.prewarm(1000)) { /* bake every variant */ }
  for (let i = 0; i < 200 && !renderer.idle; i++) renderer.update(0, new THREE.Vector3());
  renderer.update(0, new THREE.Vector3());
  // a private look: the variants and the batches are the renderer's own
  const inside = renderer as unknown as { variants: Map<string, { kind: { glow?: object }; baked: { material: THREE.MeshLambertMaterial } }>; batchPools: { material: THREE.MeshLambertMaterial }[] };
  const sheets = new Set(inside.batchPools.map((b) => b.material));
  for (const [key, v] of inside.variants) expect(sheets.has(v.baked.material), key).toBe(true);
  const lit = inside.batchPools.map((b) => b.material).filter((m) => m.userData.lamps);
  expect(lit.length).toBeGreaterThan(1);
  const on = () => lit.filter((m) => m.emissiveMap === m.userData.lamps).length;
  expect(on()).toBe(0);
  PANE_GLOW.value = 1.6;
  renderer.update(0, new THREE.Vector3());
  expect(on()).toBe(1); // one upload a frame
  for (let i = 0; i < lit.length; i++) renderer.update(0, new THREE.Vector3());
  expect(on()).toBe(lit.length);
  PANE_GLOW.value = 0;
  for (let i = 0; i < lit.length; i++) renderer.update(0, new THREE.Vector3());
  expect(on()).toBe(0);
}, 120_000); // it bakes every variant of every kind
