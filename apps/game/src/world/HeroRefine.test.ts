/** Checks that a landmark is printed coarse first, sharpened where the player is, and swapped without a moment with no sheets. */
// @vitest-environment node
import { ImageData } from '@napi-rs/canvas';
import * as THREE from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { localToLonLat } from '@ktm/geo';
import { Manifest } from '@ktm/schema';
import boudhanath from '../../../../world/heroes/boudhanath/paper.json';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { prints } from '../paper/prints/service.ts';
import { prepaint, recordPrints } from '../paper/prints/replay.ts';
import { runJob } from '../paper/prints/run.ts';
import { freezeStatic, isFrozen } from '../render/frozen.ts';
import { HeroLoader } from './HeroLoader.ts';

let paper: PaperTextures;
beforeAll(() => {
  installCanvas();
  paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
});
beforeEach(() => { // each test, as the one before takes them down
  vi.stubGlobal('ImageData', ImageData);
  vi.stubGlobal('document', { createElement: () => new OffscreenCanvas(300, 150) });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the memory budget of the paper landmarks', () => {
  it('prints at the floor, then sharpens near the player', async () => {
    const asked: unknown[] = [];
    vi.spyOn(prints, 'prepare').mockImplementation((job) => {
      asked.push((job as { detail?: unknown }).detail);
      const { records } = recordPrints(() => runJob(job, paper));
      records.forEach(prepaint); // as the service hands them over
      return Promise.resolve(records);
    });
    const manifest = Manifest.parse({ version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {}, heroes: { one: { tile: 'x12_y18', ...localToLonLat(300, -200), rotationDeg: 0, scale: 1, paper: boudhanath } } });
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest, () => 1400, { paper, focus: () => ({ x: 300, z: -200 }), budget: 600e6 });
    await loader.update(new Map([['x12_y18', {}]]));
    const group = loader.groups().get('one')!, floor = group.children[0]!;
    expect(asked).toEqual([0.125]);
    freezeStatic(group); // as the game does with every placed landmark
    // as the renderer sees it: the matrices the scene's own walk left behind, not worked out again for the asking
    const scene = group.parent!;
    const where = (o: THREE.Object3D) => {
      scene.updateMatrixWorld();
      let mesh: THREE.Mesh | undefined;
      o.traverse((m) => { if (!mesh && (m as THREE.Mesh).isMesh) mesh = m as THREE.Mesh; });
      return new THREE.Vector3().setFromMatrixPosition(mesh!.matrixWorld).toArray().map((v) => Math.round(v / 50));
    };
    const stood = where(floor);
    await vi.waitFor(() => expect(group.children[0]).not.toBe(floor), { timeout: 150_000, interval: 5 });
    expect(Math.max(...(asked[1] as number[]))).toBe(1);
    expect([group.children.length, floor.parent]).toEqual([2, null]);
    expect([where(group.children[0]!), isFrozen(group)]).toEqual([stood, true]);
  }, 240_000);

  /** A slug each: the loaders of the tests before go on asking, and are not to be counted. */
  const manifest = (slug: string) => Manifest.parse({ version: 1, generatedAt: '2026-12-24T00:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/', grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 }, tiles: {}, heroes: { [slug]: { tile: 'x12_y18', ...localToLonLat(300, -200), rotationDeg: 0, scale: 1, paper: boudhanath } } });
  const slugOf = (job: unknown) => (job as { slug: string }).slug;
  const load = async (slug: string) => {
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', manifest(slug), () => 1400, { paper, focus: () => ({ x: 300, z: -200 }), budget: 600e6 });
    await loader.update(new Map([['x12_y18', {}]]));
    const group = loader.groups().get(slug)!;
    return { group, first: group.children[0]! };
  };

  it('prints once where there is no worker, and never again', async () => {
    const asked = vi.spyOn(prints, 'prepare').mockResolvedValue(undefined), mine = () => asked.mock.calls.filter(([job]) => slugOf(job) === 'alone').length;
    vi.spyOn(prints, 'available', 'get').mockReturnValue(false);
    const { group, first } = await load('alone');
    await new Promise((r) => setTimeout(r, 3500)); // some turns of the sharpening
    expect(mine()).toBe(1);
    expect(group.children[0]).toBe(first);
  }, 240_000);

  it('asks a worker again after a print that failed', async () => {
    let asks = 0;
    vi.spyOn(prints, 'available', 'get').mockReturnValue(true);
    vi.spyOn(prints, 'prepare').mockImplementation((job) => {
      if (slugOf(job) === 'again' && ++asks === 2) return Promise.resolve(undefined); // the first sharper print
      const { records } = recordPrints(() => runJob(job, paper));
      records.forEach(prepaint);
      return Promise.resolve(records);
    });
    const { group, first } = await load('again');
    await vi.waitFor(() => expect(group.children[0]).not.toBe(first), { timeout: 150_000, interval: 50 });
    expect(asks).toBeGreaterThanOrEqual(3);
  }, 240_000);

  it('never prints again on this thread where every print of the workers fails', async () => {
    const asks: Record<string, number> = {};
    vi.spyOn(prints, 'available', 'get').mockReturnValue(true);
    vi.spyOn(prints, 'prepare').mockImplementation((job) => { asks[slugOf(job)] = (asks[slugOf(job)] ?? 0) + 1; return Promise.resolve(undefined); });
    const at = { x: 300, z: -200 };
    const two = manifest('left'), other = manifest('right').heroes.right!;
    two.heroes.right = { ...other, ...localToLonLat(360, -200) };
    const loader = new HeroLoader(new THREE.Scene(), 'https://example.com/world/', two, () => 1400, { paper, focus: () => at, budget: 600e6 });
    await loader.update(new Map([['x12_y18', {}]]));
    const sheets = () => ['left', 'right'].map((slug) => loader.groups().get(slug)!.children[0]);
    await vi.waitFor(() => expect(loader.groups().size).toBe(2), { timeout: 150_000 });
    const first = sheets();
    // the first build's print and three more for each, while the player walks past both
    await vi.waitFor(() => { at.x += 1; expect([asks.left, asks.right]).toEqual([4, 4]); }, { timeout: 150_000, interval: 500 });
    await new Promise((r) => setTimeout(r, 3500));
    expect([asks.left, asks.right]).toEqual([4, 4]);
    sheets().forEach((now, i) => expect(now).toBe(first[i])); // new sheets are what a print ends in: there were none
  }, 240_000);
});
