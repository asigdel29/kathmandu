/** The order the paper landmarks are built in: one at a time, the nearest first, and the start waits for those beside the player alone. */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { localToLonLat } from '@ktm/geo';
import { Manifest } from '@ktm/schema';
import boudhanath from '../../../../world/heroes/boudhanath/paper.json';
import { fakePaper } from '../paper/landmarks/testkit.ts';
import { HeroLoader, NEAR_HERO_M } from './HeroLoader.ts';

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
