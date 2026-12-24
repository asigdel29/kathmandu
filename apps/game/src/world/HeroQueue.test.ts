/** The order the paper landmarks are built in: one at a time, the nearest first, and the start waits for those beside the player alone. */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { localToLonLat } from '@ktm/geo';
import { Manifest } from '@ktm/schema';
import boudhanath from '../../../../world/heroes/boudhanath/paper.json';
import { fakePaper } from '../paper/landmarks/testkit.ts';
import { prints } from '../paper/prints/service.ts';
import { behindTheScreen } from '../boot/width.ts';
import { HeroLoader, NEAR_HERO_M, SOON_HERO_M } from './HeroLoader.ts';

const at = (x: number) => ({ tile: 'x12_y18', ...localToLonLat(x, 0), rotationDeg: 0, scale: 1, paper: boudhanath });
const manifest = Manifest.parse({
  version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {},
  heroes: { far: at(900), beside: at(NEAR_HERO_M / 2), middle: at(400) },
});
const loaded = new Map([['x12_y18', {}]]);

describe('the paper landmarks queue', () => {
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
    let released = 0; // pictures let go before the build replays them
    const record = { sig: 'none', image: { close }, glow: null };
    void open.then(() => { released = close.mock.calls.length; });
    answer([record]);
    await back;
    expect([released, loader.groups().size]).toEqual([0, 1]);
    prepare.mockRestore();
  }, 40_000);

  it('gives a landmark that appears around the player its walls only once he has left its footprint', async () => {
    let gameUp!: () => void;
    const later = new Promise<void>((resolve) => { gameUp = resolve; });
    const body = { x: 900, z: 0 }, walk = { set: vi.fn(), remove: vi.fn() }, physics = { addHero: vi.fn(), removeHero: vi.fn() };
    const square = { ...at(900), footprint: [[-30, -30], [30, -30], [30, 30], [-30, 30]] };
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', Manifest.parse({ ...manifest, heroes: { square } }), () => 1400, { paper: fakePaper(), focus: () => ({ x: 0, z: 0 }), later, body: () => body, walk: walk as never, physics });
    await loader.update(loaded);
    gameUp();
    await vi.waitFor(() => expect(loader.groups().size).toBe(1), { timeout: 20_000 });
    expect([walk.set.mock.calls.length, physics.addHero.mock.calls.length]).toEqual([0, 0]);
    body.x = 1000; // he walks out
    await vi.waitFor(() => expect([walk.set.mock.calls.length, physics.addHero.mock.calls.length]).toEqual([1, 1]), { timeout: 5_000 });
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
