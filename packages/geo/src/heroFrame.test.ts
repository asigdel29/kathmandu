import { describe, expect, it } from 'vitest';
import { footprintInHeroFrame } from './heroFrame.ts';
import { M_PER_DEG } from './projection.ts';

const anchor = { lat: 27.7, lon: 85.3 };
const east = (m: number): [number, number] => [anchor.lon + m / M_PER_DEG.lon, anchor.lat];
const south = (m: number): [number, number] => [anchor.lon, anchor.lat - m / M_PER_DEG.lat];

describe('footprintInHeroFrame', () => {
  it('keeps east as +x and south as +z with no rotation', () => {
    const [e, s] = footprintInHeroFrame([east(10), south(20)], anchor, 0);
    expect(e).toEqual([10, 0]);
    expect(s).toEqual([0, 20]);
  });
  it('turns the ring back by the hero rotation: at 90 deg a point east of the anchor lies on the frame\'s north axis', () => {
    const [e, s] = footprintInHeroFrame([east(10), south(20)], anchor, 90);
    expect(e).toEqual([0, -10]);
    expect(s).toEqual([20, 0]);
  });
  it('round-trips through the runtime placement (rotation.y = -rotationDeg)', () => {
    const rot = 37.2, t = (-rot * Math.PI) / 180;
    const [p] = footprintInHeroFrame([[anchor.lon + 14 / M_PER_DEG.lon, anchor.lat - 9 / M_PER_DEG.lat]], anchor, rot);
    const x = p![0] * Math.cos(t) + p![1] * Math.sin(t), z = -p![0] * Math.sin(t) + p![1] * Math.cos(t);
    expect(x).toBeCloseTo(14, 0);
    expect(z).toBeCloseTo(9, 0);
  });
});
