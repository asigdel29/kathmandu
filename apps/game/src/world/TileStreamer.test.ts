import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tileId, tileIndexAt, tileOrigin, type TileId } from '@ktm/geo';
import type { BuildingPaper } from '../paper/index.ts';
import { bakeTile } from '../paper/buildings/bake.ts';
import { syntheticTile } from '../paper/buildings/testing.ts';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import type { WalkWorld } from '../physics/walker.ts';
import type { PropsRenderer } from './PropsRenderer.ts';
import { RADIUS, RING_LEVELS, ringTiles } from './rings.ts';
import type { LoadedTile, Lod, TileLoader } from './TileLoader.ts';
import { TileStreamer } from './TileStreamer.ts';

const C = { i: 14, j: 17 };
const centre = (): THREE.Vector3 => { const o = tileOrigin(tileId(C.i, C.j)); return new THREE.Vector3(o.x + 400, 0, o.z + 400); };

const settle = () => new Promise((r) => setTimeout(r, 0));

/** A loader that answers when told to: every load is a call in `log` that settles when its `release` runs; `freed` has the tiles whose memory was let go. */
function fakeLoader(variants: (id: TileId) => boolean) {
  const log: string[] = [], freed: string[] = [];
  const pending = new Map<string, () => void>();
  const loader = {
    hasVariant: variants,
    load(id: TileId, lod: Lod, preview = false): Promise<LoadedTile> {
      const name = `${id}:${preview ? 'preview' : lod}`;
      log.push(name);
      return new Promise((resolve) => {
        pending.set(name, () => {
          const group = new THREE.Group();
          resolve({ id, lod: preview ? 1 : lod, ...(preview ? { preview } : {}), group, height: new Float32Array(65 * 65), page: { group, dispose() { freed.push(name); }, stepOffset: () => 0, relief: undefined, stats: undefined } } as unknown as LoadedTile);
        });
      });
    },
  };
  const release = async (name: string) => { for (let i = 0; i < 20 && !pending.has(name); i++) await new Promise((r) => setTimeout(r, 0)); pending.get(name)!(); pending.delete(name); await settle(); await settle(); }; // it lands, and the next loads start on a task after it
  return { loader: loader as unknown as TileLoader, log, release, pending, freed };
}

const stubs = { physics: { addTile() {}, removeTile() {} } as unknown as PhysicsHost, walk: { set() {}, remove() {} } as unknown as WalkWorld, props: { addTile() {}, removeTile() {} } as unknown as PropsRenderer };
const streamerOf = (loader: TileLoader, previews: boolean) => { const s = new TileStreamer(new THREE.Scene(), stubs.physics, stubs.walk, stubs.props, loader); s.previews = previews; return s; };
const here = tileId(C.i, C.j);

describe('tiles that did not come', () => {
  it('are asked for again after a while, though the view stands still', async () => {
    let down = true, now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const f = fakeLoader(() => false);
    const load = f.loader.load.bind(f.loader);
    f.loader.load = (...a) => (down ? Promise.reject(new Error('height.f32: missing')) : load(...a));
    const s = streamerOf(f.loader, false);
    await s.update(centre(), false, 0);
    expect(s.loaded().size).toBe(0);
    down = false;
    void s.update(centre(), false, 0); // at once: the wait is not over
    await settle();
    expect(f.log).toEqual([]);
    now += 61_000;
    void s.update(centre(), false, 0);
    await f.release(`${here}:0`);
    expect(s.loaded().get(here)).toMatchObject({ lod: 0 });
    vi.restoreAllMocks();
  });

  it('are asked for at once when the network is back', async () => {
    let down = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const f = fakeLoader(() => false);
    const load = f.loader.load.bind(f.loader);
    f.loader.load = (...a) => (down ? Promise.reject(new Error('height.f32: missing')) : load(...a));
    const s = streamerOf(f.loader, false);
    await s.update(centre(), false, 0);
    down = false;
    s.retry();
    void s.update(centre(), false, 0);
    await f.release(`${here}:0`);
    expect(s.loaded().get(here)).toMatchObject({ lod: 0 });
    vi.restoreAllMocks();
  });
});

describe('previews', () => {
  it('draws the tile under the view from its variant first and holds every other tile until released', async () => {
    const f = fakeLoader(() => true);
    const s = streamerOf(f.loader, true);
    let release = () => {};
    s.hold(new Promise<void>((r) => { release = r; }));
    let first = false;
    const p = s.update(centre(), 'preview', 0).then(() => { first = true; });
    await settle();
    expect(f.log).toEqual([`${here}:preview`]);
    expect(first).toBe(false);
    await f.release(`${here}:preview`);
    await p;
    expect(first).toBe(true);
    expect(s.loaded().get(here)).toMatchObject({ lod: 1, preview: true });
    // nothing else has started: the first frame has the network to itself
    await settle();
    expect(f.log).toEqual([`${here}:preview`]);
    release();
    await settle(); await settle();
    // the other tiles' variants come next (four at a time), none at full detail yet
    expect(f.log.slice(1).every((l) => l.endsWith(':preview'))).toBe(true);
    expect(f.log).toHaveLength(5);
  });

  it('holds the start tile\'s full detail behind the same release', async () => {
    const f = fakeLoader(() => true);
    const s = streamerOf(f.loader, true);
    let release = () => {};
    s.hold(new Promise<void>((r) => { release = r; }));
    const p = s.update(centre(), 'preview', 0);
    await f.release(`${here}:preview`); await p;
    let landed = false;
    void s.whenFull(here).then(() => { landed = true; });
    await settle(); await settle();
    expect(f.log.filter((l) => l === `${here}:0`)).toEqual([]); // not asked for yet
    release();
    await settle(); await settle();
    expect(f.log.filter((l) => l === `${here}:0`)).toHaveLength(1);
    await f.release(`${here}:0`);
    expect(landed).toBe(true);
    expect(s.loaded().get(here)).toMatchObject({ lod: 0 });
  });

  it('then the full tiles, nearest first, each replacing its variant', async () => {
    const f = fakeLoader(() => true);
    const s = streamerOf(f.loader, true);
    await (async () => { const p = s.update(centre(), 'preview', 0); await f.release(`${here}:preview`); await p; })();
    // let every other variant land
    for (let k = 0; k < 20; k++) { for (const name of [...f.pending.keys()]) if (name.endsWith(':preview')) await f.release(name); if (s.loaded().size === 9) break; await settle(); }
    expect(s.loaded().size).toBe(9);
    expect([...s.loaded().values()].every((t) => t.preview)).toBe(true);
    // the first full load is the tile under the view
    const fulls = f.log.filter((l) => !l.endsWith(':preview'));
    expect(fulls[0]).toBe(`${here}:0`);
    await f.release(`${here}:0`);
    expect(s.loaded().get(here)).toMatchObject({ lod: 0 });
    expect(s.loaded().get(here)!.preview).toBeUndefined();
    expect(s.loaded().size).toBe(9);
    // a variant that lands after its full tile is dropped, not drawn over it
    expect(f.pending.has(`${here}:preview`)).toBe(false);
  });

  it('keeps a preview while the ring still wants the tile at full detail, and drops it when the tile leaves the ring', async () => {
    const f = fakeLoader(() => true);
    const s = streamerOf(f.loader, true);
    const p = s.update(centre(), 'preview', 0); await f.release(`${here}:preview`); await p;
    const east = tileOrigin(tileId(C.i + 1, C.j));
    // the view moves one tile east: the old centre is still in the ring, its preview stays
    void s.update(new THREE.Vector3(east.x + 400, 0, east.z + 400), false, 0);
    await settle();
    expect(s.loaded().get(here)?.preview).toBe(true);
    // far away: nothing is wanted here any more
    void s.update(new THREE.Vector3(tileOrigin(tileId(C.i + 8, C.j)).x, 0, east.z), false, 0);
    await settle();
    expect(s.loaded().has(here)).toBe(false);
    void tileIndexAt;
  });

  it('goes straight to full detail when previews are off or the tile has no variant', async () => {
    for (const [previews, has] of [[false, true], [true, false]] as const) {
      const f = fakeLoader(() => has);
      const s = streamerOf(f.loader, previews);
      const p = s.update(centre(), 'preview', 0);
      await settle();
      expect(f.log).toEqual([`${here}:0`]);
      await f.release(`${here}:0`); await p;
      expect(s.loaded().get(here)?.lod).toBe(0);
      expect(f.log.some((l) => l.endsWith(':preview'))).toBe(false);
    }
  });

  it("'nearest' waits for the full tile even when a preview is already standing, and whenFull does the same by id", async () => {
    const f = fakeLoader(() => true);
    const s = streamerOf(f.loader, true);
    let p = s.update(centre(), 'preview', 0); await f.release(`${here}:preview`); await p;
    let full = false;
    p = s.update(centre(), 'nearest', 0).then(() => { full = true; });
    await settle();
    expect(f.log).toContain(`${here}:0`);
    expect(full).toBe(false);
    const w = s.whenFull(here); // the same load, not a second one
    expect(f.log.filter((l) => l === `${here}:0`)).toHaveLength(1);
    await f.release(`${here}:0`); await p; await w;
    expect(full).toBe(true);
    expect(s.loaded().get(here)?.lod).toBe(0);
    await s.whenFull(here); // already in
  });
});

describe('the loading screen', () => {
  it('has the network for the first view: the rest of the ring waits until it goes, and then comes two at a time', async () => {
    const f = fakeLoader(() => false);
    const s = streamerOf(f.loader, false);
    s.startSet(new Set([here]));
    let gone = (): void => {};
    s.holdRest(new Promise<void>((r) => { gone = r; }));
    void s.update(centre(), false, 0);
    await f.release(`${here}:0`);
    expect(f.log).toEqual([`${here}:0`]);
    gone(); await settle(); await settle();
    expect(f.pending.size).toBe(2);
    await f.release([...f.pending.keys()][0]!);
    expect(f.pending.size).toBe(2);
  });

  it('those who waited for a tile go on before the next loads start', async () => {
    const f = fakeLoader(() => false);
    const s = streamerOf(f.loader, false);
    let asked = 0;
    const full = s.update(centre(), true, 0).then(() => { asked = f.log.length; });
    for (let i = 0; i < 9; i++) {
      const name = [...f.pending.keys()].find((n) => n.endsWith(':0'))!;
      if (i < 8) { await f.release(name); continue; }
      f.pending.get(name)!(); f.pending.delete(name);
      await full;
    }
    expect(asked).toBe(9); // the full tiles alone
    await settle(); await settle();
    expect(f.log.length).toBeGreaterThan(9);
  });
});

describe('overlapping reconciliations', () => {
  it('fetch a tile once: one that landed while it waited in a later queue is not fetched again', async () => {
    const f = fakeLoader(() => false);
    const s = streamerOf(f.loader, false);
    const o = tileOrigin(tileId(C.i, C.j));
    // the view crosses into a neighbouring tile while the first ring is still arriving, again and again
    const ps: Promise<void>[] = [];
    for (let step = 0; step < 4; step++) {
      ps.push(s.update(new THREE.Vector3(o.x + 400 + step * 800, 0, o.z + 400), false, 0));
      await settle();
      // one tile lands each time, as the later ring queues are being worked through
      const name = [...f.pending.keys()][0];
      if (name) await f.release(name);
    }
    for (let i = 0; i < 200 && f.pending.size > 0; i++) { for (const name of [...f.pending.keys()]) await f.release(name); }
    await Promise.all(ps);
    const counts = new Map<string, number>();
    for (const l of f.log) counts.set(l, (counts.get(l) ?? 0) + 1);
    const twice = [...counts].filter(([, n]) => n > 1).map(([l]) => l);
    expect(twice).toEqual([]);
  });

  it('prints a tile again when its road rule comes late, once, and leaves the first print up until then', async () => {
    const f = fakeLoader(() => false);
    let came!: (v: boolean) => void;
    const late = new Promise<boolean>((r) => { came = r; });
    let prints = 0;
    const load = f.loader.load.bind(f.loader);
    f.loader.load = (id: TileId, lod: Lod, preview?: boolean) => load(id, lod, preview).then((t) => (t && id === here && prints++ === 0 ? { ...t, roadLate: late } : t));
    const s = streamerOf(f.loader, false);
    const done = s.update(centre(), 'nearest', 0);
    await f.release(`${here}:0`);
    await done;
    const first = s.loaded().get(here)!;
    expect(first.roadLate).toBe(late);
    came(true);
    await f.release(`${here}:0`);
    expect(s.loaded().get(here)).not.toBe(first);
    expect(s.loaded().get(here)!.roadLate).toBeUndefined();
    expect(f.log.filter((l) => l === `${here}:0`)).toHaveLength(2);
  });
});

/** The free camera after the first view, over the test's centre, with what each part of the game was told. */
function roaming(o: { spare?: number; variants?: boolean; roam?: boolean } = {}) {
  const f = fakeLoader(() => o.variants ?? false);
  const told: string[] = [];
  const part = (name: string) => ({ addTile: (t: LoadedTile) => { told.push(`${name}+${t.id}`); }, removeTile: (id: TileId) => { told.push(`${name}-${id}`); } });
  const walk = { set() {}, remove: (id: TileId) => { told.push(`walk-${id}`); } } as unknown as WalkWorld;
  const scene = new THREE.Scene();
  const s = new TileStreamer(scene, part('physics') as unknown as PhysicsHost, walk, part('props') as unknown as PropsRenderer, f.loader);
  s.previews = o.variants ?? false; s.roaming = o.roam ?? true; s.spareTiles = o.spare ?? 0;
  /** Let every load land that is asked for, until none is left. */
  const all = async () => { for (let i = 0; i < 400; i++) { if (f.pending.size === 0) { await settle(); if (f.pending.size === 0) return; } for (const name of [...f.pending.keys()]) await f.release(name); } };
  /** The ground in the scene is that of the loaded tiles, no more and no less: the valley overview is drawn everywhere else. */
  const agrees = () => scene.children.length === s.loaded().size && [...s.loaded().values()].every((t) => t.group.parent === scene);
  return { ...f, s, told, all, scene, agrees };
}
/** The middle of the tile `di`, `dj` from the test's centre. */
const at = (di: number, dj = 0): THREE.Vector3 => { const o = tileOrigin(tileId(C.i + di, C.j + dj)); return new THREE.Vector3(o.x + 400, 0, o.z + 400); };
/** A camera straight above a point that sees about `m` metres each way. */
const above = (p: THREE.Vector3, m: number): THREE.Camera => {
  const c = new THREE.OrthographicCamera(-m, m, m, -m, 1, 10_000);
  c.position.set(p.x, 5000, p.z); c.up.set(0, 0, -1); c.lookAt(p.x, 0, p.z); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c;
};

// with and without an outer ring of bare terrain
describe.each([5, -1])('a view that moves (terrain ring %i)', (outer) => {
  const near = RING_LEVELS.slice(0, 2), was = near.map((r) => r[2]);
  beforeEach(() => { for (const r of near) r[2] = outer; });
  afterEach(() => { near.forEach((r, i) => { r[2] = was[i]!; }); });

  it.each([true, false])('keeps a tile drawn until the one with the new detail is in, and its part in play ends at once (free camera: %s)', async (roam) => {
    const { s, all, release, told, pending } = roaming({ roam });
    void s.update(at(0), false, 0); await all();
    expect(s.loaded().get(here)?.lod).toBe(0);
    const full = s.loaded().get(here)!;
    told.length = 0;
    void s.update(at(0), false, 1); // the plain card city
    expect(s.loaded().get(here)?.group).toBe(full.group);
    expect(full.group.parent).not.toBeNull();
    expect(s.loaded().get(here)?.lod).toBe(1);
    expect(s.loaded().get(here)?.nav).toBeUndefined();
    expect(told).toEqual(expect.arrayContaining([`physics-${here}`, `walk-${here}`, `props-${here}`]));
    for (let i = 0; i < 50 && !pending.has(`${here}:1`); i++) for (const n of [...pending.keys()]) if (n !== `${here}:1`) await release(n);
    await release(`${here}:1`);
    expect(s.loaded().get(here)?.group).not.toBe(full.group);
    expect(full.group.parent).toBeNull();
  });

  it('gives a full tile its part in play back at once, with no load', async () => {
    const { s, all, told, log } = roaming();
    void s.update(at(0), false, 0); await all();
    void s.update(at(0), false, 1);
    told.length = 0; const asked = log.length;
    void s.update(at(0), false, 0);
    expect(s.loaded().get(here)?.lod).toBe(0);
    expect(told).toEqual(expect.arrayContaining([`physics+${here}`, `props+${here}`]));
    expect(log.slice(asked)).not.toContain(`${here}:0`);
  });

  it('past the last ring step leaves the picture to the valley overview, and stands every tile again at once on the way back', async () => {
    const { s, all, log, freed, agrees } = roaming({ spare: 10 });
    void s.update(at(0), false, 1); await all();
    const asked = log.length;
    for (const di of [0, 1]) {
      void s.update(at(di), false, 2); await all();
      expect(s.loaded().size).toBe(0);
      expect(agrees()).toBe(true);
    }
    expect(s.heightAt(at(0).x, at(0).z)).toBeUndefined();
    expect(freed).toEqual([]);
    const landed = s.landed;
    void s.update(at(0), false, 1);
    expect(s.loaded().size).toBe(ringTiles());
    expect(agrees()).toBe(true);
    expect(s.landed).toBeGreaterThan(landed); // a held picture is drawn again
    await all();
    expect(log).toHaveLength(asked);
  });

  it('where memory is short, lets a full tile that serves as a plain one go as soon as it is off the screen', async () => {
    for (const spare of [0, 10]) {
      const { s, all, freed, agrees } = roaming({ spare });
      s.look(above(at(0), 300));
      void s.update(at(0), false, 0); await all();
      void s.update(at(0), false, 1);
      expect(freed).toEqual([]);
      s.look(above(at(0), 300)); // the centre is the one on the screen
      expect(freed).toHaveLength(spare ? 0 : 8);
      expect(freed).not.toContain(`${here}:0`);
      expect(agrees()).toBe(true);
      await all();
      expect(s.loaded().size).toBe(ringTiles()); // each has its lighter print now
    }
  });

  it.each([0, 10])('on the way back from the valley overview, with short memory only the tiles in the picture stand at once and the others load again (spare %i)', async (spare) => {
    const { s, all, agrees } = roaming({ spare });
    s.look(above(at(0), 300));
    void s.update(at(0), false, 1); await all();
    const before = new Map([...s.loaded()].map(([id, t]) => [id, t.group]));
    void s.update(at(0), false, 2);
    expect(s.loaded().size).toBe(0);
    void s.update(at(0), false, 1);
    expect(s.loaded().get(here)?.group).toBe(before.get(here));
    expect(s.loaded().size).toBe(spare ? before.size : 1);
    expect(agrees()).toBe(true);
    await all();
    expect([...s.loaded().keys()].sort()).toEqual([...before.keys()].sort());
  });

  it('where memory is short, holds no full tile past the last ring step', async () => {
    const { s, all, freed } = roaming();
    void s.update(at(0), false, 0); await all();
    void s.update(at(0), false, 2);
    expect(freed.sort()).toEqual([...freed].filter((n) => n.endsWith(':0')));
    expect(freed).toHaveLength(9);
  });

  it('replaces a full tile on the screen by its lighter print before it loads anything off the screen', async () => {
    const { s, all, log } = roaming({ spare: 10 });
    s.look(above(at(0), 300));
    void s.update(at(0), false, 0); await all();
    const asked = log.length;
    void s.update(at(3), false, 1); // seven new columns of the ring are bare, none of them on the screen
    expect(log[asked]).toBe(`${here}:1`);
  });

  it('frees the memory of each tile that it lets go, once', async () => {
    const { s, all, freed, log } = roaming({ spare: 5 });
    for (let step = 0; step <= 3; step++) { void s.update(at(step * 3), false, step % 2); await all(); }
    expect(new Set(freed).size).toBe(freed.length);
    expect(log).toHaveLength(freed.length + s.loaded().size);
  });

  it('lets a tile off the screen go before one on it', async () => {
    const { s, all } = roaming({ spare: 1 });
    void s.update(at(0), false, 1); await all();
    const seen = tileId(C.i - RADIUS[1], C.j);
    s.look(above(at(-RADIUS[1]), 300));
    void s.update(at(1), false, 1);
    if (outer < 0) expect(s.loaded().has(seen)).toBe(true); // the only one of its column that is left
    await all();
    for (let di = 2; di < 5; di++) { void s.update(at(di), false, 1); await all(); }
    expect(s.loaded().has(tileId(C.i - Math.max(outer, RADIUS[1]), C.j + 1))).toBe(false);
    expect(s.loaded().has(seen)).toBe(true);
  });

  it('holds no more tiles than a full ring and the spare ones, and lets the first that left go first', async () => {
    const { s, all, agrees, pending, release } = roaming({ spare: 10 });
    for (let step = 0; step <= 4; step++) {
      void s.update(at(step * 2), false, step === 0 ? 0 : 1);
      expect(agrees()).toBe(true);
      await release([...pending.keys()][0]!);
      expect(agrees()).toBe(true);
      await all();
      expect(agrees()).toBe(true);
      expect(s.loaded().size).toBeLessThanOrEqual(ringTiles() + 10);
    }
    expect(s.loaded().size).toBe(ringTiles() + 10);
    expect(s.loaded().has(tileId(C.i - RADIUS[1], C.j))).toBe(false); // left at the first step
  });

  it('lets the kept tiles go when play starts at the same place and ring', async () => {
    const { s, all } = roaming({ spare: 40 });
    void s.update(at(0), false, 0); await all();
    void s.update(at(3), false, 0); await all();
    expect(s.loaded().size).toBeGreaterThan(ringTiles());
    s.roaming = false;
    void s.update(at(3), false, 0);
    expect(s.loaded().size).toBe(ringTiles());
  });

  it('keeps none once the player is on the ground', async () => {
    const { s, all } = roaming({ spare: 40 });
    void s.update(at(0), false, 1); await all();
    void s.update(at(3), false, 1); await all();
    expect(s.loaded().size).toBeGreaterThan(ringTiles());
    s.roaming = false;
    void s.update(at(3), false, 0); await all();
    expect(s.loaded().size).toBe(ringTiles());
    expect(s.lodAt(at(3).x, at(3).z)).toBe(0);
  });

  it('asks for what the picture shows first, the nearest first, and follows the camera when it moves', async () => {
    const { s, log, release, pending } = roaming();
    s.look(above(at(2, 2), 300)); // one tile fills the picture, and it is not the centre of the ring
    void s.update(at(0), false, 1);
    expect(log[0]).toBe(`${tileId(C.i + 2, C.j + 2)}:1`);
    s.look(above(at(-3, 1), 300));
    const asked = log.length;
    await release([...pending.keys()][1]!);
    expect(log[asked]).toBe(`${tileId(C.i - 3, C.j + 1)}:1`);
  });

  it('on the ground, asks for the outer rings once the full tiles are in', async () => {
    const { s, log, all, release, pending } = roaming({ roam: false });
    void s.update(at(0), false, 0);
    for (let i = 0; i < 8; i++) await release([...pending.keys()][0]!);
    expect(log.every((l) => l.endsWith(':0'))).toBe(true);
    await all();
    expect(s.loaded().size).toBe(ringTiles());
  });

  it('does not ask for a tile that the view has left behind', async () => {
    const { s, log, all } = roaming();
    void s.update(at(0), false, 1);
    const first = log.length;
    void s.update(at(9), false, 1); await all();
    const gone = tileId(C.i - 3, C.j);
    expect(log.slice(first).some((l) => l.startsWith(gone))).toBe(false);
  });

  it('asks again for a tile whose load gave up while the view was elsewhere', async () => {
    const { s, loader, all } = roaming();
    const load = loader.load.bind(loader);
    let giveUp = (): void => {};
    let first = true;
    loader.load = (id: TileId, lod: Lod, preview?: boolean, wanted?: () => boolean) => {
      if (id !== here || !first) return load(id, lod, preview, wanted);
      first = false;
      return new Promise((_, no) => { giveUp = () => { if (!wanted!()) no(new Error('no longer wanted')); }; });
    };
    void s.update(at(0), false, 1);
    void s.update(at(20), false, 1); giveUp(); // the ring has gone elsewhere
    void s.update(at(0), false, 1); await all();
    expect(s.loaded().get(here)?.lod).toBe(1);
  });

  it.each([true, false])('buildings stand when they arrive and do not fold away in the free camera only (free camera: %s)', async (roam) => {
    const scene = new THREE.Scene();
    const f = fakeLoader(() => false);
    const load = f.loader.load.bind(f.loader);
    f.loader.load = (...a) => load(...a).then((t) => ({ ...t!, built: bakeTile(syntheticTile([{ x: 100, z: 100, w: 10, d: 8, levels: 3, style: 0 }]), t!.group.position.x, t!.group.position.z)! }));
    const s = new TileStreamer(scene, stubs.physics, stubs.walk, stubs.props, f.loader, { rise: { time: { value: 10 } }, active: new Set() } as unknown as BuildingPaper);
    s.roaming = roam; s.spareTiles = 4;
    const heard: string[] = [];
    s.onGesture = (g) => { heard.push(g.key); };
    void s.update(at(0), false, 0);
    await f.release(`${here}:0`);
    expect(s.loaded().get(here)!.built!.endsAt > 10).toBe(!roam); // the rise ends later than now, or there is none
    void s.update(at(20), false, 0);
    expect(heard).toEqual(roam ? [] : [`${here}|up`, `${here}|down`]);
    expect(scene.children).toHaveLength(1); // still folding, or kept
  });

  it('knows when the picture waits for a tile', async () => {
    const { s, release, all } = roaming();
    s.look(above(at(0), 300));
    void s.update(at(0), false, 1);
    expect(s.missingInView).toBe(true);
    await release(`${here}:1`);
    expect(s.missingInView).toBe(false); // the rest of the ring is off the screen
    await all();
    void s.update(at(0), false, 2);
    expect(s.missingInView).toBe(false);
  });
});
