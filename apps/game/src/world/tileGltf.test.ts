import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { MeshBuilder } from '../../../../packages/pipeline/src/gltf/mesh.ts';
import { writeGlb } from '../../../../packages/pipeline/src/gltf/write.ts';
import { tileGltfLoader } from './tileGltf.ts';

it('parses a tile model the pipeline wrote, meshopt-compressed', async () => {
  const m = new MeshBuilder();
  for (let i = 0; i < 20; i++) m.pushTriUp([i * 4, 0, 0], [i * 4 + 3, 0, 0], [i * 4, 0, 3], 2, 1);
  const data = m.finish();
  const path = join(mkdtempSync(join(tmpdir(), 'tile-')), 'b.glb');
  await writeGlb(path, [{ name: 'walls', data, baseColor: [1, 1, 1, 1], withStyle: true }]);
  const bytes = readFileSync(path);
  expect(bytes.toString('latin1')).toContain('EXT_meshopt_compression');
  const scene = (await tileGltfLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')).scene;
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
  expect(meshes).toHaveLength(1);
  const g = meshes[0]!.geometry;
  expect(g.getAttribute('position').count).toBe(data.positions.length / 3);
  expect(g.getIndex()!.count).toBe(data.indices.length);
  expect(g.getAttribute('_style').getX(0)).toBe(2);
  expect(g.getAttribute('_grade').getX(0)).toBe(1);
  // positions come back in metres (through the node transform that undoes the Int16 quantisation)
  scene.updateMatrixWorld(true);
  const world = new THREE.Box3().setFromObject(scene);
  expect(world.max.x).toBeCloseTo(Math.max(...data.positions.filter((_, i) => i % 3 === 0)), 1);
}); 
