// Tests for the plane geometry of the tile kit.
import { describe, expect, it } from 'vitest';
import { bearing, interiorRuns, lineDistance, lineLength, pointInPolygon, polygonArea, ringCentre, ringDistance, segmentDistance, type XZ } from './geometry.ts';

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
  it('measures only the centreline in the polygon interior, not the part in a courtyard', () => {
    const hole: XZ[] = [[4, 4], [6, 4], [6, 6], [4, 6]];
    expect(interiorRuns([[-5, 5], [15, 5]], [SQUARE, hole]).map(lineLength)).toEqual([4, 4]);
    expect(interiorRuns([[-5, 5], [5, 5], [5, 8.75]], [SQUARE, hole]).map(lineLength)).toEqual([4, 2.75]);
    expect(interiorRuns([[3, 2], [7, 2]], [SQUARE]).map(lineLength)).toEqual([4]);
  });
  it('does not count contact with an edge or a corner as a crossing', () => {
    expect(interiorRuns([[-5, 0], [15, 0]], [SQUARE])).toEqual([]);
    expect(interiorRuns([[-5, 5], [5, -5]], [SQUARE])).toEqual([]);
    expect(interiorRuns([[-5, 5], [0, 5]], [SQUARE])).toEqual([]);
    expect(interiorRuns([[0, 0], [0, 0], [10, 10]], [SQUARE])).toEqual([[[0, 0], [10, 10]]]);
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
