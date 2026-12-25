import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { NavGraph } from '../traffic/NavGraph.ts';
import { WalkWorld } from '../physics/walker.ts';
import { WallBuilder } from '../physics/walls.ts';
import { clear, nearestRoadSpot, spotFits } from './roadSpot.ts';

const T: TileId = 'x14_y17';
const O = tileOrigin(T);
const node = (x: number, z: number) => ({ id: `n_${Math.round((O.x + x) * 100)}_${Math.round((O.z + z) * 100)}`, x, y: 0, z, border: false });

function graph(): NavGraph {
  const a = node(100, 400), b = node(500, 400), c = node(300, 100), d = node(300, 700);
  const nav: Nav = { nodes: [a, b, c, d], edges: [
    { from: a.id, to: b.id, lanes: 2, oneway: false, speed: 30, cls: 'primary', width: 8 },
    { from: c.id, to: d.id, lanes: 0, oneway: false, speed: 5, cls: 'footway', width: 2 },
  ] };
  const g = new NavGraph(); g.addTile(T, nav); return g;
}

describe('nearestRoadSpot', () => {
  it('puts a vehicle in the left-hand lane of the nearest drivable road, facing along it', () => {
    const s = nearestRoadSpot(graph(), { x: O.x + 300, z: O.z + 380 })!;
    expect(s.x).toBeCloseTo(O.x + 300, 5);
    // eastbound along +x: the left-hand side is north (smaller z), a quarter of the 8 m width off the centreline
    expect(s.z).toBeCloseTo(O.z + 400 - 2, 5);
    expect(s.yaw).toBeCloseTo(Math.PI / 2, 6);
  });

  it('never picks a footway, and stays off the junction nodes', () => {
    const s = nearestRoadSpot(graph(), { x: O.x + 300, z: O.z + 150 })!; // right beside the footway
    expect(Math.abs(s.z - (O.z + 398))).toBeLessThan(1e-6);
    const near = nearestRoadSpot(graph(), { x: O.x + 100, z: O.z + 400 })!;
    expect(near.x).toBeGreaterThan(O.x + 100 + 30);
  });

  it('gives up when no road is within reach', () => {
    expect(nearestRoadSpot(graph(), { x: O.x + 300, z: O.z + 400 }, 0.01)).toBeDefined();
    expect(nearestRoadSpot(graph(), { x: O.x + 3000, z: O.z + 400 }, 400)).toBeUndefined();
    expect(nearestRoadSpot(new NavGraph(), { x: 0, z: 0 })).toBeUndefined();
  });
});

/** A taxi's size. */
const TAXI = { width: 1.7, length: 4, height: 1 };

/** Walls east-west, `gap` metres apart, round the line z = `mid` (tile metres). The road runs through none of them. */
function lane(world: WalkWorld, mid: number, gap: number, x0 = 100, x1 = 500): void {
  const b = new WallBuilder();
  for (const side of [-1, 1]) b.segment(O.x + x0, O.z + mid + (side * gap) / 2, O.x + x1, O.z + mid + (side * gap) / 2, 0, 9);
  world.set(`lane${mid}`, b.grid());
}

/** Two roads that run east: the near one at z = 400, the far one at z = 440. */
function twoRoads(): NavGraph {
  const nodes = [node(100, 400), node(500, 400), node(100, 440), node(500, 440)];
  const edge = (i: number, j: number) => ({ from: nodes[i]!.id, to: nodes[j]!.id, lanes: 2, oneway: false, speed: 30, cls: 'residential' as const, width: 6 });
  const g = new NavGraph(); g.addTile(T, { nodes, edges: [edge(0, 1), edge(2, 3)] }); return g;
}

const at = { x: O.x + 300, z: O.z + 402 };
const fits = (world: WalkWorld) => spotFits(world, TAXI, () => 0);

describe('nearestRoadSpot with room asked for', () => {
  it('passes over a lane too narrow for the vehicle', () => {
    const world = new WalkWorld();
    lane(world, 398.5, 1.5); // the left lane of the near road, both ways shut in
    lane(world, 401.5, 1.5);
    const s = nearestRoadSpot(twoRoads(), at, 400, fits(world))!;
    expect(Math.abs(s.z - (O.z + 440))).toBeCloseTo(1.5, 5);
  });

  it('keeps the nearest spot when it is free', () => {
    const world = new WalkWorld();
    lane(world, 400, 7);
    expect(nearestRoadSpot(twoRoads(), at, 400, fits(world))).toEqual(nearestRoadSpot(twoRoads(), at));
  });

  it('turns round, or goes along the road, to have the way ahead free', () => {
    const wall = (x: number) => {
      const b = new WallBuilder();
      b.ring([[O.x + x, O.z + 396], [O.x + x + 0.2, O.z + 396], [O.x + x + 0.2, O.z + 404], [O.x + x, O.z + 404]], 0, 9);
      const world = new WalkWorld(); world.set('wall', b.grid()); return world;
    };
    const turned = nearestRoadSpot(twoRoads(), at, 400, fits(wall(305)))!; // east of the spot: face west
    expect(turned.yaw).toBeCloseTo(-Math.PI / 2, 6);
    expect(turned.x).toBeCloseTo(at.x, 5);
    const moved = nearestRoadSpot(twoRoads(), at, 400, fits(wall(300)))!; // through the spot: a few metres along
    expect(Math.abs(moved.x - at.x)).toBeGreaterThan(2);
    expect(Math.abs(moved.x - at.x)).toBeLessThan(7);
  });

  it('keeps the heading of a vehicle on the road, and never turns it into the oncoming lane', () => {
    const g = twoRoads(), free = () => true, askew = Math.PI / 2 + 0.3, west = -Math.PI / 2;
    expect(nearestRoadSpot(g, at, 400, free, askew)!.yaw).toBeCloseTo(askew, 6);
    expect(nearestRoadSpot(g, at, 400, free, west)!.z).toBeCloseTo(O.z + 401.5, 5); // the lane that runs west
    const onlyWest = nearestRoadSpot(g, at, 400, (s) => Math.sin(s.yaw) < 0, askew)!; // nothing eastward has room
    expect(onlyWest).toEqual(nearestRoadSpot(g, at, 400, () => false, askew)); // so it is not turned round
  });

  it('counts a wall the road runs through, which a walker passes', () => {
    const b = new WallBuilder();
    b.segment(O.x + 300, O.z + 396, O.x + 300, O.z + 404, 0, 9);
    const world = new WalkWorld();
    world.set('gate', b.grid().without([O.x + 100, O.z + 400, O.x + 500, O.z + 400]));
    expect(clear(world, at.x, O.z + 398.5, 1, 0.4, 1.5)).toBe(false);
  });

  it('stays off another vehicle, and falls back to the nearest spot when nothing is free', () => {
    const world = new WalkWorld();
    world.boxes = () => [{ x: at.x, z: O.z + 398.5, yaw: Math.PI / 2, halfWidth: 1, halfLength: 2, top: 2 }];
    expect(nearestRoadSpot(twoRoads(), at, 400, fits(world))!.z).toBeCloseTo(O.z + 401.5, 5); // the other lane
    expect(nearestRoadSpot(twoRoads(), at, 400, () => false)).toEqual(nearestRoadSpot(twoRoads(), at));
  });
});
