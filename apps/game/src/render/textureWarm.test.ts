import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TextureWarmer } from './textureWarm.ts';

/** A texture with an image of the given size (a plain object stands in for the canvas). */
const tex = (w: number, h: number): THREE.Texture => { const t = new THREE.Texture(); t.image = { width: w, height: h }; return t; };
const mesh = (...maps: (THREE.Texture | null)[]): THREE.Mesh => new THREE.Mesh(new THREE.BufferGeometry(), maps.map((m) => new THREE.MeshBasicMaterial({ map: m })));

function fakeRenderer() {
  const up: THREE.Texture[] = [];
  return { up, initTexture: (t: THREE.Texture) => { up.push(t); } };
}

describe('TextureWarmer', () => {
  it('queues each texture of a tree once, however many clones share it', () => {
    const r = fakeRenderer(), w = new TextureWarmer(r);
    const a = tex(32, 32), b = tex(32, 32);
    const root = new THREE.Group(); root.add(mesh(a), mesh(b), mesh(a), mesh(null));
    expect(w.add(root)).toBe(2);
    expect(w.add(root.clone(true))).toBe(0); // a clone shares the materials and their maps
    expect(w.pending).toBe(2);
  });

  it('uploads a few textures a call and the rest on the calls after', () => {
    const r = fakeRenderer(), w = new TextureWarmer(r, 100 * 4, 1000);
    const root = new THREE.Group();
    const all = [0, 1, 2, 3, 4].map(() => tex(8, 8)); // 256 bytes each: one fits in 400, two do not
    for (const t of all) root.add(mesh(t));
    w.add(root);
    expect(w.step()).toBe(1);
    expect(w.step()).toBe(1);
    while (w.pending) w.step();
    expect(r.up).toEqual(all); // in the order built
  });

  it('sends a texture bigger than the share on its own, and stops a call after a slow upload', () => {
    const r = fakeRenderer(), w = new TextureWarmer(r, 16, 2);
    const big = tex(64, 64), small = tex(2, 2);
    const root = new THREE.Group(); root.add(mesh(big), mesh(small), mesh(small.clone()));
    w.add(root);
    expect(w.step()).toBe(1);
    expect(r.up[0]).toBe(big);
    let t = 0;
    const slow = new TextureWarmer({ initTexture: () => { t += 30; } }, 1e9, 2);
    const r2 = new THREE.Group(); r2.add(mesh(tex(2, 2)), mesh(tex(2, 2)), mesh(tex(2, 2)));
    slow.add(r2);
    expect(slow.step(() => t)).toBe(1); // the first took 30 ms: the rest wait for the next frame
    expect(slow.pending).toBe(2);
  });

  it('leaves out render targets and maps without an image', () => {
    const r = fakeRenderer(), w = new TextureWarmer(r);
    const target = new THREE.WebGLRenderTarget(4, 4).texture;
    const empty = new THREE.Texture();
    const root = new THREE.Group(); root.add(mesh(target), mesh(empty));
    expect(w.add(root)).toBe(0);
  });
});
