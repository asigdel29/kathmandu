/**
 * The route to the waypoint (or the mission or job marker) along the roads: the shortest path on the nav graph of the
 * loaded tiles, from the nearest point of a road at the player to the nearest point of a road at the target.
 * On foot every edge may be used both ways; in a vehicle only the edges a vehicle may drive on, and a one-way edge only
 * from its `from` end. The search runs when the target or the mode changes, or the player is more than OFF_ROUTE_M off
 * the route; between two searches each frame only finds the player's place on the route.
 */
import { isDrivable, type GraphEdge, type NavGraph } from '../traffic/NavGraph.ts';
import type { XZ } from './projection.ts';

export type RouteMode = 'walk' | 'drive';
export interface Route { /** From the player to the target: the off-road ends are straight pieces. */ points: XZ[]; /** m */ length: number }

/** A road further than this from the player or the target gives no route, m. */
export const SNAP_M = 150;
/** The player is off the route (and the route is searched again) past this distance from it, m. */
export const OFF_ROUTE_M = 40;
/** Without a path, the search is tried again when the graph has changed, at most this often, s. */
export const RETRY_S = 2;
/** A target that moves less than this is the same target, m. */
const SAME_TARGET_M = 2;
/** How many segments ahead of the last place the tracker looks for the player. */
const LOOK_AHEAD = 48;
/** Arc flags: who may go along the arc. */
const WALK = 1;
const DRIVE = 2;

type Graph = Pick<NavGraph, 'edgesNear' | 'node' | 'nodes' | 'edges' | 'version'>;

const usable = (e: GraphEdge, mode: RouteMode): boolean => !e.removed && (mode === 'walk' || isDrivable(e));

interface Snap { edge: GraphEdge; /** distance from the edge's `from` end, m */ along: number; x: number; z: number; d: number }

/** The nearest point within `r` of `p` on an edge the mode may use. */
export function snapToGraph(graph: Pick<Graph, 'edgesNear' | 'node'>, p: XZ, mode: RouteMode, r = SNAP_M): Snap | undefined {
  let best: Snap | undefined;
  let bestD = r;
  for (const e of graph.edgesNear(p, r)) {
    if (!usable(e, mode)) continue;
    const a = graph.node(e.from); const b = graph.node(e.to);
    if (!a || !b) continue;
    const dx = b.x - a.x; const dz = b.z - a.z; const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    const x = a.x + dx * t; const z = a.z + dz * t;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= bestD) { bestD = d; best = { edge: e, along: t * e.length, x, z, d }; }
  }
  return best;
}

/**
 * The graph as numbered nodes and a flat list of arcs per node (two arcs per edge, flagged for walking and driving),
 * made once per graph version and kept: the search then reads typed arrays, not string-keyed maps.
 */
export class RoadIndex {
  readonly index = new Map<string, number>();
  readonly x: Float64Array; readonly z: Float64Array;
  /** Arcs of node i: from start[i] to start[i + 1]. */
  readonly start: Int32Array; readonly head: Int32Array; readonly len: Float64Array; readonly flag: Uint8Array;
  /** Search scratch: a node's cost and back link are valid only when its stamp is the current search's. */
  readonly cost: Float64Array; readonly prev: Int32Array; readonly stamp: Uint32Array; readonly done: Uint32Array;
  search = 0;
  /** Time to make it, ms (the debug view shows it). */
  readonly buildMs: number;

  constructor(readonly version: number, graph: Pick<Graph, 'nodes' | 'edges'>) {
    const t0 = performance.now();
    const xs: number[] = []; const zs: number[] = [];
    for (const n of graph.nodes()) { this.index.set(n.id, xs.length); xs.push(n.x); zs.push(n.z); }
    const n = xs.length;
    this.x = Float64Array.from(xs); this.z = Float64Array.from(zs);
    const count = new Int32Array(n + 1);
    const arcs: number[] = []; // a, b, edge length, flag; per arc
    for (const e of graph.edges()) {
      if (e.removed) continue;
      const a = this.index.get(e.from); const b = this.index.get(e.to);
      if (a === undefined || b === undefined || a === b) continue;
      const drive = isDrivable(e);
      arcs.push(a, b, e.length, WALK | (drive ? DRIVE : 0), b, a, e.length, WALK | (drive && !e.oneway ? DRIVE : 0));
      count[a]!++; count[b]!++;
    }
    this.start = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.start[i + 1] = this.start[i]! + count[i]!;
    const m = arcs.length / 4;
    this.head = new Int32Array(m); this.len = new Float64Array(m); this.flag = new Uint8Array(m);
    const fill = this.start.slice(0, n);
    for (let k = 0; k < arcs.length; k += 4) {
      const j = fill[arcs[k]!]!++;
      this.head[j] = arcs[k + 1]!; this.len[j] = arcs[k + 2]!; this.flag[j] = arcs[k + 3]!;
    }
    this.cost = new Float64Array(n); this.prev = new Int32Array(n); this.stamp = new Uint32Array(n); this.done = new Uint32Array(n);
    this.buildMs = performance.now() - t0;
  }
}

const indexes = new WeakMap<object, RoadIndex>();
/** The graph's index for its current version, made when it is first asked for. */
export function roadIndex(graph: Pick<Graph, 'nodes' | 'edges' | 'version'>): RoadIndex {
  let ix = indexes.get(graph);
  if (!ix || ix.version !== graph.version) { ix = new RoadIndex(graph.version, graph); indexes.set(graph, ix); }
  return ix;
}

/** A binary min-heap of node numbers by key; stale entries are skipped by the caller. */
class Heap {
  private keys: number[] = [];
  private ids: number[] = [];
  get size(): number { return this.keys.length; }
  push(k: number, id: number): void {
    const keys = this.keys; const ids = this.ids;
    let i = keys.length; keys.push(k); ids.push(id);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= k) break;
      keys[i] = keys[p]!; ids[i] = ids[p]!; i = p;
    }
    keys[i] = k; ids[i] = id;
  }
  /** The smallest key. */
  peekKey(): number { return this.keys[0]!; }
  pop(): number {
    const keys = this.keys; const ids = this.ids;
    const top = ids[0]!;
    const k = keys.pop()!; const id = ids.pop()!;
    const n = keys.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; if (l >= n) break;
        const r = l + 1; const c = r < n && keys[r]! < keys[l]! ? r : l;
        if (keys[c]! >= k) break;
        keys[i] = keys[c]!; ids[i] = ids[c]!; i = c;
      }
      keys[i] = k; ids[i] = id;
    }
    return top;
  }
}

/** Appends `p` unless it is within 0.5 m of the last point. */
function push(points: XZ[], p: XZ): void {
  const q = points[points.length - 1];
  if (!q || Math.abs(q.x - p.x) + Math.abs(q.z - p.z) > 0.5) points.push({ x: p.x, z: p.z });
}

function polyLength(points: readonly XZ[]): number {
  let l = 0;
  for (let i = 1; i < points.length; i++) l += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
  return l;
}

/** The shortest route from `from` to `to` along the roads (A* on the nav graph); undefined when there is none. */
export function findRoute(graph: Graph, from: XZ, to: XZ, mode: RouteMode): Route | undefined {
  const s = snapToGraph(graph, from, mode);
  const t = snapToGraph(graph, to, mode);
  if (!s || !t) return undefined;
  const finish = (mid: XZ[]): Route => {
    const points: XZ[] = [];
    push(points, from); push(points, s); for (const p of mid) push(points, p); push(points, t); push(points, to);
    return { points, length: polyLength(points) };
  };
  // Both ends on one edge: straight along it, unless a car would go against a one-way.
  let best = Infinity;
  if (s.edge === t.edge && (mode === 'walk' || !s.edge.oneway || t.along >= s.along)) best = Math.abs(t.along - s.along);

  const ix = roadIndex(graph);
  const { x, z, start, head, len, flag, cost, prev, stamp, done } = ix;
  const need = mode === 'walk' ? WALK : DRIVE;
  const cur = ++ix.search;
  // The goal is reached from either end of the target's edge (from its `to` end only where that way is allowed).
  const tf = ix.index.get(t.edge.from)!; const tt = ix.index.get(t.edge.to)!;
  const goalFrom = t.along;
  const goalTo = mode === 'walk' || !t.edge.oneway ? t.edge.length - t.along : Infinity;
  const tx = t.x; const tz = t.z;
  const heap = new Heap();
  const seed = (i: number | undefined, c: number) => {
    if (i === undefined || (stamp[i] === cur && cost[i]! <= c)) return;
    stamp[i] = cur; cost[i] = c; prev[i] = -1; heap.push(c + Math.hypot(x[i]! - tx, z[i]! - tz), i);
  };
  seed(ix.index.get(s.edge.to), s.edge.length - s.along);
  if (mode === 'walk' || !s.edge.oneway) seed(ix.index.get(s.edge.from), s.along);

  let end = -1;
  while (heap.size > 0) {
    if (heap.peekKey() >= best) break;
    const i = heap.pop();
    if (done[i] === cur) continue;
    done[i] = cur;
    const gc = cost[i]!;
    if (i === tf && gc + goalFrom < best) { best = gc + goalFrom; end = i; }
    if (i === tt && gc + goalTo < best) { best = gc + goalTo; end = i; }
    for (let k = start[i]!, k1 = start[i + 1]!; k < k1; k++) {
      if ((flag[k]! & need) === 0) continue;
      const j = head[k]!;
      if (done[j] === cur) continue;
      const nc = gc + len[k]!;
      if (stamp[j] === cur && cost[j]! <= nc) continue;
      stamp[j] = cur; cost[j] = nc; prev[j] = i;
      const hx = x[j]! - tx; const hz = z[j]! - tz;
      heap.push(nc + Math.sqrt(hx * hx + hz * hz), j); // sqrt, not hypot: this line runs for each arc the search reaches
    }
  }
  if (best === Infinity) return undefined;
  const mid: XZ[] = [];
  for (let i = end; i >= 0; i = prev[i]!) mid.push({ x: x[i]!, z: z[i]! });
  mid.reverse();
  return finish(mid); // with no end node, the straight way along one edge
}

/** What the route goes to: the map waypoint, else the current mission marker, else the current job marker. */
export function routeTarget(waypoint: XZ | undefined, mission: readonly (XZ & { current: boolean })[], job: readonly (XZ & { current: boolean })[]): XZ | undefined {
  if (waypoint) return waypoint;
  const m = mission.find((p) => p.current) ?? job.find((p) => p.current);
  return m && { x: m.x, z: m.z };
}

/** The part of a route still ahead, as the maps and the ground marks draw it: `at`, then `points` from `next`. */
export interface RouteView { points: readonly XZ[]; next: number; at: XZ }

/** Keeps the route to a target and the player's place on it. `update` is cheap; it searches only when it must. */
export class RouteTracker implements RouteView {
  route?: Route;
  /** The player's nearest point on the route, and the index of the first route point after it. */
  readonly at: XZ = { x: 0, z: 0 };
  next = 1;
  /** The player's distance from the route, m. */
  offBy = 0;
  /** Searches made, and the time of the last one (ms, with the index when the graph had changed); the tests and the debug view read them. */
  searches = 0;
  searchMs = 0;
  /** Bumped when the route is replaced, so a drawing can tell a new route from the old one. */
  revision = 0;
  private target?: XZ;
  private mode?: RouteMode;
  private triedVersion = -1;
  private triedAt = -Infinity;
  private seg = 0;

  get points(): readonly XZ[] { return this.route?.points ?? []; }

  /** The route for the player at (x, z); `now` is in seconds. Undefined without a target or a mode, or without a path. */
  update(graph: Graph, x: number, z: number, target: XZ | undefined, mode: RouteMode | undefined, now: number): Route | undefined {
    if (!target || !mode) { this.clear(); return undefined; }
    const changed = !this.target || mode !== this.mode || Math.abs(target.x - this.target.x) + Math.abs(target.z - this.target.z) > SAME_TARGET_M;
    if (!changed && this.route) {
      this.place(x, z);
      if (this.offBy <= OFF_ROUTE_M) return this.route;
    }
    if (!changed && !this.route && (graph.version === this.triedVersion || now - this.triedAt < RETRY_S)) return undefined;
    this.target = { x: target.x, z: target.z }; this.mode = mode;
    this.triedVersion = graph.version; this.triedAt = now;
    const t0 = performance.now();
    this.route = findRoute(graph, { x, z }, target, mode);
    this.searchMs = performance.now() - t0;
    this.searches++; this.revision++;
    this.seg = 0;
    if (this.route) this.place(x, z);
    return this.route;
  }

  clear(): void {
    if (this.route) this.revision++;
    this.route = undefined; this.target = undefined; this.mode = undefined; this.triedVersion = -1; this.triedAt = -Infinity;
  }

  /** Finds the player's nearest point on the route, from the last place on (a few segments back to allow for a turn). */
  private place(x: number, z: number): void {
    const pts = this.route!.points;
    let bestD = Infinity; let bestI = this.seg; let bx = pts[0]!.x; let bz = pts[0]!.z;
    const i0 = Math.max(0, this.seg - 2); const i1 = Math.min(pts.length - 1, this.seg + LOOK_AHEAD);
    for (let i = i0; i < i1; i++) {
      const a = pts[i]!; const b = pts[i + 1]!;
      const dx = b.x - a.x; const dz = b.z - a.z; const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
      const px = a.x + dx * t; const pz = a.z + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) { bestD = d; bestI = i; bx = px; bz = pz; }
    }
    if (pts.length < 2) { bestD = Math.hypot(x - bx, z - bz); bestI = 0; }
    this.seg = bestI; this.next = bestI + 1; this.at.x = bx; this.at.z = bz; this.offBy = bestD;
  }
}
