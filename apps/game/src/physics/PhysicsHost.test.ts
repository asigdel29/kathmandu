import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { TileId } from '@ktm/geo';
import type { LoadedTile } from '../world/TileLoader.ts';
import { PhysicsHost, type PhysicsKit } from './PhysicsHost.ts';

const tile = (id: string, x: number): LoadedTile => {
  const group = new THREE.Group(); group.position.set(x, 0, 0);
  return { id: id as TileId, group } as unknown as LoadedTile;
};

/** A stand-in for the physics chunk: records what the world was asked to build and in which order. A tile is `pieces` build steps. */
function fakeKit(pieces = 1) {
  const log: string[] = [];
  const gone = new Set<string>();
  let created = 0, warmed = 0;
  const kit = {
    Physics: {
      create: async () => {
        created++;
        return {
          tileSteps: (t: LoadedTile) => { gone.delete(t.id); return Array.from({ length: pieces }, (_, i) => () => { if (!gone.has(t.id)) log.push(pieces === 1 ? `+${t.id}` : `+${t.id}:${i}`); }); },
          removeTile: (id: string) => { gone.add(id); log.push(`-${id}`); },
          heroSteps: (s: string) => [() => { log.push(`+hero:${s}`); }],
          removeHero: (s: string) => log.push(`-hero:${s}`),
          step: () => log.push('step'),
          warm: () => { warmed++; },
        };
      },
    },
    KinematicBoxes: class { size = 0; },
  } as unknown as PhysicsKit;
  return { kit, log, created: () => created, warmed: () => warmed };
}
const later = () => new Promise<void>((r) => setTimeout(r, 20));

describe('PhysicsHost', () => {
  it('loads nothing until it is asked, and remembers the tiles announced meanwhile', async () => {
    const f = fakeKit();
    const load = vi.fn(async () => f.kit);
    const host = new PhysicsHost(load);
    host.addTile(tile('a', 0)); host.addTile(tile('b', 800));
    host.step(1 / 60);
    expect(load).not.toHaveBeenCalled();
    expect(host.isReady).toBe(false);
    expect(host.physics).toBeUndefined();
    host.preload();
    expect(load).toHaveBeenCalledTimes(1);
    host.preload(); await host.ready();
    expect(load).toHaveBeenCalledTimes(1);
    expect(f.created()).toBe(1);
    expect(host.isReady).toBe(true);
    expect(f.log).toEqual(['+a', '+b']);
  });

  it('builds the tiles nearest the focus first', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    host.addTile(tile('far', 4000)); host.addTile(tile('near', 0)); host.addTile(tile('mid', 1600));
    host.setFocus(100, 100);
    await host.ready();
    expect(f.log).toEqual(['+near', '+mid', '+far']);
  });

  it('skips a tile that left before the world was up, and takes one that arrived while it loaded', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => { await Promise.resolve(); return f.kit; });
    host.addTile(tile('gone', 0)); host.addTile(tile('stays', 800));
    const ready = host.ready();
    host.removeTile('gone' as TileId);
    host.addTile(tile('late', 1600));
    await ready;
    expect(f.log.sort()).toEqual(['+late', '+stays']);
  });

  it('passes tiles and heroes to the world once it is up, a slice later, and steps it', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    await host.ready();
    host.addTile(tile('x', 0)); host.addHero('temple', new THREE.Group(), []);
    await later();
    host.step(1 / 60);
    host.removeTile('x' as TileId); host.removeHero('temple');
    expect(f.log).toEqual(['+x', '+hero:temple', 'step', '-x', '-hero:temple']);
    expect(host.steps).toBe(1); // a body made now is known to the world from the next step on
  });

  it('takes the world\'s first step once the first colliders are in, before it is ready, and only once', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    host.addTile(tile('a', 0));
    await host.ready();
    expect(f.warmed()).toBe(1);
    host.addTile(tile('b', 800)); await later();
    expect(f.warmed()).toBe(1);
  });

  it('builds what arrives after the world is up piece by piece, and drops the pieces of a tile that left', async () => {
    const f = fakeKit(4);
    const host = new PhysicsHost(async () => f.kit);
    await host.ready();
    const real = performance.now.bind(performance);
    let fake = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => { fake += 4; return real() + fake; }); // two pieces fill a slice
    host.addTile(tile('a', 0)); host.addTile(tile('b', 800));
    expect(f.log).toEqual([]); // nothing builds inside the frame that announced the tile
    await later();
    vi.restoreAllMocks();
    expect(f.log).toEqual(['+a:0', '+a:1', '+a:2', '+a:3', '+b:0', '+b:1', '+b:2', '+b:3']);

    const g = fakeKit(4);
    const h = new PhysicsHost(async () => g.kit);
    await h.ready();
    vi.spyOn(performance, 'now').mockImplementation(() => { fake += 4; return real() + fake; });
    h.addTile(tile('c', 0));
    await new Promise<void>((r) => setTimeout(r, 0)); // the first slice
    h.removeTile('c' as TileId);
    await later();
    vi.restoreAllMocks();
    expect(g.log.filter((l) => l.startsWith('+')).length).toBeLessThan(4);
    expect(g.log).toContain('-c');
  });

  it('gives the main thread back while it builds many tiles', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    for (let i = 0; i < 6; i++) host.addTile(tile(`t${i}`, i * 800));
    const spy = vi.spyOn(globalThis, 'setTimeout');
    // every read of the clock moves it on 5 ms, so each tile fills a slice of its own
    const real = performance.now.bind(performance);
    let fake = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => { fake += 5; return real() + fake; });
    await host.ready();
    const yields = spy.mock.calls.length;
    vi.restoreAllMocks();
    expect(yields).toBeGreaterThan(1);
    expect(f.log).toHaveLength(6);
  });

  it('can be asked again after the chunk failed to load', async () => {
    const f = fakeKit();
    let n = 0;
    const host = new PhysicsHost(async () => { if (n++ === 0) throw new Error('offline'); return f.kit; });
    await expect(host.ready()).rejects.toThrow('offline');
    expect(host.started).toBe(false);
    await host.ready();
    expect(host.isReady).toBe(true);
  });
});
