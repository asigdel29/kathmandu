// The phone's smaller prints: half a side on the GPU, the full print while the player drives the vehicle.
import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { installCanvas } from './buildings/testing.ts';
import { createCanvas } from '@napi-rs/canvas';
import { redrawPrints, setPrintShare, shrinkPrints, useFullPrints } from './phonePrints.ts';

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
  shrinkPrints(material);
  shrinkPrints(material);
  const small = material.map!;
  expect([(small.image as HTMLCanvasElement).width, (small.image as HTMLCanvasElement).height]).toEqual([200, 100]);
  const rig = new THREE.Group().add(new THREE.Mesh(new THREE.PlaneGeometry(), material), new THREE.Mesh(new THREE.PlaneGeometry(), material));
  let freed = 0;
  print.addEventListener('dispose', () => freed++);
  const back = useFullPrints(rig);
  expect(material.map).toBe(print);
  back();
  expect(material.map).toBe(small);
  expect(freed).toBe(1);
  const canvas = small.image as HTMLCanvasElement, sent = small.version;
  small.onUpdate!(small); // the renderer's call after an upload
  expect([canvas.width, canvas.height]).toEqual([0, 0]);
  redrawPrints(); // a restored context
  expect([canvas.width, canvas.height]).toEqual([200, 100]);
  expect(small.version).toBeGreaterThan(sent);
  setPrintShare(1);
});
