import { describe, expect, it } from 'vitest';
import { snapToStreet, SNAP_MAX_M } from './streetSnap.ts';

const tile = { origin: { x: 1000, z: -2000 }, nodes: [{ x: 10, z: 20 }, { x: 50, z: 20 }, { x: 300, z: 300 }] };

describe('snapToStreet', () => {
  it('moves a point inside a block to the nearest node (tile-local nodes, world result)', () => {
    const p = snapToStreet(1036, -1975, [tile]);
    expect(p).toMatchObject({ x: 1050, z: -1980 });
    expect(p.moved).toBeCloseTo(Math.hypot(14, 5), 9);
  });
  it('leaves a point where it is when no node is within reach: open ground stays open', () => {
    const p = snapToStreet(1150, -1800, [tile]);
    expect(p).toEqual({ x: 1150, z: -1800, moved: 0, heading: 0 });
    expect(SNAP_MAX_M).toBe(30);
  });
  it('looks across every loaded tile and takes the closest, and an empty world changes nothing', () => {
    const other = { origin: { x: 1100, z: -2000 }, nodes: [{ x: 0, z: 20 }] };
    expect(snapToStreet(1095, -1978, [tile, other])).toMatchObject({ x: 1100, z: -1980 });
    expect(snapToStreet(5, 5, [])).toEqual({ x: 5, z: 5, moved: 0, heading: 0 });
  });
});

describe('the lane he faces', () => {
  const lane = {
    origin: { x: 0, z: 0 },
    nodes: [{ id: 'a', x: 0, z: 0 }, { id: 'n', x: 0, z: -40 }, { id: 'e', x: 40, z: 0 }, { id: 's', x: 0, z: 40 }],
    edges: [{ from: 'a', to: 'n' }, { from: 'a', to: 'e' }, { from: 'a', to: 's' }],
  };
  it('turns to the way out of the node that runs closest to the way the camera looked, either direction', () => {
    expect(snapToStreet(3, 4, [lane], 10)).toMatchObject({ x: 0, z: 0, heading: 0 }); // north
    expect(snapToStreet(3, 4, [lane], 80).heading).toBeCloseTo(90, 9); // east
    expect(snapToStreet(3, 4, [lane], 200).heading).toBeCloseTo(180, 9); // south
    expect(snapToStreet(3, 4, [lane], 350).heading).toBe(0); // across north
  });
  it('keeps the camera heading when he was not moved onto a lane', () => {
    expect(snapToStreet(500, 500, [lane], 123).heading).toBe(123);
  });
});

describe('a point a landmark covers', () => {
  const tile = { origin: { x: 0, z: 0 }, nodes: [{ x: 0, z: 2 }, { x: 0, z: 60 }] };
  const covered = (x: number, z: number) => (Math.hypot(x, z) < 20 ? { x: 0, z: 0 } : undefined);

  it('moves to the nearest way outside it, farther than a snap goes, and faces it', () => {
    expect(snapToStreet(0, 0, [tile], 90, covered)).toMatchObject({ x: 0, z: 60, heading: 0 });
  });
  it('moves to open ground when no way is in reach', () => {
    const p = snapToStreet(0, 0, [], 0, covered);
    expect(covered(p.x, p.z)).toBeUndefined();
    expect(Math.hypot(p.x, p.z)).toBeLessThan(23);
  });
  it('leaves an open point by a covered way where it is', () => {
    expect(snapToStreet(0, 25, [tile], 90, covered)).toEqual({ x: 0, z: 25, moved: 0, heading: 90 });
  });
});
