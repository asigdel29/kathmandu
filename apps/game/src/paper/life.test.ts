/** The dog and the cow stand on the printed ground, also after they walk. */
import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { installCanvas } from './buildings/testing.ts';
import { PaperMaterials } from './index.ts';
import { StreetLife } from './life.ts';
import { paperTextures } from './lib/paperkit-3d.js';
import type { PropsRenderer } from '../world/PropsRenderer.ts';
import type { NavGraph } from '../traffic/NavGraph.ts';

beforeAll(() => {
  installCanvas();
  vi.stubGlobal('document', { createElement: () => new OffscreenCanvas(1, 1) });
});
afterAll(() => { vi.unstubAllGlobals(); });

it('stands the dog and the cow on the step under them', () => {
  const paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
  const props = {
    sites: (type: string) => (type === 'vendor_cart' ? [{ type, x: 10, y: 8, z: 0, rotY: 0, scale: 1 }] : []),
    lamps: () => [],
  } as unknown as PropsRenderer;
  const lane = { from: 'a', to: 'b', length: 40, width: 6, cls: 'residential', lanes: 2, oneway: false };
  const graph = { edges: () => [lane], node: (id: string) => ({ x: id === 'a' ? 0 : 40, z: 20 }) } as unknown as NavGraph;
  // two steps with their edge at x = 20
  const step = (x: number) => (x < 20 ? 8 : 16);
  const life = new StreetLife(new THREE.Scene(), new THREE.PerspectiveCamera(), new PaperMaterials(paper), props, graph, () => 30, new THREE.DirectionalLight(), step);
  for (let i = 0; i < 60; i++) life.update(0.1, new THREE.Vector3(), 0);
  const made = life as unknown as Record<'dog' | 'cow', { anchor: THREE.Group; node: THREE.Group } | undefined>;
  for (const c of [made.dog, made.cow]) {
    expect(c).toBeDefined();
    expect(c!.anchor.position.y).toBe(step(c!.anchor.position.x + c!.node.position.x));
  }
}, 30_000);
