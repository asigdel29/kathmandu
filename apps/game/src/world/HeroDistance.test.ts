/** Checks that a phone builds only the landmarks near the player, with a stand-in wherever one is not built. */
// @vitest-environment node
import { ImageData } from '@napi-rs/canvas';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { localToLonLat } from '@ktm/geo';
import { Manifest } from '@ktm/schema';
import boudhanath from '../../../../world/heroes/boudhanath/paper.json';
import taudaha from '../../../../world/heroes/taudaha/paper.json';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { prints } from '../paper/prints/service.ts';
import { HeroLoader, PHONE_SHARPEST } from './HeroLoader.ts';
import { prepaint, recordPrints } from '../paper/prints/replay.ts';
import { runJob } from '../paper/prints/run.ts';
import { standInGeometry } from './standIns.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
  vi.stubGlobal('ImageData', ImageData);
  vi.stubGlobal('document', { createElement: () => new OffscreenCanvas(300, 150) });
  vi.spyOn(prints, 'prepare').mockResolvedValue(undefined); // no worker: each is drawn here, once
  vi.spyOn(prints, 'available', 'get').mockReturnValue(false);
});
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('a stand-in', () => {
  it('has the height of the landmark, and a lake has none', () => {
    const g = standInGeometry(boudhanath)!;
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeGreaterThan(30);
    expect(g.boundingBox!.min.y).toBeLessThan(0);
    expect(standInGeometry(taudaha)).toBeUndefined();
  });
});

describe('a phone’s landmarks by distance', () => {
  it('stands a mass where one is far, builds it near, and drops it again', async () => {
    const at = { x: 2000, z: -200 };
    const manifest = Manifest.parse({ version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {}, heroes: { one: { tile: 'x12_y18', ...localToLonLat(300, -200), rotationDeg: 0, scale: 1, paper: boudhanath } } });
    const scene = new THREE.Scene();
    const walls = new Set<string>();
    const loader = new HeroLoader(scene, 'https://example.com/world/', manifest, () => 1400, { paper, focus: () => at, budget: 100e6,
      walk: { set: (k: string) => void walls.add(k), remove: (k: string) => void walls.delete(k) } as never });
    const mass = () => scene.getObjectByName('hero-stand-ins')!.visible;
    const tiles = new Map([['x12_y18', {}]]);
    await loader.update(tiles);
    expect([loader.groups().size, mass(), [...walls]]).toEqual([0, true, []]);
    at.x = 1000; // 700 m off: not built yet
    await loader.update(tiles);
    expect([loader.groups().size, mass()]).toEqual([0, true]);
    at.x = 350;
    await loader.update(tiles);
    expect([loader.groups().size, mass(), [...walls]]).toEqual([1, false, ['hero:one']]);
    at.x = 750; // past where it is built, short of where it is dropped
    await loader.update(tiles);
    expect(loader.groups().size).toBe(1);
    at.x = 2000;
    await loader.update(tiles);
    expect([loader.groups().size, mass(), [...walls]]).toEqual([0, true, []]);
  }, 240_000);

  it('holds no more than two in full, the nearest', async () => {
    const hero = (x: number) => ({ tile: 'x12_y18', ...localToLonLat(x, -200), rotationDeg: 0, scale: 1, paper: boudhanath });
    const manifest = Manifest.parse({ version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {}, heroes: { a: hero(300), b: hero(380), c: hero(500) } });
    const at = { x: 280, z: -200 };
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper, focus: () => at, budget: 100e6 });
    const tiles = new Map([['x12_y18', {}]]);
    await loader.update(tiles);
    await vi.waitFor(() => expect([...loader.groups().keys()].sort()).toEqual(['a', 'b']), { timeout: 200_000 });
    at.x = 520;
    await loader.update(tiles);
    await vi.waitFor(() => expect([...loader.groups().keys()].sort()).toEqual(['b', 'c']), { timeout: 200_000 });
  }, 480_000);

  it('neither shuts in nor lifts a player who stands on the terrace of one it builds', async () => {
    const footprint = [[-60, -60], [60, -60], [60, 60], [-60, 60]];
    const manifest = Manifest.parse({ version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {}, heroes: { one: { tile: 'x12_y18', ...localToLonLat(300, -200), rotationDeg: 0, scale: 1, paper: boudhanath, footprint } } });
    const player = { x: 350, z: -200, r: 0.3 }; // on the terrace, clear of the plinth
    const walls = new Set<string>();
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper, focus: () => player, bodies: () => [player], budget: 100e6,
      walk: { set: (k: string) => void walls.add(k), remove: (k: string) => void walls.delete(k) } as never });
    await loader.update(new Map([['x12_y18', {}]]));
    expect([loader.groups().size, [...walls], loader.surfaceAt(player.x, player.z)]).toEqual([1, [], undefined]);
    player.x = 500;
    await vi.waitFor(() => expect([...walls]).toEqual(['hero:one']), { timeout: 10_000 });
  }, 240_000);

  it('sharpens only the one the player is at, and not to the full print', async () => {
    const asked: { slug: string; detail: number | number[] }[] = [];
    vi.spyOn(prints, 'available', 'get').mockReturnValue(true);
    vi.spyOn(prints, 'prepare').mockImplementation((job) => {
      asked.push(job as unknown as { slug: string; detail: number[] });
      const { records } = recordPrints(() => runJob(job, paper));
      records.forEach(prepaint);
      return Promise.resolve(records);
    });
    const hero = (x: number) => ({ tile: 'x12_y18', ...localToLonLat(x, -200), rotationDeg: 0, scale: 1, paper: boudhanath });
    const manifest = Manifest.parse({ version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {}, heroes: { at: hero(300), off: hero(500) } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper, focus: () => ({ x: 300, z: -200 }), budget: 100e6 });
    await loader.update(new Map([['x12_y18', {}]]));
    const again = () => asked.filter((j) => Array.isArray(j.detail));
    await vi.waitFor(() => expect(again().length).toBeGreaterThan(0), { timeout: 200_000, interval: 100 });
    expect([...new Set(again().map((j) => j.slug))]).toEqual(['at']);
    expect(Math.max(...again().flatMap((j) => j.detail))).toBe(PHONE_SHARPEST);
  }, 240_000);
});
