import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { NavGraph } from '../traffic/NavGraph.ts';
import { findRoute, OFF_ROUTE_M, RETRY_S, roadIndex, RouteTracker, routeTarget } from './route.ts';

const A: TileId = 'x14_y17';
const o = tileOrigin(A);
const id = (lx: number, lz: number) => `n_${Math.round((o.x + lx) * 100)}_${Math.round((o.z + lz) * 100)}`;
type E = [from: [number, number], to: [number, number], opts?: { oneway?: boolean; cls?: string }];

/** A nav for tile A from edges given in local metres. */
function nav(edges: E[]): Nav {
  const nodes = new Map<string, Nav['nodes'][number]>();
  const node = ([x, z]: [number, number]) => { const k = id(x, z); if (!nodes.has(k)) nodes.set(k, { id: k, x, y: 0, z, border: false }); return k; };
  const out = edges.map(([a, b, opt]) => {
    const cls = opt?.cls ?? 'residential';
    return { from: node(a), to: node(b), lanes: cls === 'footway' ? 0 : 2, oneway: opt?.oneway ?? false, speed: 25, cls, width: 6 };
  });
  return { nodes: [...nodes.values()], edges: out };
}
const graphOf = (edges: E[]) => { const g = new NavGraph(); g.addTile(A, nav(edges)); return g; };
const w = (lx: number, lz: number) => ({ x: o.x + lx, z: o.z + lz });
/** The route's points in local metres, rounded. */
const local = (pts: readonly { x: number; z: number }[]) => pts.map((p) => [Math.round(p.x - o.x), Math.round(p.z - o.z)]);

// A box: start S (100,100), goal G (300,100). North way S-(100,0)-(300,0)-G is 400 m; south way S-(100,150)-(300,150)-G is 300 m.
const box = (southOneway = false, southCls?: string): E[] => [
  [[100, 100], [100, 0]], [[100, 0], [300, 0]], [[300, 0], [300, 100]],
  [[100, 100], [100, 150], { cls: southCls }], [[100, 150], [300, 150], { oneway: southOneway, cls: southCls }], [[300, 150], [300, 100], { cls: southCls }],
];

describe('findRoute', () => {
  it('takes the shortest way along the roads', () => {
    const r = findRoute(graphOf(box()), w(100, 100), w(300, 100), 'drive')!;
    expect(r).toBeDefined();
    expect(local(r.points)).toEqual([[100, 100], [100, 150], [300, 150], [300, 100]]);
    expect(r.length).toBeCloseTo(300, 3);
  });

  it('does not drive a one-way edge against its direction, but walks it', () => {
    // the south middle edge is one-way from (300,150) to (100,150), so a car from S to G must go the north way
    const edges = box();
    edges[4] = [[300, 150], [100, 150], { oneway: true }];
    const g = graphOf(edges);
    const drive = findRoute(g, w(100, 100), w(300, 100), 'drive')!;
    expect(local(drive.points)).toEqual([[100, 100], [100, 0], [300, 0], [300, 100]]);
    expect(drive.length).toBeCloseTo(400, 3);
    const walk = findRoute(g, w(100, 100), w(300, 100), 'walk')!;
    expect(walk.length).toBeCloseTo(300, 3);
    // with the flow, the car may use it
    const back = findRoute(g, w(300, 100), w(100, 100), 'drive')!;
    expect(back.length).toBeCloseTo(300, 3);
  });

  it('keeps cars off footways and lets the walker use them', () => {
    const g = graphOf(box(false, 'footway'));
    expect(findRoute(g, w(100, 100), w(300, 100), 'drive')!.length).toBeCloseTo(400, 3);
    expect(findRoute(g, w(100, 100), w(300, 100), 'walk')!.length).toBeCloseTo(300, 3);
  });

  it('starts and ends on the nearest point of a road, and joins the off-road ends with a straight piece', () => {
    const g = graphOf([[[0, 0], [200, 0]], [[200, 0], [200, 200]]]);
    const r = findRoute(g, w(50, 10), w(190, 150), 'walk')!;
    expect(local(r.points)).toEqual([[50, 10], [50, 0], [200, 0], [200, 150], [190, 150]]);
    expect(r.length).toBeCloseTo(10 + 150 + 150 + 10, 3);
  });

  it('goes straight along one edge when both ends are on it, unless a car would go against a one-way', () => {
    const g = graphOf([[[0, 0], [200, 0], { oneway: true }], [[200, 0], [200, 100]], [[200, 100], [0, 100]], [[0, 100], [0, 0]]]);
    expect(findRoute(g, w(20, 0), w(150, 0), 'drive')!.length).toBeCloseTo(130, 3);
    const back = findRoute(g, w(150, 0), w(20, 0), 'drive')!;
    expect(back.length).toBeCloseTo(50 + 100 + 200 + 100 + 20, 3);
  });

  it('gives undefined, not an error, when there is no path', () => {
    const g = graphOf([[[0, 0], [100, 0]], [[400, 400], [500, 400]]]);
    expect(findRoute(g, w(0, 0), w(500, 400), 'walk')).toBeUndefined();
    expect(findRoute(new NavGraph(), w(0, 0), w(500, 400), 'drive')).toBeUndefined();
    // a target far from every road (a tile not loaded)
    expect(findRoute(g, w(0, 0), { x: o.x + 5000, z: o.z }, 'walk')).toBeUndefined();
    // a car cannot leave a footway-only network
    expect(findRoute(graphOf([[[0, 0], [100, 0], { cls: 'footway' }]]), w(0, 0), w(100, 0), 'drive')).toBeUndefined();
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
    const times: number[] = [];
    // the first search makes the graph's index (once per graph version, when tiles come or go); it is timed apart
    const b0 = performance.now(); let route = findRoute(g, from, to, 'drive'); const first = performance.now() - b0;
    for (let i = 0; i < 9; i++) { const t0 = performance.now(); route = findRoute(g, from, to, 'drive'); times.push(performance.now() - t0); }
    times.sort((a, b) => a - b);
    console.log(`route over 9 tiles: ${g.nodeCount} nodes, ${g.edgeCount} edges, ${Math.round(route!.length)} m; search fastest ${times[0]!.toFixed(2)} ms, median ${times[4]!.toFixed(2)} ms, first search with the index ${first.toFixed(2)} ms (index ${roadIndex(g).buildMs.toFixed(2)} ms)`);
    expect(route).toBeDefined();
    expect(route!.length).toBeLessThan(2 * 2400 + 100);
    // the search's own cost: the fastest of 9 (the others carry the machine's other work)
    expect(times[0]!).toBeLessThan(4);
  });
});

describe('RouteTracker', () => {
  const g = () => graphOf([[[0, 0], [400, 0]], [[400, 0], [400, 400]], [[0, 0], [0, 400]], [[0, 400], [400, 400]]]);

  it('searches once for a target, not on every update, and follows the player along the route', () => {
    const graph = g(); const t = new RouteTracker();
    const target = w(400, 300);
    const r = t.update(graph, o.x + 10, o.z, target, 'walk', 0)!;
    expect(r.length).toBeCloseTo(390 + 300, 3);
    for (let i = 1; i < 30; i++) t.update(graph, o.x + 10 + i * 10, o.z + 5, target, 'walk', i * 0.1);
    expect(t.searches).toBe(1);
    expect(t.offBy).toBeCloseTo(5, 3);
    // the drawn route starts where the player is on it
    expect(t.next).toBe(1);
    expect(local([t.at])).toEqual([[300, 0]]);
  });

  it('searches again when the player is more than 40 m off the route, or the target or the mode changes', () => {
    const graph = g(); const t = new RouteTracker();
    const target = w(400, 300);
    t.update(graph, o.x + 100, o.z, target, 'walk', 0);
    t.update(graph, o.x + 100, o.z + OFF_ROUTE_M - 1, target, 'walk', 0.1);
    expect(t.searches).toBe(1);
    t.update(graph, o.x + 100, o.z + OFF_ROUTE_M + 20, target, 'walk', 0.2);
    expect(t.searches).toBe(2);
    t.update(graph, o.x + 100, o.z + OFF_ROUTE_M + 20, w(0, 300), 'walk', 0.3);
    expect(t.searches).toBe(3);
    t.update(graph, o.x + 100, o.z + OFF_ROUTE_M + 20, w(0, 300), 'drive', 0.4);
    expect(t.searches).toBe(4);
    expect(t.update(graph, o.x, o.z, undefined, 'walk', 0.5)).toBeUndefined();
    expect(t.route).toBeUndefined();
  });

  it('without a path, tries again only after the graph changes, and no more than once per RETRY_S', () => {
    const graph = new NavGraph(); const t = new RouteTracker();
    const target = w(400, 300);
    expect(t.update(graph, o.x, o.z, target, 'walk', 0)).toBeUndefined();
    t.update(graph, o.x, o.z, target, 'walk', RETRY_S * 3);
    expect(t.searches).toBe(1);
    graph.addTile(A, nav([[[0, 0], [400, 0]], [[400, 0], [400, 400]]]));
    t.update(graph, o.x, o.z, target, 'walk', RETRY_S * 3 + 0.01);
    expect(t.searches).toBe(2);
    expect(t.route).toBeDefined();
  });
});

describe('routeTarget', () => {
  it('routes to the waypoint first, then the current mission marker, then the current job marker', () => {
    const m = [{ x: 1, z: 1, radius: 5, current: false }, { x: 2, z: 2, radius: 5, current: true }];
    const j = [{ x: 3, z: 3, radius: 5, current: true }];
    expect(routeTarget({ x: 9, z: 9 }, m, j)).toEqual({ x: 9, z: 9 });
    expect(routeTarget(undefined, m, j)).toEqual({ x: 2, z: 2 });
    expect(routeTarget(undefined, [], j)).toEqual({ x: 3, z: 3 });
    expect(routeTarget(undefined, [], [])).toBeUndefined();
  });
});
