import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { LightWalk, ProgramWarmer, shadowStandIns, type WarmRenderer } from './programWarm.ts';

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

  it('reads everything at once, with no frame, while it is eager (the loading screen)', async () => {
    const { renderer, mesh, calls } = rig();
    const g = new THREE.Group(); for (let i = 0; i < 6; i++) g.add(mesh());
    const frames: (() => void)[] = [];
    const w = new ProgramWarmer(renderer, { budgetMs: 1, now: () => calls.length * 3, nextFrame: (f) => { frames.push(f); } });
    w.eager = true;
    await w.warm(g);
    expect(calls.length).toBe(6);
    expect(frames.length).toBe(0);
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

describe('shadowStandIns', () => {
  const caster = (m: THREE.Material, inst = false): THREE.Mesh => {
    const g = new THREE.BoxGeometry();
    const mesh = inst ? new THREE.InstancedMesh(g, m, 4) : new THREE.Mesh(g, m);
    mesh.castShadow = true;
    return mesh;
  };

  it('makes one stand-in per shadow caster, instanced where the caster is, and none for what casts no shadow', () => {
    const g = new THREE.Group();
    g.add(caster(new THREE.MeshLambertMaterial()), caster(new THREE.MeshLambertMaterial(), true));
    const quiet = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()); g.add(quiet);
    const out = shadowStandIns(g).children as THREE.Mesh[];
    expect(out.length).toBe(2);
    expect(out.map((m) => (m as THREE.InstancedMesh).isInstancedMesh === true)).toEqual([false, true]);
    expect(out.every((m) => m.material instanceof THREE.MeshDepthMaterial)).toBe(true);
  });

  it('gives the depth material the card\'s map, cut-out and the shadow pass\'s side, as the renderer will at the draw', () => {
    const tex = new THREE.Texture();
    const card = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.FrontSide });
    const plain = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const g = new THREE.Group(); g.add(caster(card), caster(plain));
    const [a, b] = shadowStandIns(g).children as THREE.Mesh[];
    const da = a!.material as THREE.MeshDepthMaterial, db = b!.material as THREE.MeshDepthMaterial;
    expect(da.map).toBe(tex); expect(da.alphaTest).toBe(0.5); expect(da.side).toBe(THREE.BackSide);
    expect(db.map).toBeNull(); expect(db.alphaTest).toBe(0); expect(db.side).toBe(THREE.DoubleSide);
    expect(da).not.toBe(db);
  });

  it('keeps one depth material per combination, and uses a mesh\'s own depth material as it is, once', () => {
    const own = new THREE.MeshDepthMaterial();
    const g = new THREE.Group();
    const a = caster(new THREE.MeshLambertMaterial()), b = caster(new THREE.MeshLambertMaterial());
    a.customDepthMaterial = own; b.customDepthMaterial = own;
    g.add(a, b, caster(new THREE.MeshLambertMaterial()));
    const out = shadowStandIns(g).children as THREE.Mesh[];
    expect(out.length).toBe(2);
    expect(out[0]!.material).toBe(own);
  });
});

describe('LightWalk', () => {
  it('answers the visible-object walk with the lights only, for the length of the call, and restores the walk after', () => {
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(); const lamp = new THREE.PointLight(); const hidden = new THREE.PointLight(); hidden.visible = false;
    const group = new THREE.Group(); group.add(lamp);
    scene.add(sun, group, hidden, new THREE.Mesh());
    const walk = new LightWalk(scene, 1000, () => 0);
    let seen: THREE.Object3D[] = [];
    walk.during(() => scene.traverseVisible((o) => seen.push(o)));
    expect(new Set(seen)).toEqual(new Set([sun, lamp]));
    seen = [];
    scene.traverseVisible((o) => seen.push(o));
    expect(seen.length).toBe(5); // the scene, the sun, the group, the lamp and the mesh: the whole walk is back
  });

  it('walks the scene again only when the list is old or has been dropped', () => {
    const scene = new THREE.Scene(); scene.add(new THREE.PointLight());
    let t = 0;
    const walk = new LightWalk(scene, 1000, () => t);
    let walks = 0;
    const real = scene.traverseVisible.bind(scene);
    scene.traverseVisible = (cb) => { walks++; real(cb); };
    walk.during(() => undefined); expect(walks).toBe(1);
    t = 500; walk.during(() => undefined); expect(walks).toBe(1);
    t = 1500; walk.during(() => undefined); expect(walks).toBe(2);
    walk.invalidate(); walk.during(() => undefined); expect(walks).toBe(3);
  });
});
