import { describe, expect, it } from 'vitest';
import { armFold, armRise, bakeTile } from './bake.ts';
import { tileGesture } from './gesture.ts';
import { RISE_SIZE } from './rise.ts';
import { syntheticTile, type SyntheticBuilding } from './testing.ts';

const STREET: SyntheticBuilding[] = Array.from({ length: 10 }, (_, i) => ({ x: i * 12, z: 0, w: 10, d: 8, levels: 3, style: i % 3 }));

describe('tileGesture', () => {
  const build = (n = 10) => bakeTile(syntheticTile(STREET.slice(0, n)), 1000, 2000)!;

  it('places a rise at the building nearest the hero and a fold at the one that rose last', () => {
    const b = build();
    armRise(b, 1000 + 5, 2000 + 4, 0, 0); // standing at the first building
    const up = tileGesture(b, true)!;
    expect(up.x).toBeCloseTo(1005, 0);
    expect(up.z).toBeCloseTo(2004, 0);
    armFold(b, 3);
    const down = tileGesture(b, false)!;
    expect(down.x).toBeCloseTo(1000 + 9 * 12 + 5, 0); // the farthest building falls first
  });

  it('is bigger for a tile with more buildings, never under the flap size or over 1', () => {
    const small = build(2); armRise(small, 1000, 2000, 0, 0);
    const large = build(10); armRise(large, 1000, 2000, 0, 0);
    expect(tileGesture(small, true)!.size).toBeGreaterThanOrEqual(RISE_SIZE);
    expect(tileGesture(large, true)!.size).toBeGreaterThan(tileGesture(small, true)!.size);
    expect(tileGesture(large, true)!.size).toBeLessThanOrEqual(1);
  });

  it('has nothing to say for a tile without buildings', () => {
    const empty = { grouping: { groups: [] }, originX: 0, originZ: 0, riseDelay: new Float32Array(0), foldDelay: new Float32Array(0) } as unknown as Parameters<typeof tileGesture>[0];
    expect(tileGesture(empty, true)).toBeUndefined();
  });
});
