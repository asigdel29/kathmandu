import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ProgramWarmer, type WarmRenderer } from './programWarm.ts';

/** A renderer stand-in: each material owns a program whose first `getUniforms()` is the cost being moved off the draw. */
function rig() {
  const programs = new Map<THREE.Material, { getUniforms: () => void }>();
  const calls: THREE.Material[] = [];
  const renderer: WarmRenderer = { properties: { get: (m: THREE.Material) => ({ currentProgram: programs.get(m) }) } };
  const mesh = (shared?: THREE.Material): THREE.Mesh => {
    const m = shared ?? new THREE.MeshLambertMaterial();
    if (!programs.has(m)) programs.set(m, { getUniforms: () => { calls.push(m); } });
    return new THREE.Mesh(new THREE.BufferGeometry(), m);
  };
  return { renderer, mesh, calls };
}

describe('ProgramWarmer', () => {
  it('reads the uniforms of every program of an object, one frame\'s budget at a time', async () => {
    const { renderer, mesh, calls } = rig();
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) g.add(mesh());
    const frames: (() => void)[] = [];
    // each program read takes 3 ms of the clock: a 4 ms frame has room for two (it stops once the budget is spent), so five take three frames
    const w = new ProgramWarmer(renderer, { budgetMs: 4, now: () => calls.length * 3, nextFrame: (f) => { frames.push(f); } });
    let done = false;
    void w.warm(g).then(() => { done = true; });
    expect(calls.length).toBe(0);
    const step = () => { const f = frames.shift()!; f(); };
    step(); expect(calls.length).toBe(2);
    step(); expect(calls.length).toBe(4);
    await Promise.resolve(); expect(done).toBe(false);
    step(); expect(calls.length).toBe(5);
    await new Promise((r) => setTimeout(r, 0));
    expect(done).toBe(true);
  });

  it('reads a program shared by several meshes once, and each program of an object only once over repeated calls', async () => {
    const { renderer, mesh, calls } = rig();
    const shared = new THREE.MeshLambertMaterial();
    const g = new THREE.Group(); g.add(mesh(shared), mesh(shared), mesh());
    const frames: (() => void)[] = [];
    const w = new ProgramWarmer(renderer, { budgetMs: 100, now: () => 0, nextFrame: (f) => { frames.push(f); } });
    const a = w.warm(g); frames.shift()!(); await a;
    expect(calls.length).toBe(2);
    const b = w.warm(g); if (frames.length) frames.shift()!(); await b;
    expect(calls.length).toBe(2);
  });

  it('includes a custom depth material and skips materials with no program yet', async () => {
    const { renderer, mesh, calls } = rig();
    const m = mesh();
    const depth = new THREE.MeshDepthMaterial();
    (renderer as unknown as { properties: { get: (x: THREE.Material) => unknown } }).properties.get = (x: THREE.Material) => ({ currentProgram: x === depth ? { getUniforms: () => { calls.push(x); } } : x === m.material ? { getUniforms: () => { calls.push(x); } } : undefined });
    m.customDepthMaterial = depth;
    const orphan = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    const g = new THREE.Group(); g.add(m, orphan);
    const frames: (() => void)[] = [];
    const w = new ProgramWarmer(renderer, { budgetMs: 100, now: () => 0, nextFrame: (f) => { frames.push(f); } });
    const p = w.warm(g); frames.shift()!(); await p;
    expect(calls).toContain(depth);
    expect(calls.length).toBe(2);
  });

  it('resolves when the work is done even if no frame ever comes (a background tab)', async () => {
    vi.useFakeTimers();
    const { renderer, mesh, calls } = rig();
    const g = new THREE.Group(); g.add(mesh());
    const w = new ProgramWarmer(renderer, { nextFrame: () => { /* never */ }, fallbackMs: 50 });
    const p = w.warm(g);
    await vi.advanceTimersByTimeAsync(60);
    await p;
    expect(calls.length).toBe(1);
    vi.useRealTimers();
  });
});
