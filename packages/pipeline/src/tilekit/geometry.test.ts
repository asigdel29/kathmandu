// Tests for the plane geometry of the tile kit.
import { describe, expect, it } from 'vitest';
import { bearing, lineCrossesRing, lineDistance, lineLength, pointInPolygon, polygonArea, ringCentre, ringDistance, segmentDistance, segmentsCross, type XZ } from './geometry.ts';

const SQUARE: XZ[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];

describe('distances', () => {
  it('measures a point against a segment, a line and a ring', () => {
    expect(segmentDistance([5, 3], [0, 0], [10, 0])).toBeCloseTo(3);
    expect(segmentDistance([-4, 3], [0, 0], [10, 0])).toBeCloseTo(5);
    expect(lineDistance([5, 5], [[0, 0], [10, 0], [10, 10]])).toBeCloseTo(5);
    expect(lineDistance([5, 5], [[0, 0]])).toBe(Infinity);
    expect(ringDistance([5, 12], SQUARE)).toBeCloseTo(2);
    expect(ringDistance([5, 9], SQUARE)).toBeCloseTo(1);
    expect(lineLength([[0, 0], [3, 4], [3, 10]])).toBeCloseTo(11);
  });
});

describe('crossings', () => {
  it('finds a segment crossing and a touch, and rejects parallel segments', () => {
    expect(segmentsCross([0, 0], [10, 10], [0, 10], [10, 0])).toBe(true);
    expect(segmentsCross([0, 0], [10, 0], [5, 0], [5, 5])).toBe(true);
    expect(segmentsCross([0, 0], [10, 0], [0, 1], [10, 1])).toBe(false);
  });
  it('finds a line through a ring, with or without a vertex inside it', () => {
    expect(lineCrossesRing([[-5, 5], [15, 5]], SQUARE)).toBe(true);
    expect(lineCrossesRing([[-5, 5], [5, 5]], SQUARE)).toBe(true);
    expect(lineCrossesRing([[-5, 15], [15, 15]], SQUARE)).toBe(false);
  });
});

describe('polygons', () => {
  const hole: XZ[] = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
  it('respects holes for containment and area', () => {
    expect(pointInPolygon([2, 2], [SQUARE, hole])).toBe(true);
    expect(pointInPolygon([5, 5], [SQUARE, hole])).toBe(false);
    expect(pointInPolygon([12, 5], [SQUARE, hole])).toBe(false);
    expect(polygonArea([SQUARE, hole])).toBeCloseTo(96);
  });
  it('centres a ring without counting the closing vertex twice', () => {
    expect(ringCentre(SQUARE)).toEqual([5, 5]);
    expect(ringCentre(SQUARE.slice(0, 4))).toEqual([5, 5]);
  });
});

describe('bearing', () => {
  it('names the eight directions with z growing to the south', () => {
    expect(bearing(0, -10).name).toBe('north');
    expect(bearing(10, 0).name).toBe('east');
    expect(bearing(0, 10).name).toBe('south');
    expect(bearing(-10, -10).name).toBe('north-west');
    expect(bearing(10, 0).degrees).toBeCloseTo(90);
  });
});
