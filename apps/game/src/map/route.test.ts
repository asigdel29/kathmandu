import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { NavGraph } from '../traffic/NavGraph.ts';
import { findRoute, REROUTE_OFF_M, RouteTracker, routeBench } from './route.ts';

const T: TileId = 'x14_y17';
const o = tileOrigin(T);
const id = (lx: number, lz: number) => `n_${Math.round((o.x + lx) * 100)}_${Math.round((o.z + lz) * 100)}`;
const node = (lx: number, lz: number) => ({ id: id(lx, lz), x: lx, y: 0, z: lz, border: false });
const edge = (a: [number, number], b: [number, number], extra: Partial<{ oneway: boolean; lanes: number; cls: string }> = {}) => ({
  from: id(...a), to: id(...b), lanes: extra.lanes ?? 2, oneway: extra.oneway ?? false, speed: 25, cls: extra.cls ?? 'residential', width: 6,
});
const world = (lx: number, lz: number) => ({ x: o.x + lx, z: o.z + lz });

/**
 * A block from A (100,100) to C (300,300). The short way, A-B-C, is 400 m (B at 300,100). The long way, A-D-E-F-C, is 600 m
 * (D at 100,300, E at 100,400, F at 300,400). With `oneway`, A-B may be driven from B to A only.
 */
function block(oneway: boolean): NavGraph {
  const pts: [number, number][] = [[100, 100], [300, 100], [300, 300], [100, 300], [100, 400], [300, 400]];
  const nav: Nav = {
    nodes: pts.map(([x, z]) => node(x, z)),
    edges: [
      edge([300, 100], [100, 100], { oneway }), // B -> A only, when one-way
      edge([300, 100], [300, 300]), // B - C
      edge([100, 100], [100, 300]), // A - D
      edge([100, 300], [100, 400]), // D - E
      edge([100, 400], [300, 400]), // E - F
      edge([300, 400], [300, 300]), // F - C
    ],
  };
  const g = new NavGraph();
  g.addTile(T, nav);
  return g;
}

const near = (p: { x: number; z: number }, lx: number, lz: number) => Math.hypot(p.x - (o.x + lx), p.z - (o.z + lz)) < 1e-6;

describe('findRoute', () => {
  it('takes the shortest path along the roads', () => {
    const r = findRoute(block(false), world(100, 100), world(300, 300), 'drive')!;
    expect(r).toBeDefined();
    expect(r.length).toBeCloseTo(400, 6);
    expect(r.points.length).toBe(3);
    expect(near(r.points[1]!, 300, 100)).toBe(true);
  });

  it('does not drive a one-way edge against its direction, and walks it both ways', () => {
    const g = block(true);
    const drive = findRoute(g, world(100, 100), world(300, 300), 'drive')!;
    expect(drive.length).toBeCloseTo(600, 6); // A-D 200, D-E 100, E-F 200, F-C 100
    expect(drive.points.some((p) => near(p, 300, 100))).toBe(false);
    expect(findRoute(g, world(100, 100), world(300, 300), 'walk')!.length).toBeCloseTo(400, 6);
    // with the one-way edge's direction, the short way is open to a vehicle
    expect(findRoute(g, world(300, 100), world(100, 100), 'drive')!.length).toBeCloseTo(200, 6);
  });

  it('keeps vehicles off foot paths', () => {
    const nav: Nav = { nodes: [node(0, 0), node(100, 0), node(100, 100), node(0, 100)], edges: [edge([0, 0], [100, 0], { lanes: 0, cls: 'footway' }), edge([0, 0], [0, 100]), edge([0, 100], [100, 100]), edge([100, 100], [100, 0])] };
    const g = new NavGraph(); g.addTile(T, nav);
    expect(findRoute(g, world(0, 0), world(100, 0), 'walk')!.length).toBeCloseTo(100, 6);
    expect(findRoute(g, world(0, 0), world(100, 0), 'drive')!.length).toBeCloseTo(300, 6);
  });

  it('gives undefined, not an error, when there is no path', () => {
    const nav: Nav = { nodes: [node(0, 0), node(100, 0), node(500, 0), node(600, 0)], edges: [edge([0, 0], [100, 0]), edge([500, 0], [600, 0])] };
    const g = new NavGraph(); g.addTile(T, nav);
    expect(findRoute(g, world(0, 0), world(600, 0), 'walk')).toBeUndefined();
    expect(findRoute(new NavGraph(), world(0, 0), world(600, 0), 'walk')).toBeUndefined();
    // a target far from every loaded road (a tile not loaded): no path either
    expect(findRoute(g, world(0, 0), { x: o.x + 5000, z: o.z }, 'walk')).toBeUndefined();
  });

  it('ends the line at the target itself, beyond the last node', () => {
    const r = findRoute(block(false), world(100, 100), world(310, 310), 'walk')!;
    expect(near(r.points.at(-1)!, 310, 310)).toBe(true);
  });

  it('searches 9 loaded tiles in under 4 ms', () => {
    // a dense street grid over 3 x 3 tiles: a node every 25 m (about 10,000 nodes and 20,000 edges), some one-way rows
    const g = new NavGraph();
    const STEP = 25; const N = 800 / STEP;
    for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 3; tx++) {
      const tile = `x${14 + tx}_y${17 + ty}` as TileId; const to = tileOrigin(tile);
      const nodes = new Map<string, Nav['nodes'][number]>();
      const nid = (i: number, j: number) => {
        const k = `n_${Math.round((to.x + i * STEP) * 100)}_${Math.round((to.z + j * STEP) * 100)}`;
        if (!nodes.has(k)) nodes.set(k, { id: k, x: i * STEP, y: 0, z: j * STEP, border: i === 0 || j === 0 || i === N || j === N });
        return k;
      };
      const edges: Nav['edges'] = [];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        if (i < N && j < N) edges.push({ from: nid(i, j), to: nid(i + 1, j), lanes: 1, oneway: j % 4 === 1, speed: 25, cls: 'residential', width: 5 });
        if (j < N && i < N) edges.push({ from: nid(i, j), to: nid(i, j + 1), lanes: 1, oneway: false, speed: 25, cls: 'residential', width: 5 });
      }
      g.addTile(tile, { nodes: [...nodes.values()], edges });
    }
    expect(g.nodeCount).toBeGreaterThan(9000);
    const far = tileOrigin('x16_y19');
    const from = { x: o.x + 10, z: o.z + 790 }; const to = { x: far.x + 780, z: far.z + 10 };
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(3000);
    // the first search packs the graph (once per graph version, when tiles come or go); it is timed apart
    let route = findRoute(g, from, to, 'drive');
    const times: number[] = [];
    for (let i = 0; i < 9; i++) { const t0 = performance.now(); route = findRoute(g, from, to, 'drive'); times.push(performance.now() - t0); }
    times.sort((a, b) => a - b);
    expect(route).toBeDefined();
    expect(route!.length).toBeLessThan(2 * 2400 + 100);
    // the search's own cost: the fastest of 9 (the others carry the machine's other work)
    expect(times[0]!).toBeLessThan(4);
  });
});

describe('RouteTracker', () => {
  it('searches once for a target, not in each update, and again once the player is off the route by more than 40 m', () => {
    const g = block(false);
    const t = new RouteTracker();
    const target = world(300, 300);
    for (let i = 0; i < 100; i++) t.update(g, world(100 + i, 100), target, 'drive', i * 66);
    expect(t.searches).toBe(1);
    expect(t.route).toBeDefined();
    t.update(g, world(200, 100 + REROUTE_OFF_M - 5), target, 'drive', 7000);
    expect(t.searches).toBe(1);
    t.update(g, world(200, 100 + REROUTE_OFF_M + 5), target, 'drive', 7100);
    expect(t.searches).toBe(2);
  });

  it('searches again when the target or the mode changes, and drops the route without a target', () => {
    const g = block(true);
    const t = new RouteTracker();
    t.update(g, world(100, 100), world(300, 300), 'walk', 0);
    expect(t.route!.length).toBeCloseTo(400, 6);
    t.update(g, world(100, 100), world(300, 300), 'drive', 10);
    expect(t.searches).toBe(2);
    expect(t.route!.length).toBeCloseTo(600, 6);
    t.update(g, world(100, 100), world(100, 400), 'drive', 20);
    expect(t.searches).toBe(3);
    t.update(g, world(100, 100), undefined, 'drive', 30);
    expect(t.route).toBeUndefined();
  });

  it('tries again with no path only when the graph changes, at most once a second', () => {
    const g = new NavGraph();
    const t = new RouteTracker();
    const target = world(300, 300);
    t.update(g, world(100, 100), target, 'walk', 0);
    t.update(g, world(100, 100), target, 'walk', 5000);
    expect(t.searches).toBe(1);
    expect(t.route).toBeUndefined();
    g.addTile(T, { nodes: [node(100, 100), node(300, 300)], edges: [edge([100, 100], [300, 300])] }); // the tile arrives
    t.update(g, world(100, 100), target, 'walk', 5100);
    expect(t.searches).toBe(2);
    expect(t.route).toBeDefined();
  });

  it('follows the waypoint first, then the mission target, then the job marker, and drives when in a vehicle', () => {
    const g = block(true);
    const t = new RouteTracker();
    const at = world(100, 100);
    t.follow(g, at, undefined, [], [world(300, 300)], true, 0);
    expect(t.route!.length).toBeCloseTo(600, 6); // driving: not against the one-way edge
    t.follow(g, at, undefined, [world(100, 400)], [world(300, 300)], false, 10);
    expect(t.route!.length).toBeCloseTo(300, 6);
    t.follow(g, at, world(300, 100), [world(100, 400)], [], false, 20);
    expect(t.route!.length).toBeCloseTo(200, 6);
    t.follow(g, at, undefined, [], [], false, 30);
    expect(t.route).toBeUndefined();
  });

  it('cuts the line at the player and guides along the road', () => {
    const g = block(false);
    const t = new RouteTracker();
    t.update(g, world(100, 100), world(300, 300), 'walk', 0);
    const ahead = t.ahead(world(200, 102));
    expect(near(ahead[0]!, 200, 100)).toBe(true);
    expect(near(ahead.at(-1)!, 300, 300)).toBe(true);
    const guide = t.guide(world(200, 100))!;
    expect(guide.distance).toBeCloseTo(300, 6);
    expect(guide.bearing).toBeCloseTo(90, 6); // east along A-B, not north-east through the block
  });
});

describe('routeBench', () => {
  it('measures a search across the loaded graph', () => {
    const b = routeBench(block(false), world(100, 100), 3)!;
    expect(b.runs).toBe(3);
    expect(b.nodes).toBe(6);
    expect(b.found).toBe(true);
    expect(b.searchMaxMs).toBeGreaterThanOrEqual(b.searchMs);
    expect(b.packMs).toBeGreaterThanOrEqual(0);
  });
});
