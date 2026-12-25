import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { BASE_ELEVATION_M, lonLatToLocal } from '@ktm/geo';
import { Manifest } from '@ktm/schema';
import { HERO_SPAWN_OFFSET_M, HeroLoader, applyHeroTransform, frameHeightAt, heroModelUrl, heroSpawn, heroTransform } from './HeroLoader.ts';
import { TRIES } from './tileFetch.ts';

const SHA = 'a'.repeat(64);
const BASE = 'https://example.com/world/';
const manifest = Manifest.parse({
  version: 1, generatedAt: '2026-11-26T12:00:00Z', tileSize: 800, baseUrl: BASE,
  grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {},
  heroes: { swayambhu: { tile: 'x12_y18', url: `${BASE}heroes/swayambhu/${SHA}/model.glb`, sha256: SHA, lat: 27.7149, lon: 85.2904, rotationDeg: 30, scale: 2 } },
});
const hero = manifest.heroes.swayambhu!;
const anchor = lonLatToLocal(hero.lon, hero.lat);

describe('heroTransform', () => {
  it('places the model at the anchor on the terrain', () => {
    const t = heroTransform(hero, () => 1420.5);
    expect(t.position.x).toBeCloseTo(anchor.x, 3);
    expect(t.position.z).toBeCloseTo(anchor.z, 3);
    expect(t.position.y).toBeCloseTo(1420.5 - BASE_ELEVATION_M, 6);
    expect(t.rotationY).toBe(-30 * Math.PI / 180);
    expect(t.scale).toBe(2);
  });
  it('falls back to base elevation when height is unknown', () => {
    expect(heroTransform(hero, () => undefined).position.y).toBe(0);
  });
  it('passes the anchor to heightAt', () => {
    const h = vi.fn((_x: number, _z: number) => 1300);
    heroTransform(hero, h);
    expect(h.mock.calls[0]![0]).toBeCloseTo(anchor.x, 3);
    expect(h.mock.calls[0]![1]).toBeCloseTo(anchor.z, 3);
  });
});

describe('applyHeroTransform', () => {
  it('sets position, rotation and scale on a group', () => {
    const g = new THREE.Group();
    applyHeroTransform(g, heroTransform(hero, () => 1420.5));
    expect(g.position.x).toBeCloseTo(anchor.x, 3);
    expect(g.position.y).toBeCloseTo(120.5, 3);
    expect(g.position.z).toBeCloseTo(anchor.z, 3);
    expect(g.rotation.y).toBeCloseTo(-30 * Math.PI / 180, 12);
    expect(g.scale.x).toBe(2); expect(g.scale.y).toBe(2); expect(g.scale.z).toBe(2);
  });
});

describe('heroSpawn / heroModelUrl', () => {
  it('spawns south of the anchor', () => {
    const s = heroSpawn(hero);
    expect(s.x).toBeCloseTo(anchor.x, 6);
    expect(s.z).toBeCloseTo(anchor.z + HERO_SPAWN_OFFSET_M, 6);
    expect(HERO_SPAWN_OFFSET_M).toBe(60);
  });
  it('builds the published model url', () => {
    expect(heroModelUrl(BASE, 'swayambhu', SHA)).toBe(`${BASE}heroes/swayambhu/${SHA}/model.glb`);
  });
});

describe('HeroLoader', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('warns once and adds nothing when the model is missing', async () => {
    const fetchMock = vi.fn(async () => new Response('nope', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = new THREE.Scene();
    const loader = new HeroLoader(scene, BASE, manifest, () => 1400);
    const loaded = new Map([['x12_y18', {}]]);
    await expect(loader.update(loaded)).resolves.toBeUndefined();
    await expect(loader.update(loaded)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(heroModelUrl(BASE, 'swayambhu', SHA), expect.anything());
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('swayambhu');
    expect(scene.children).toHaveLength(0);
    expect(loader.get('swayambhu')).toBeUndefined();
  });

  it('skips heroes whose tile is not loaded or whose height is unknown', async () => {
    const fetchMock = vi.fn(async () => new Response('nope', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const scene = new THREE.Scene();
    await new HeroLoader(scene, BASE, manifest, () => 1400).update(new Map([['x01_y01', {}]]));
    await new HeroLoader(scene, BASE, manifest, () => undefined).update(new Map([['x12_y18', {}]]));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks again for a model, and places it when the third try works', async () => {
    vi.useFakeTimers();
    const gltf = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'body' }] });
    let n = 0;
    const fetchMock = vi.fn(async () => { if (++n < 3) throw new TypeError('access control checks'); return new Response(gltf); });
    vi.stubGlobal('fetch', fetchMock);
    const loader = new HeroLoader(new THREE.Scene(), BASE, manifest, () => 1400);
    const done = loader.update(new Map([['x12_y18', {}]]));
    await vi.runAllTimersAsync(); await done;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(loader.get('swayambhu')).toBeDefined();
    vi.useRealTimers();
  });

  it('gives a model up after the last try, warns once and does not ask again', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => { throw new Error('offline'); });
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const loader = new HeroLoader(new THREE.Scene(), BASE, manifest, () => 1400);
    const loaded = new Map([['x12_y18', {}]]);
    for (let i = 0; i < 2; i++) { const done = loader.update(loaded); await vi.runAllTimersAsync(); await done; }
    expect(fetchMock).toHaveBeenCalledTimes(TRIES);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(loader.get('swayambhu')).toBeUndefined();
    vi.useRealTimers();
  });

  it('places a loaded model, drops it when its tile unloads, and ignores results for unloaded tiles', async () => {
    const gltf = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'body' }] });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(gltf, { status: 200 })));
    const scene = new THREE.Scene();
    const loader = new HeroLoader(scene, BASE, manifest, () => 1420.5);
    await loader.update(new Map([['x12_y18', {}]]));
    const g = loader.get('swayambhu')!;
    expect(g.name).toBe('hero:swayambhu');
    expect(g.parent).toBe(scene);
    expect(g.position.x).toBeCloseTo(anchor.x, 3);
    expect(g.position.y).toBeCloseTo(120.5, 3);
    expect(g.rotation.y).toBeCloseTo(-30 * Math.PI / 180, 12);
    await loader.update(new Map());
    expect(loader.get('swayambhu')).toBeUndefined();
    expect(scene.children).toHaveLength(0);
    const p = loader.update(new Map([['x12_y18', {}]]));
    void loader.update(new Map());
    await p;
    expect(loader.get('swayambhu')).toBeUndefined();
    expect(scene.children).toHaveLength(0);
    await loader.update(new Map([['x12_y18', {}]]));
    expect(loader.get('swayambhu')?.parent).toBe(scene);
  });
});

describe('paper heroes (built from a recipe, no model file)', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const recipe = { version: 1, kit: 'pagoda', seed: 4, scale: 0.5, params: { width: 10, tiers: 2, storeyHeight: 4 }, site: { kind: 'page', height: 1, below: 4 } };
  const paperManifest = Manifest.parse({
    version: 1, generatedAt: '2026-11-26T12:00:00Z', tileSize: 800, baseUrl: BASE,
    grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {},
    heroes: { temple: { tile: 'x12_y18', lat: 27.7149, lon: 85.2904, rotationDeg: 30, scale: 1, legacy: false, paper: recipe, footprint: [[-8, -6], [8, -6], [8, 6], [-8, 6]] } },
  });

  it('builds the recipe on the printed paper, places it at the anchor and never fetches', async () => {
    const { fakePaper } = await import('../paper/landmarks/testkit.ts');
    const paper = fakePaper();
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    const physics = { addHero: vi.fn(), removeHero: vi.fn() };
    const scene = new THREE.Scene();
    const loader = new HeroLoader(scene, BASE, paperManifest, () => 1420.5, { paper, physics: physics as never });
    await loader.update(new Map([['x12_y18', {}]]));
    const g = loader.get('temple')!;
    expect(g.name).toBe('hero:temple');
    expect(g.position.y).toBeCloseTo(120.5, 3);
    expect(g.rotation.y).toBeCloseTo(-30 * Math.PI / 180, 12);
    expect(loader.paper('temple')!.stats.roofFlats).toBe(2);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(physics.addHero).toHaveBeenCalledTimes(1);
    // what is drawn is a few sheets; the cards themselves stay (hidden) for the walk and the perches, which do not take the sheets for walls
    const drawn: THREE.Mesh[] = [];
    const walk = (o: THREE.Object3D): void => { if (!o.visible) return; if ((o as THREE.Mesh).isMesh) drawn.push(o as THREE.Mesh); o.children.forEach(walk); };
    walk(g);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.length).toBeLessThanOrEqual(4);
    for (const m of drawn) expect(Array.isArray(m.material)).toBe(false);
    const sheets = g.getObjectByName('sheets')!;
    expect(sheets.userData.noCollide).toBe(true);
    const plan = loader.paper('temple')!.group;
    expect(plan.visible).toBe(false);
    expect(plan.parent).toBe(g);
    let cards = 0;
    plan.traverse((o) => { if ((o as THREE.Mesh).isMesh) cards++; });
    expect(cards).toBeGreaterThan(drawn.length);
    await loader.update(new Map());
    expect(loader.get('temple')).toBeUndefined();
    expect(physics.removeHero).toHaveBeenCalledWith('temple');
    expect(scene.children).toHaveLength(0);
  });

  it('soon waits for a landmark the player sees from where he stands, which update does not', async () => {
    const { fakePaper } = await import('../paper/landmarks/testkit.ts');
    const at = lonLatToLocal(85.2904, 27.7149);
    const loader = new HeroLoader(new THREE.Scene(), BASE, paperManifest, () => 1400, { paper: fakePaper(), focus: () => ({ x: at.x + 200, z: at.z }) });
    await loader.update(new Map([['x12_y18', {}]]));
    expect(loader.get('temple')).toBeUndefined();
    await loader.soon();
    expect(loader.get('temple')).toBeDefined();
  });

  it('warns once and skips a recipe when there are no paper textures to print it on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const loader = new HeroLoader(new THREE.Scene(), BASE, paperManifest, () => 1400);
    const loaded = new Map([['x12_y18', {}]]);
    await loader.update(loaded); await loader.update(loaded);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(loader.get('temple')).toBeUndefined();
  });

  it('frameHeightAt gives the ground height over the anchor in the hero frame, turned by the hero rotation', () => {
    // a slope rising 1 m per metre toward world +x
    const slope = (x: number) => 1000 + x;
    const a = lonLatToLocal(paperManifest.heroes.temple!.lon, paperManifest.heroes.temple!.lat);
    const f0 = frameHeightAt({ lat: 27.7149, lon: 85.2904, rotationDeg: 0 }, (x) => slope(x - a.x));
    expect(f0(5, 0)).toBeCloseTo(5, 9);
    expect(f0(0, 5)).toBeCloseTo(0, 9);
    const f90 = frameHeightAt({ lat: 27.7149, lon: 85.2904, rotationDeg: 90 }, (x) => slope(x - a.x));
    expect(f90(0, -5)).toBeCloseTo(5, 6); // rotation 90: the frame's north axis points world east
  });
});
