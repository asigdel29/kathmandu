import { tileIndexAt } from '@ktm/geo';
import { describe, expect, it } from 'vitest';
import { HOME_VIEW } from '../camera/view.ts';
import { desiredTiles } from './rings.ts';
import { footprint, quadMeetsSquare, startSetOf } from './startSet.ts';

describe('quadMeetsSquare', () => {
  const quad = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 100 }, { x: 0, z: 100 }];
  it('meets a square that overlaps, touches or lies inside', () => {
    expect(quadMeetsSquare(quad, 50, 50, 100)).toBe(true);
    expect(quadMeetsSquare(quad, 10, 10, 10)).toBe(true);
    expect(quadMeetsSquare(quad, -20, -20, 200)).toBe(true);
  });
  it('misses a square that lies beside it', () => {
    expect(quadMeetsSquare(quad, 101, 0, 50)).toBe(false);
    expect(quadMeetsSquare(quad, 0, -60, 50)).toBe(false);
  });
  it('is not fooled by the bounding box of a slanted quad', () => {
    const slant = [{ x: 0, z: 0 }, { x: 100, z: 100 }, { x: 80, z: 120 }, { x: -20, z: 20 }];
    expect(quadMeetsSquare(slant, 80, 0, 20)).toBe(false); // inside the box, outside the quad
    expect(quadMeetsSquare(slant, 40, 40, 20)).toBe(true);
  });
});

describe('the start set of the home view', () => {
  const c = tileIndexAt(HOME_VIEW.x, HOME_VIEW.z);
  const ring = desiredTiles(c, 0);
  it('has a footprint of four ground points, the far edge farther than the near one', () => {
    const q = footprint(HOME_VIEW, 16 / 9)!;
    expect(q).toHaveLength(4);
    // heading 0 looks north (-z): the far corners have the smaller z
    expect(q[2]!.z).toBeLessThan(q[0]!.z);
  });
  it('is the tile under the view and what the frame shows of the ring, not the ring', () => {
    const set = startSetOf(ring, HOME_VIEW, 16 / 9);
    expect(set.has('x14_y17')).toBe(true);
    expect(set.size).toBeGreaterThanOrEqual(9);
    expect(set.size).toBeLessThan(ring.size / 2);
    for (const id of set) expect(ring.has(id)).toBe(true);
  });
  it('is smaller on a tall phone screen than on a wide one', () => {
    expect(startSetOf(ring, HOME_VIEW, 390 / 844).size).toBeLessThan(startSetOf(ring, HOME_VIEW, 16 / 9).size);
  });
  it('is the whole ring for a view that looks past the horizon', () => {
    const low = { ...HOME_VIEW, tilt: 5 };
    expect(startSetOf(ring, low, 16 / 9).size).toBe(ring.size);
  });
});
