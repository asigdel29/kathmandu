// Tests for the command line and the page addresses of `pipeline shot`.
import { describe, expect, it } from 'vitest';
import { tileOrigin } from '@ktm/geo';
import { frameUrl, frames, parseArgs } from './shot.ts';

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
  it('asks for a view as before', () => {
    const a = parseArgs(['x14_y17']);
    expect(frameUrl(a, frames(a)[0]!)).toBe('http://localhost:5173/?tile=x14_y17&view=iso&t=15:30&freeze=1');
  });
  it('asks for walk mode at the world position of the tile-local point', () => {
    const a = parseArgs(['x14_y17', '--walk', '799.95,200.25']);
    const o = tileOrigin('x14_y17');
    const url = new URL(frameUrl(a, frames(a).at(-1)!));
    expect(url.searchParams.get('mode')).toBe('walk');
    expect(Number(url.searchParams.get('x')) - o.x).toBeCloseTo(799.95, 4);
    expect(Number(url.searchParams.get('z')) - o.z).toBeCloseTo(200.25, 4);
  });
});
