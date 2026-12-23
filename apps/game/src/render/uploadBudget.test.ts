import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { texturesOf, TextureUploader } from './uploadBudget.ts';

const tex = (): THREE.Texture => { const t = new THREE.Texture(); t.image = { width: 4, height: 4 }; return t; };

describe('texturesOf', () => {
  it('finds the maps of every material of an object, a shader material\'s texture uniforms too, each once', () => {
    const a = tex(), b = tex(), c = tex();
    const lambert = new THREE.MeshLambertMaterial({ map: a, emissiveMap: b });
    const shader = new THREE.ShaderMaterial({ uniforms: { uMask: { value: c }, uOther: { value: 2 } } });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BufferGeometry(), lambert), new THREE.Mesh(new THREE.BufferGeometry(), [lambert, shader]));
    expect(new Set(texturesOf(g))).toEqual(new Set([a, b, c]));
    expect(texturesOf(g)).toHaveLength(3);
  });
});

describe('TextureUploader', () => {
  it('uploads an object\'s textures one frame\'s budget at a time, and resolves once all are on the GPU', async () => {
    const up: THREE.Texture[] = [];
    let clock = 0;
    const frames: (() => void)[] = [];
    // each upload takes 0.6 ms: a 1 ms frame starts a second only while it is under budget, so two a frame
    const u = new TextureUploader((t) => { up.push(t); clock += 0.6; }, { budgetMs: 1, now: () => clock, nextFrame: (f) => { frames.push(f); } });
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) g.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: tex() })));
    let done = false;
    void u.warm(g).then(() => { done = true; });
    expect(up).toHaveLength(0); // nothing in the frame that asked
    frames.shift()!(); expect(up).toHaveLength(2);
    frames.shift()!(); expect(up).toHaveLength(4);
    await Promise.resolve(); expect(done).toBe(false);
    frames.shift()!(); expect(up).toHaveLength(5);
    await new Promise((r) => setTimeout(r, 0));
    expect(done).toBe(true);
    expect(u.lastFrameMs).toBeCloseTo(0.6, 6);
  });

  it('starts at least one upload a frame, however large, so a big texture is not left waiting', () => {
    let clock = 0;
    const frames: (() => void)[] = [];
    const up: THREE.Texture[] = [];
    const u = new TextureUploader((t) => { up.push(t); clock += 9; }, { budgetMs: 1, now: () => clock, nextFrame: (f) => { frames.push(f); } });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: tex() })), new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: tex() })));
    void u.warm(g);
    frames.shift()!(); expect(up).toHaveLength(1);
    frames.shift()!(); expect(up).toHaveLength(2);
  });

  it('uploads a texture once over repeated calls, skips one with no image, and does it all at once while eager (the loading screen)', async () => {
    const up: THREE.Texture[] = [];
    const frames: (() => void)[] = [];
    const u = new TextureUploader((t) => { up.push(t); }, { budgetMs: 1, now: () => 0, nextFrame: (f) => { frames.push(f); } });
    u.eager = true;
    const shared = tex(), empty = new THREE.Texture();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: shared, alphaMap: empty })));
    await u.warm(g);
    await u.warm(g);
    expect(up).toEqual([shared]);
    expect(frames).toHaveLength(0);
  });

  it('uploads what is left at once when no frame comes (a tab in the background)', async () => {
    const up: THREE.Texture[] = [];
    const u = new TextureUploader((t) => { up.push(t); }, { budgetMs: 1, now: () => 0, nextFrame: () => { /* never */ }, fallbackMs: 5 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: tex() })));
    await u.warm(g);
    expect(up).toHaveLength(1);
  });
});
