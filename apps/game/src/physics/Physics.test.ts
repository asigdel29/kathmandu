import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HEIGHTMAP_N, tileOrigin, type TileId } from '@ktm/geo';
import type { LoadedTile } from '../world/TileLoader.ts';
import { CHUNK_TRIS } from './chunks.ts';
import { Physics } from './Physics.ts';

const ID = 'x14_y17' as TileId;

/** A row of unit-ish boxes a few metres apart, as one indexed mesh: more triangles than one piece holds. */
function boxesMesh(n: number, x0: number, z0: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.BoxGeometry(2, 3 + (i % 5), 2);
    g.translate(x0 + (i % 40) * 4, 2, z0 + Math.floor(i / 40) * 4);
    parts.push(g);
  }
  const pos: number[] = [], idx: number[] = [];
  for (const g of parts) {
    const base = pos.length / 3;
    pos.push(...g.getAttribute('position').array);
    for (const i of g.index!.array) idx.push(base + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return new THREE.Mesh(geo);
}

function tileWith(mesh: THREE.Mesh): LoadedTile {
  return { id: ID, group: new THREE.Group(), height: new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N), buildings: [mesh] } as unknown as LoadedTile;
}

/** Where a ray from high above (x, z) lands: the roof of a box, or the ground. */
const land = (p: Physics, x: number, z: number) => p.castDown(x, z, 500);

describe('Physics colliders', () => {
  it('splits a tile\'s buildings into pieces without changing what they hit', async () => {
    const mesh = boxesMesh(600, 0, 0); // 7,200 triangles: three pieces
    expect(mesh.geometry.index!.count / 3).toBeGreaterThan(2 * CHUNK_TRIS);
    const o = tileOrigin(ID);
    mesh.position.set(o.x + 10, 0, o.z + 10);
    mesh.updateMatrixWorld(true);

    const whole = await Physics.create();
    {
      // the reference: the same world-space triangles as one collider, as the game built them before
      const pos = mesh.geometry.getAttribute('position'), v = new THREE.Vector3(), out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); out.set([v.x, v.y, v.z], i * 3); }
      whole.world.createCollider(RAPIER.ColliderDesc.trimesh(out, new Uint32Array(mesh.geometry.index!.array)));
    }
    const pieces = await Physics.create();
    const steps = pieces.tileSteps(tileWith(mesh));
    expect(steps.length).toBeGreaterThan(4); // a heightfield, the vertices in blocks, three triangle pieces
    for (const s of steps) s();
    whole.step(1 / 60); pieces.step(1 / 60);

    let compared = 0;
    for (let i = 0; i < 600; i += 7) {
      const x = o.x + 10 + (i % 40) * 4, z = o.z + 10 + Math.floor(i / 40) * 4;
      const a = land(whole, x, z), b = land(pieces, x, z);
      expect(a).toBeDefined();
      expect(b).toBeCloseTo(a!, 4);
      compared++;
    }
    expect(compared).toBeGreaterThan(50);
    // between the boxes the ground (the tile's heightfield) is what the rays find
    const gap = land(pieces, o.x + 10 + 2, o.z + 10);
    expect(gap).toBeDefined();
    expect(gap!).toBeLessThan(1);
  });

  it('builds the same colliders whole as `addTile` and piece by piece, and drops the pieces of a tile removed half way', async () => {
    const mesh = boxesMesh(600, 0, 0);
    const o = tileOrigin(ID);
    mesh.position.set(o.x + 10, 0, o.z + 10);
    const all = await Physics.create();
    all.addTile(tileWith(mesh));
    all.step(1 / 60);
    const roof = land(all, o.x + 10, o.z + 10);
    expect(roof).toBeGreaterThan(2);

    const half = await Physics.create();
    const steps = half.tileSteps(tileWith(mesh));
    steps[0]!(); steps[1]!(); // the heightfield, the first vertices
    half.removeTile(ID);
    for (const s of steps.slice(2)) s(); // what is left of the build finds the tile gone and builds nothing
    half.step(1 / 60);
    expect(half.world.colliders.len()).toBe(0);
  });

  it('builds a hero from its cards in pieces too', async () => {
    const root = new THREE.Group();
    const o = tileOrigin(ID);
    const cards = boxesMesh(400, o.x, o.z); // 4,800 triangles
    root.add(cards);
    const flag = boxesMesh(1, o.x + 500, o.z); flag.userData.noCollide = true; root.add(flag);
    const p = await Physics.create();
    const first = p.heroSteps('temple', root, []);
    expect(first).toHaveLength(1); // the cards are gathered first; the pieces that build from them follow
    const more = first[0]!();
    expect(Array.isArray(more) && more.length).toBeGreaterThanOrEqual(2);
    for (const s of more as (() => void)[]) s();
    p.step(1 / 60);
    expect(land(p, o.x, o.z)).toBeGreaterThan(2);
    expect(land(p, o.x + 500, o.z)).toBeUndefined(); // the flag is not collided with
  });
});
