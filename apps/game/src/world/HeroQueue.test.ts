/** The order the paper landmarks are built in: one at a time, the nearest first, and the start waits for those beside the player alone. */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { localToLonLat } from '@ktm/geo';
import { Manifest } from '@ktm/schema';
import boudhanath from '../../../../world/heroes/boudhanath/paper.json';
import { fakePaper } from '../paper/landmarks/testkit.ts';
import { prints } from '../paper/prints/service.ts';
import { behindTheScreen } from '../boot/width.ts';
import { heroReach, HeroLoader, NEAR_HERO_M, SOON_HERO_M } from './HeroLoader.ts';

const at = (x: number) => ({ tile: 'x12_y18', ...localToLonLat(x, 0), rotationDeg: 0, scale: 1, paper: boudhanath });
const manifest = Manifest.parse({
  version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {},
  heroes: { far: at(900), beside: at(NEAR_HERO_M / 2), middle: at(400) },
});
const loaded = new Map([['x12_y18', {}]]);

describe('the paper landmarks queue', () => {
  it('builds every one again after the GPU lost their sheets', async () => {
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper() });
    await loader.update(loaded);
    const before = [...loader.groups().values()];
    loader.reprint();
    await vi.waitFor(() => expect(loader.groups().size).toBe(before.length), { timeout: 20_000 });
    for (const g of loader.groups().values()) expect(before).not.toContain(g);
    for (const g of before) expect(g.parent).toBeNull();
  }, 40_000);

  it('builds the one beside the player, then, once the game is up, the others nearest first', async () => {
    const scene = new THREE.Scene(), paper = fakePaper();
    let gameUp!: () => void;
    const later = new Promise<void>((resolve) => { gameUp = resolve; });
    // the middle one is beyond SOON_HERO_M, so it waits for the game
    const loader = new HeroLoader(scene, 'https://example.com/world/', manifest, () => 1400, { paper, focus: () => ({ x: 0, z: 0 }), later });
    await loader.update(loaded);
    expect([...loader.groups().keys()]).toEqual(['beside']);
    gameUp();
    await vi.waitFor(() => expect([...loader.groups().keys()]).toEqual(['beside', 'middle', 'far']), { timeout: 20_000 });
  }, 30_000);

  it('still builds one the player comes beside while the others wait for the game', async () => {
    const focus = { x: 0, z: 0 };
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper(), focus: () => focus, later: new Promise<void>(() => {}) });
    await loader.update(loaded);
    focus.x = 900; // a start that sets him down elsewhere before the game is up
    await loader.update(loaded);
    expect([...loader.groups().keys()]).toEqual(['beside', 'far']);
  }, 30_000);

  it('waits for one whose ground the player is on, however far its anchor', async () => {
    const wide = Manifest.parse({ ...manifest, heroes: { wide: { ...at(400), footprint: [[-390, -10], [390, -10], [390, 10], [-390, 10]] } } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', wide, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), later: new Promise<void>(() => {}) });
    await loader.update(loaded);
    expect([...loader.groups().keys()]).toEqual(['wide']);
  }, 30_000);

  it('leaves nothing behind when the tile goes while a landmark is being built', async () => {
    const scene = new THREE.Scene(), walk = { set: vi.fn(), remove: vi.fn() }, physics = { addHero: vi.fn(), removeHero: vi.fn() };
    const loader = new HeroLoader(scene, 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper(), walk: walk as never, physics });
    for (const ticks of [0, 1, 2]) { // before its cards are asked for, and while its sheets are being made
      const started = loader.update(loaded);
      for (let i = 0; i < ticks; i++) await new Promise((resolve) => setTimeout(resolve, 0));
      await loader.update(new Map());
      await started;
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect([scene.children.length, loader.groups().size, walk.set.mock.calls.length - walk.remove.mock.calls.length, physics.addHero.mock.calls.length - physics.removeHero.mock.calls.length], `gone after ${ticks}`).toEqual([0, 0, 0, 0]);
    }
  }, 30_000);

  it('builds the ones around the player before the game is up, without holding the start for them', async () => {
    const around = Manifest.parse({ ...manifest, heroes: { around: at(SOON_HERO_M - 50), far: at(900) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', around, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), later: new Promise<void>(() => {}) });
    await loader.update(loaded);
    expect(loader.groups().size).toBe(0);
    await vi.waitFor(() => expect([...loader.groups().keys()]).toEqual(['around']), { timeout: 20_000 });
  }, 30_000);

  it('asks for the cards of the ones around the player together, before the first is built', async () => {
    behindTheScreen.on = true;
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    const asked: string[] = [], prepare = vi.spyOn(prints, 'prepare').mockImplementation((job) => { asked.push((job as { slug: string }).slug); return Promise.resolve(undefined); });
    const around = Manifest.parse({ ...manifest, heroes: { one: at(20), two: at(SOON_HERO_M - 100), three: at(SOON_HERO_M - 50), far: at(900) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', around, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), later: new Promise<void>(() => {}) });
    const started = loader.update(loaded);
    expect([asked, loader.groups().size]).toEqual([['one', 'two', 'three'], 0]);
    await started;
    await vi.waitFor(() => expect(loader.groups().size).toBe(3), { timeout: 20_000 });
    expect(asked).toHaveLength(3); // asked once each
    prepare.mockRestore();
    vi.unstubAllGlobals();
    behindTheScreen.on = false;
  }, 30_000);

  it('on a phone asks for the two around the player together behind the loading screen, and builds them without a pause', async () => {
    const answers: (() => void)[] = [];
    const prepare = vi.spyOn(prints, 'prepare').mockImplementation(() => new Promise((resolve) => { answers.push(() => resolve(undefined)); }));
    const two = Manifest.parse({ ...manifest, heroes: { one: at(20), two: at(SOON_HERO_M - 100) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', two, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), budget: 100e6, later: new Promise<void>(() => {}) });
    void loader.update(loaded);
    await vi.waitFor(() => expect(answers.length).toBe(2));
    expect(loader.groups().size).toBe(0);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now()); // it stands still, so a pause would never end, however long the builds take
    for (const answer of answers) answer();
    await vi.waitFor(() => expect(loader.groups().size).toBe(2), { timeout: 20_000 });
    clock.mockRestore();
    prepare.mockRestore();
  }, 30_000);

  it('on a phone prints one landmark at a time once the game is up', async () => {
    const prepare = vi.spyOn(prints, 'prepare').mockImplementation(() => new Promise(() => {}));
    const two = Manifest.parse({ ...manifest, heroes: { one: at(20), two: at(SOON_HERO_M - 100) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', two, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), budget: 100e6 });
    void loader.update(loaded);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(prepare).toHaveBeenCalledTimes(1);
    prepare.mockRestore();
  }, 30_000);

  it.each([['a phone', 100e6, true], ['a desktop', 1e9, false]])('on %s asks for a print shared between the workers behind the loading screen of a phone alone, and never in play', async (_, budget, shared) => {
    const asked: unknown[] = [], prepare = vi.spyOn(prints, 'prepare').mockImplementation((_job, _always, share) => { asked.push(share); return Promise.resolve(undefined); });
    const one = Manifest.parse({ ...manifest, heroes: { one: at(20) } });
    let start!: () => void;
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', one, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), budget, later: new Promise<void>((resolve) => { start = resolve; }) });
    void loader.update(loaded);
    await vi.waitFor(() => expect(loader.groups().size).toBe(1), { timeout: 20_000 });
    expect(asked).toEqual([shared]);
    start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    loader.reprint(); // the same landmark, now in play
    await vi.waitFor(() => expect(asked.length).toBeGreaterThan(1), { timeout: 20_000 });
    expect(asked.slice(1)).not.toContain(true);
    prepare.mockRestore();
  }, 50_000);

  it('builds one whose cards are in while a nearer print is still open', async () => {
    let answer!: (r: undefined) => void;
    const prepare = vi.spyOn(prints, 'prepare').mockImplementation((job) => ((job as { slug: string }).slug === 'large' ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve(undefined)));
    const two = Manifest.parse({ ...manifest, heroes: { large: at(20), small: at(100) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', two, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }) });
    void loader.update(loaded);
    await vi.waitFor(() => expect([...loader.groups().keys()]).toEqual(['small']), { timeout: 20_000 });
    answer(undefined);
    await vi.waitFor(() => expect([...loader.groups().keys()]).toEqual(['small', 'large']), { timeout: 20_000 });
    prepare.mockRestore();
  }, 40_000);

  it('builds a landmark whose tile was left and entered again, twice, while its cards were still being printed', async () => {
    let answer!: (r: unknown) => void;
    const open = new Promise((resolve) => { answer = resolve; }); // the service answers every ask of an open job with one record
    const prepare = vi.spyOn(prints, 'prepare').mockImplementation(() => open as never);
    const close = vi.fn(), one = Manifest.parse({ ...manifest, heroes: { one: at(20) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', one, () => 1400, { paper: fakePaper() });
    for (let visit = 0; visit < 2; visit++) { void loader.update(loaded); await loader.update(new Map()); }
    const back = loader.update(loaded);
    let released = -1; // pictures let go by the time the build takes the record
    const replay = vi.spyOn(prints, 'replay').mockImplementation((_, build) => { released = close.mock.calls.length; return { result: build(), stats: { hit: 0, miss: 0 } }; });
    answer([{ sig: 'none', image: { close }, glow: null }]);
    await back;
    expect([released, loader.groups().size]).toEqual([0, 1]);
    replay.mockRestore();
    prepare.mockRestore();
  }, 40_000);

  /** A loader of one landmark that appears while `bodies` stand somewhere, and what it gave the world. */
  const appearing = (bodies: () => { x: number; z: number; r: number }[], clear?: (touches: (x: number, z: number, r: number) => boolean) => void) => {
    const walk = { set: vi.fn(), remove: vi.fn() }, physics = { addHero: vi.fn(), removeHero: vi.fn() };
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', Manifest.parse({ ...manifest, heroes: { one: at(900) } }), () => 1400, { paper: fakePaper(), bodies, clear, walk: walk as never, physics });
    return { loader, walk, physics, given: () => [walk.set.mock.calls.length, physics.addHero.mock.calls.length] };
  };
  /** The outermost point of the landmark to the east, found with the rule itself. */
  const eastEdge = async (): Promise<number> => {
    let touches!: (x: number, z: number, r: number) => boolean;
    const { loader } = appearing(() => [], (t) => { touches = t; });
    await loader.update(loaded);
    let x = 1100;
    while (!touches(x, 0, 0)) x -= 0.1;
    return x;
  };

  it('keeps walls and walk surface back from a vehicle that only reaches over the edge, until it has left', async () => {
    const edge = await eastEdge();
    const taxi = { x: edge + 1.5, z: 0, r: 2.3 }; // its centre is outside every piece
    const { loader, given } = appearing(() => [taxi]);
    await loader.update(loaded);
    expect([given(), loader.surfaceAt(900, 0)]).toEqual([[0, 0], undefined]);
    taxi.x = edge + 20;
    await vi.waitFor(() => expect(given()).toEqual([1, 1]), { timeout: 5_000 });
    expect(loader.surfaceAt(900, 0)).toBeDefined();
  }, 60_000);

  it('is not held back by a body that stands far from it', async () => {
    const { loader, given } = appearing(() => [{ x: 1500, z: 0, r: 4 }]);
    await loader.update(loaded);
    expect(given()).toEqual([1, 1]);
  }, 30_000);

  it('does not wait for a parked vehicle: it asks for it to be taken away', async () => {
    const clear = vi.fn();
    const { loader, given } = appearing(() => [], clear);
    await loader.update(loaded);
    expect(given()).toEqual([1, 1]);
    expect(clear.mock.calls[0]![0](900, 0, 2)).toBe(true);
    expect(clear.mock.calls[0]![0](1500, 0, 2)).toBe(false);
  }, 30_000);

  it('takes flat paving for ground: only what stands on it, or a terrace, is touched', () => {
    const group = new THREE.Group();
    const paving = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2)); paving.position.y = 0.1;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 1)); wall.position.set(15, 1.5, 0);
    group.add(paving, wall);
    const touches = heroReach(group, { solids: [], heightAt: (x) => (x < -10 ? 2 : 0.1) });
    expect([touches(0, 0, 0.5), touches(15, 1.8, 0.5), touches(-15, 0, 0.5)]).toEqual([false, true, true]);
  });

  it('shuts nobody in: a court with no way out counts as its walls, one with a gate does not', () => {
    const court = (gate: boolean) => {
      const group = new THREE.Group();
      for (const [x, z, w, d] of [[0, -10, 21, 1], [-10, 0, 1, 21], [10, 0, 1, 21], ...(gate ? [[-6, 10, 9, 1], [6, 10, 9, 1]] : [[0, 10, 21, 1]])] as [number, number, number, number][]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 3, d)); wall.position.set(x, 1.5, z); group.add(wall);
      }
      return heroReach(group, { solids: [], heightAt: () => null })(0, 0, 0.5);
    };
    expect([court(false), court(true)]).toEqual([true, false]);
  });

  it('asks for the player\'s things to be moved while the walls wait for them', async () => {
    const waiting = vi.fn();
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', Manifest.parse({ ...manifest, heroes: { one: at(900) } }), () => 1400, { paper: fakePaper(), bodies: () => [{ x: 900, z: 0, r: 2 }], waiting });
    await loader.update(loaded);
    expect(waiting.mock.calls[0]![0](900, 0, 2)).toBe(true);
    await loader.update(new Map()); // the tile leaves: the wait ends
  }, 30_000);

  it('gives no walls to a landmark whose tile left while they waited', async () => {
    const walker = { x: 900, z: 0, r: 0.5 };
    const { loader, given } = appearing(() => [walker]);
    await loader.update(loaded);
    await loader.update(new Map());
    walker.x = 1500;
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(given()).toEqual([0, 0]);
  }, 30_000);

  it('holds the far ones back while one around the player is still being printed, and builds them after', async () => {
    let answer!: (r: undefined) => void;
    const prepare = vi.spyOn(prints, 'prepare').mockImplementation((job) => ((job as { slug: string }).slug === 'near' ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve(undefined)));
    const two = Manifest.parse({ ...manifest, heroes: { near: at(20), far: at(900) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', two, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }) });
    void loader.update(loaded);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect([...loader.groups().keys()]).toEqual([]);
    answer(undefined);
    await vi.waitFor(() => expect([...loader.groups().keys()]).toEqual(['near', 'far']), { timeout: 20_000 });
    prepare.mockRestore();
  }, 40_000);

  it('goes on past a build that threw, and builds that one at the next update', async () => {
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper() });
    vi.spyOn(loader as unknown as { buildPaper(): Promise<void> }, 'buildPaper').mockRejectedValueOnce(new Error('thrown'));
    const warn = vi.spyOn(console, 'warn');
    await loader.update(loaded); // settles, the others built
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('thrown'));
    expect(loader.groups().size).toBe(2);
    await loader.update(loaded);
    expect(loader.groups().size).toBe(3);
  }, 40_000);

  it('still builds every landmark when a print cannot be asked for', async () => {
    const prepare = vi.spyOn(prints, 'prepare').mockImplementation((job) => { if ((job as { slug: string }).slug === 'beside') throw new Error('no clone'); return Promise.resolve(undefined); });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper() });
    await loader.update(loaded);
    expect(loader.groups().size).toBe(3);
    prepare.mockRestore();
  }, 30_000);

  it('measures from where the player is taken when the caller says so', async () => {
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), later: new Promise<void>(() => {}) });
    await loader.update(loaded, { x: 900, z: 0 });
    expect(loader.groups().has('far')).toBe(true);
  }, 30_000);

  it('keeps the number of live sheet textures when a tile is left and entered again', async () => {
    const scene = new THREE.Scene(), live = new Set<THREE.Texture>();
    const loader = new HeroLoader(scene, 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper() });
    const counts: number[] = [];
    for (let visit = 0; visit < 3; visit++) {
      await loader.update(loaded);
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
        if (!m?.userData?.sheet) return;
        for (const t of [m.map, m.emissiveMap]) if (t && !live.has(t)) { live.add(t); t.addEventListener('dispose', () => live.delete(t)); }
      });
      expect(live.size).toBeGreaterThan(0);
      await loader.update(new Map());
      counts.push(live.size);
    }
    expect(counts).toEqual([0, 0, 0]);
  }, 60_000);

  it('waits for every one when there is no player to measure from', async () => {
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper() });
    await loader.update(loaded);
    expect(loader.groups().size).toBe(3);
  }, 30_000);

  it('drops a queued landmark whose tile left, and settles', async () => {
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper: fakePaper() });
    const first = loader.update(loaded);
    await loader.update(new Map());
    await first;
    expect(loader.groups().size).toBe(0);
  }, 30_000);
});
