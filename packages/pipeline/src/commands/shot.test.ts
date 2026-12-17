// Tests for the command line, camera links and frame checks of `pipeline shot`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TILE_SIZE_M, tileOrigin } from '@ktm/geo';
import { frameUrl, frames, parseArgs, renderFrame } from './shot.ts';

describe('parseArgs', () => {
  it('keeps the two views, the port and the clock of a call with no option, with a long limit', () => {
    expect(parseArgs(['x14_y17'])).toEqual({ id: 'x14_y17', views: ['iso', 'street'], base: 'http://localhost:5173', clock: '15:30', timeoutMs: 600_000, gl: 'swiftshader' });
  });
  it('reads the views, the base, the clock, the limit, the walk point and the renderer', () => {
    expect(parseArgs(['x14_y17', '--views', 'iso', '--base', 'http://localhost:5182', '--t', '09:00', '--timeout', '1200', '--walk', '412.5,342', '--gl', 'metal']))
      .toEqual({ id: 'x14_y17', views: ['iso'], base: 'http://localhost:5182', clock: '09:00', timeoutMs: 1_200_000, walk: { x: 412.5, z: 342 }, gl: 'metal' });
  });
  it('rejects no tile, a walk point outside the tile, a bad limit and an option it does not know', () => {
    expect(() => parseArgs([])).toThrow(/usage/);
    expect(() => parseArgs(['x45_y00'])).toThrow();
    expect(() => parseArgs(['x14_y17', '--walk', '900,10'])).toThrow(/usage/);
    expect(() => parseArgs(['x14_y17', '--walk', '10'])).toThrow(/usage/);
    expect(() => parseArgs(['x14_y17', '--timeout', '0'])).toThrow(/usage/);
    expect(() => parseArgs(['x14_y17', '--fast'])).toThrow(/usage/);
  });
  it('rejects empty points, ambiguous options and frames the game cannot display', () => {
    for (const pair of [',20', '20,', ' , ', '800,50', '5,800', '1,2,3']) {
      expect(() => parseArgs(['x14_y17', '--walk', pair])).toThrow(/usage/);
    }
    for (const args of [['--views', '--walk'], ['--views', ','], ['--views', 'walk'], ['--base', '--gl'], ['--t', '24:00'], ['--timeout', 'Infinity']]) {
      expect(() => parseArgs(['x14_y17', ...args])).toThrow(/usage/);
    }
    for (const address of ['http://', 'http://bad host', 'http://localhost:5173/?tile=x11_y10', 'http://localhost:5173/#old']) {
      expect(() => parseArgs(['x14_y17', '--base', address])).toThrow(/usage/);
    }
  });
});

describe('frames', () => {
  it('adds a walk frame after the views when a walk point is given', () => {
    expect(frames(parseArgs(['x14_y17'])).map((f) => f.name)).toEqual(['iso', 'street']);
    expect(frames(parseArgs(['x14_y17', '--views', 'iso', '--walk', '100,200'])).map((f) => f.name)).toEqual(['iso', 'walk']);
  });
});

describe('frameUrl', () => {
  it('uses Explore over the tile and Walk at the street spawn for the two CI frames', () => {
    const a = parseArgs(['x14_y17']);
    const urls = frames(a).map((frame) => new URL(frameUrl(a, frame)));
    expect(urls.map((url) => url.searchParams.get('mode'))).toEqual(['explore', 'walk']);
    for (const url of urls) {
      expect(url.origin).toBe(a.base);
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        tile: a.id, t: '15:30', freeze: '1', capture: '1', weather: 'clear', air: '0',
      });
    }
    const origin = tileOrigin(a.id);
    const [x, z] = urls[0]!.hash.slice(1).split(',').map(Number);
    expect([x, z]).toEqual([origin.x + TILE_SIZE_M / 2, origin.z + TILE_SIZE_M / 2]);
    expect(urls[1]!.searchParams.has('x') || urls[1]!.searchParams.has('z')).toBe(false);
  });
  it('asks for walk mode at the world position of the tile-local point', () => {
    const a = parseArgs(['x14_y17', '--walk', '799.95,200.25']);
    const o = tileOrigin('x14_y17');
    const url = new URL(frameUrl(a, frames(a).at(-1)!));
    expect(url.searchParams.get('mode')).toBe('walk');
    expect(url.searchParams.get('capture')).toBe('1');
    expect(Number(url.searchParams.get('x')) - o.x).toBeCloseTo(799.95, 4);
    expect(Number(url.searchParams.get('z')) - o.z).toBeCloseTo(200.25, 4);
  });
});

describe('renderFrame', () => {
  const target = { id: 'x14_y17', name: 'street', inputsHash: 'local' };
  const tile = { lod: 0, meta: { id: target.id, inputsHash: target.inputsHash } };

  /** The game can report ready even if the tile failed to load. */
  function game(cameraMode: string, tiles: [string, object][], overlay = false) {
    const hook = { ready: true, restart: vi.fn(), step: vi.fn() };
    const roadNames = { hidden: false };
    vi.stubGlobal('window', {
      __ktmReady: true, __papercraft: hook, __ktmDebug: { cameraMode, mode: 'walk' },
      __ktm: { streamer: { loaded: () => new Map(tiles) } },
    });
    vi.stubGlobal('document', {
      getElementById: (id: string) => id === 'road-names' ? roadNames : null,
      querySelectorAll: () => overlay ? [{ checkVisibility: () => true }] : [],
    });
    return { hook, roadNames };
  }
  afterEach(() => { vi.unstubAllGlobals(); });

  it('settles the full tile without a Controls dialog', () => {
    const { hook } = game('walk', [[target.id, tile]]);
    expect(renderFrame(target)).toBe(true);
    expect(hook.restart).toHaveBeenCalledOnce();
    expect(hook.step).toHaveBeenCalledWith(3.2);
  });
  it('hides the road names outside the main HUD on the overhead frame', () => {
    const { roadNames } = game('explore', [[target.id, tile]]);
    renderFrame({ ...target, name: 'iso' });
    expect(roadNames.hidden).toBe(true);
  });
  it('checks the actual camera, not the player mode', () => {
    game('explore', [[target.id, tile]]);
    expect(() => renderFrame(target)).toThrow(/walk.*explore/);
    expect(renderFrame({ ...target, name: 'iso' })).toBe(true);
  });
  it('rejects a neighbour, a reduced tile, a preview and a different build', () => {
    game('walk', [['x15_y17', tile]]);
    expect(() => renderFrame(target)).toThrow(/x14_y17/);
    for (const other of [{ ...tile, lod: 1 }, { ...tile, preview: true }, { ...tile, meta: { ...tile.meta, inputsHash: 'old' } }]) {
      game('walk', [[target.id, other]]);
      expect(() => renderFrame(target)).toThrow(/x14_y17/);
    }
  });
  it('rejects an overlay on the frame', () => {
    game('walk', [[target.id, tile]], true);
    expect(() => renderFrame(target)).toThrow(/overlay/);
  });
});
