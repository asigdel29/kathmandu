// The phone's smaller prints: half a side on the GPU, the full print while the player drives the vehicle.
import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { installCanvas } from './buildings/testing.ts';
import { createCanvas } from '@napi-rs/canvas';
import { setPrintShare, shrinkPrints, useFullPrints } from './phonePrints.ts';
import { texturesOf } from '../render/uploadBudget.ts';

beforeAll(() => {
  installCanvas();
  (globalThis as { document?: unknown }).document ??= { createElement: () => createCanvas(1, 1) };
});

it('halves a print once, and lends the full one to a driven vehicle', () => {
  const print = new THREE.CanvasTexture(createCanvas(400, 200) as unknown as HTMLCanvasElement);
  const material = new THREE.MeshLambertMaterial({ map: print });
  shrinkPrints(material);
  expect(material.map).toBe(print); // the full quality keeps every print
  setPrintShare(0.5);
  const made = vi.spyOn(document, 'createElement');
  shrinkPrints(material);
  shrinkPrints(material);
  const canvas = made.mock.results[0]!.value as HTMLCanvasElement;
  made.mockRestore();
  const small = material.map!;
  expect([canvas.width, canvas.height]).toEqual([0, 0]); // no pixels until the renderer asks for them
  expect(texturesOf(new THREE.Mesh(new THREE.PlaneGeometry(), material))).toContain(small);
  expect(canvas.width).toBe(0); // listing it for upload does not draw it
  expect([(small.image as HTMLCanvasElement).width, (small.image as HTMLCanvasElement).height]).toEqual([200, 100]);
  const rig = new THREE.Group().add(new THREE.Mesh(new THREE.PlaneGeometry(), material), new THREE.Mesh(new THREE.PlaneGeometry(), material));
  let freed = 0;
  print.addEventListener('dispose', () => freed++);
  const back = useFullPrints(rig);
  expect(material.map).toBe(print);
  shrinkPrints(material); // a new vehicle of the same kind shares the material
  expect(material.map).toBe(print);
  back();
  expect(material.map).toBe(small);
  expect(freed).toBe(1);
  small.onUpdate!(small); // the renderer's call after an upload
  expect([canvas.width, canvas.height]).toEqual([0, 0]);
  expect((small.image as HTMLCanvasElement).width).toBe(200); // asked for again (a restored context): drawn again
  setPrintShare(1);
});
