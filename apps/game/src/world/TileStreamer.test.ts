import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { tileId, tileIndexAt, tileOrigin, type TileId } from '@ktm/geo';
import type { PhysicsHost } from '../physics/PhysicsHost.ts';
import type { WalkWorld } from '../physics/walker.ts';
import type { PropsRenderer } from './PropsRenderer.ts';
import type { LoadedTile, Lod, TileLoader } from './TileLoader.ts';
import { TileStreamer } from './TileStreamer.ts';

const C = { i: 14, j: 17 };
const centre = (): THREE.Vector3 => { const o = tileOrigin(tileId(C.i, C.j)); return new THREE.Vector3(o.x + 400, 0, o.z + 400); };

/** A loader that answers when told to: every load is a call in `log` that settles when its `release` runs. */
function fakeLoader(variants: (id: TileId) => boolean) {
  const log: string[] = [];
  const pending = new Map<string, () => void>();
  const loader = {
    hasVariant: variants,
    load(id: TileId, lod: Lod, preview = false): Promise<LoadedTile> {
      const name = `${id}:${preview ? 'preview' : lod}`;
      log.push(name);
      return new Promise((resolve) => {
        pending.set(name, () => {
          const group = new THREE.Group();
          resolve({ id, lod: preview ? 1 : lod, ...(preview ? { preview } : {}), group, height: new Float32Array(65 * 65), page: { group, dispose() {}, stepOffset: () => 0, relief: undefined, stats: undefined } } as unknown as LoadedTile);
        });
      });
    },
  };
  const release = async (name: string) => { for (let i = 0; i < 20 && !pending.has(name); i++) await new Promise((r) => setTimeout(r, 0)); pending.get(name)!(); pending.delete(name); await new Promise((r) => setTimeout(r, 0)); };
  return { loader: loader as unknown as TileLoader, log, release, pending };
}

const stubs = { physics: { addTile() {}, removeTile() {} } as unknown as PhysicsHost, walk: { set() {}, remove() {} } as unknown as WalkWorld, props: { addTile() {}, removeTile() {} } as unknown as PropsRenderer };
const streamerOf = (loader: TileLoader, previews: boolean) => { const s = new TileStreamer(new THREE.Scene(), stubs.physics, stubs.walk, stubs.props, loader); s.previews = previews; return s; };
const here = tileId(C.i, C.j);
const settle = () => new Promise((r) => setTimeout(r, 0));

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
