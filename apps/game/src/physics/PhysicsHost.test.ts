import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { TileId } from '@ktm/geo';
import type { LoadedTile } from '../world/TileLoader.ts';
import { PhysicsHost, type PhysicsKit } from './PhysicsHost.ts';

const tile = (id: string, x: number): LoadedTile => {
  const group = new THREE.Group(); group.position.set(x, 0, 0);
  return { id: id as TileId, group } as unknown as LoadedTile;
};

/** A hero's root standing at x. */
const at = (x: number): THREE.Group => { const g = new THREE.Group(); g.position.set(x, 0, 400); return g; };

/** A stand-in for the physics chunk: records what the world was asked to build and in which order. */
function fakeKit() {
  const log: string[] = [];
  let created = 0;
  const kit = {
    Physics: { create: async () => { created++; return { addTile: (t: LoadedTile) => log.push(`+${t.id}`), removeTile: (id: string) => log.push(`-${id}`), addHero: (s: string) => log.push(`+hero:${s}`), removeHero: (s: string) => log.push(`-hero:${s}`), step: () => log.push('step') }; } },
    KinematicBoxes: class { size = 0; },
  } as unknown as PhysicsKit;
  return { kit, log, created: () => created };
}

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
    await host.settled();
    expect(f.log).toEqual(['+a', '+b']);
  });

  it('builds the tiles nearest the focus first', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    host.addTile(tile('far', 4000)); host.addTile(tile('near', 0)); host.addTile(tile('mid', 1600));
    host.setFocus(100, 100);
    await host.ready();
    await host.settled();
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
    await host.settled();
    expect(f.log.sort()).toEqual(['+late', '+stays']);
  });

  it('passes tiles and heroes straight to the world once it is up, and steps it', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    await host.ready();
    host.addTile(tile('x', 0)); host.addHero('temple', new THREE.Group(), []);
    host.step(1 / 60);
    host.removeTile('x' as TileId); host.removeHero('temple');
    expect(f.log).toEqual(['+x', '+hero:temple', 'step', '-x', '-hero:temple']);
    expect(host.steps).toBe(1); // a body made now is known to the world from the next step on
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
    host.setFocus(2400, 400); // the six tiles lie in a row: every one is within reach of the focus, so all are built before the world is up
    await host.ready(Infinity);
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

  it('is up as soon as the tiles round the focus are built, and builds the rest after, one at a time', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    // a row of tiles 800 m wide; the focus stands in the second, 100 m from the first
    for (let i = 0; i < 6; i++) host.addTile(tile(`t${i}`, i * 800));
    host.addHero('near', at(1000), []); host.addHero('far', at(4000), []);
    host.setFocus(900, 400);
    await host.ready();
    expect(host.isReady).toBe(true);
    expect(f.log).toEqual(['+t1', '+t0', '+hero:near']); // the tile under the focus, the one within reach, the hero beside them
    await host.settled();
    expect(f.log.slice(3)).toEqual(['+t2', '+t3', '+t4', '+t5', '+hero:far']);
  });

  it('builds the tiles round a new focus before it answers again', async () => {
    const f = fakeKit();
    let hold: (() => void) | undefined;
    const host = new PhysicsHost(async () => f.kit, () => new Promise<void>((r) => { hold = r; }));
    for (let i = 0; i < 6; i++) host.addTile(tile(`t${i}`, i * 800));
    host.setFocus(400, 400);
    await host.ready();
    expect(f.log).toEqual(['+t0']); // the rest waits for a frame that this test never gives
    host.setFocus(4400, 400); // "Drive here", far from where the world was first asked for
    await host.ready();
    expect(f.log).toEqual(['+t0', '+t5']); // the ground under the new focus, ahead of the tiles that were waiting
    hold?.();
  });

  it('takes a tile that arrives while the rest is being built once only', async () => {
    const f = fakeKit();
    const host = new PhysicsHost(async () => f.kit);
    host.addTile(tile('a', 0)); host.addTile(tile('b', 4000));
    host.setFocus(400, 400);
    await host.ready();
    host.addTile(tile('c', 8000)); // the world is up: straight in
    await host.settled();
    expect(f.log.sort()).toEqual(['+a', '+b', '+c']);
  });

  it('asks once for a chunk that did not come, however many frames preload it; ready asks again', async () => {
    const f = fakeKit();
    const load = vi.fn(async (): Promise<PhysicsKit> => { throw new Error('offline'); });
    const host = new PhysicsHost(load);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (let frame = 0; frame < 100; frame++) { host.preload(); await new Promise((r) => setTimeout(r, 0)); }
    expect(load).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    load.mockImplementation(async () => f.kit);
    await host.ready();
    expect(load).toHaveBeenCalledTimes(2);
    expect(host.isReady).toBe(true);
  });
});
