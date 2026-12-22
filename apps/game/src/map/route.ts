import { isDrivable, type GraphEdge, type NavGraph } from '../traffic/NavGraph.ts';
import { bearingDeg, type XZ } from './projection.ts';

/** How the player moves: a vehicle keeps to drivable edges and to the direction of one-way edges; on foot every edge goes both ways. */
export type RouteMode = 'walk' | 'drive';

export interface Route {
  /** The line to draw, world metres: the nodes from the one nearest the start, then the target itself. */
  points: XZ[];
  /** Length along the line, m. */
  length: number;
}

/** A start or a target further than this from every usable node is off the loaded roads: no route. */
export const ROUTE_SNAP_M = 150;
/** The route is searched again when the player is further than this from its line, m. */
export const REROUTE_OFF_M = 40;
/** The least time between two searches the tracker makes on its own (off the route, a graph change), ms. */
export const REROUTE_MIN_MS = 1000;
/** The HUD arrow points at the point this far ahead along the line, m. */
export const GUIDE_AHEAD_M = 30;
/** A target that moves less than this keeps its route, m. */
const TARGET_SLOP_M = 5;

/**
 * The loaded graph packed for searching: node positions and the arcs out of each node in flat arrays (an edge on foot is two
 * arcs; a vehicle may use an arc only when its `DRIVE` bit is set). Built once per graph version, on the first search after a change.
 */
interface Packed {
  version: number;
  ids: string[];
  x: Float64Array; z: Float64Array;
  /** Arcs of node i are first[i] .. first[i + 1] - 1. */
  first: Int32Array; to: Int32Array; len: Float64Array; drive: Uint8Array;
  /** 1 where a vehicle may use at least one edge at the node (in or out). */
  driveNode: Uint8Array;
}

const packs = new WeakMap<NavGraph, Packed>();

function pack(graph: NavGraph): Packed {
  const old = packs.get(graph);
  if (old && old.version === graph.version) return old;
  const index = new Map<string, number>(); const ids: string[] = []; const xs: number[] = []; const zs: number[] = [];
  for (const g of graph.nodes()) { index.set(g.id, ids.length); ids.push(g.id); xs.push(g.x); zs.push(g.z); }
  const n = ids.length;
  const x = Float64Array.from(xs); const z = Float64Array.from(zs);
  // two passes over the edges: count the arcs of each node, then place them
  const ends: number[] = []; const edges: GraphEdge[] = [];
  const first = new Int32Array(n + 1);
  for (const e of graph.edges()) {
    if (e.removed) continue;
    const a = index.get(e.from); const b = index.get(e.to);
    if (a === undefined || b === undefined) continue;
    ends.push(a, b); edges.push(e);
    first[a + 1]!++; first[b + 1]!++;
  }
  for (let i = 0; i < n; i++) first[i + 1]! += first[i]!;
  const fill = first.slice(0, n);
  const m = first[n]!;
  const to = new Int32Array(m); const len = new Float64Array(m); const drive = new Uint8Array(m);
  const driveNode = new Uint8Array(n);
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k]!; const a = ends[2 * k]!; const b = ends[2 * k + 1]!;
    const car = isDrivable(e);
    if (car) { driveNode[a] = 1; driveNode[b] = 1; }
    let j = fill[a]!++; to[j] = b; len[j] = e.length; drive[j] = car ? 1 : 0;
    j = fill[b]!++; to[j] = a; len[j] = e.length; drive[j] = car && !e.oneway ? 1 : 0;
  }
  const p: Packed = { version: graph.version, ids, x, z, first, to, len, drive, driveNode };
  packs.set(graph, p);
  return p;
}

/** The node nearest the point that the mode may use, within ROUTE_SNAP_M; -1 when there is none. */
function nearestNode(p: Packed, at: XZ, mode: RouteMode): number {
  let best = -1; let bestD = ROUTE_SNAP_M * ROUTE_SNAP_M;
  const { x, z } = p;
  for (let i = 0; i < x.length; i++) {
    const d = (x[i]! - at.x) ** 2 + (z[i]! - at.z) ** 2;
    if (d >= bestD) continue;
    if (mode === 'drive' ? p.driveNode[i] === 1 : p.first[i + 1]! > p.first[i]!) { best = i; bestD = d; }
  }
  return best;
}

/** A binary min-heap of node indices keyed by a number. */
class Heap {
  private ids: number[] = []; private keys: number[] = [];
  get size(): number { return this.ids.length; }
  push(id: number, key: number): void {
    const ids = this.ids; const keys = this.keys;
    let i = ids.length; ids.push(id); keys.push(key);
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (keys[q]! <= key) break;
      ids[i] = ids[q]!; keys[i] = keys[q]!; i = q;
    }
    ids[i] = id; keys[i] = key;
  }
  pop(): number {
    const ids = this.ids; const keys = this.keys;
    const top = ids[0]!; const lastId = ids.pop()!; const lastKey = keys.pop()!;
    const n = ids.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; if (l >= n) break;
        const r = l + 1; const c = r < n && keys[r]! < keys[l]! ? r : l;
        if (keys[c]! >= lastKey) break;
        ids[i] = ids[c]!; keys[i] = keys[c]!; i = c;
      }
      ids[i] = lastId; keys[i] = lastKey;
    }
    return top;
  }
}

/**
 * The shortest way along the loaded roads from `from` to `to` (A* on edge length, the straight distance as the estimate).
 * Undefined when either end is off the loaded roads or no path joins them: the caller then shows the straight bearing.
 */
export function findRoute(graph: NavGraph, from: XZ, to: XZ, mode: RouteMode): Route | undefined {
  const p = pack(graph);
  const start = nearestNode(p, from, mode); const goal = nearestNode(p, to, mode);
  if (start < 0 || goal < 0) return undefined;
  const { x, z, first, to: arcTo, len, drive } = p;
  const n = x.length; const gx = x[goal]!; const gz = z[goal]!;
  const cost = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const open = new Heap();
  const car = mode === 'drive';
  cost[start] = 0;
  open.push(start, Math.hypot(x[start]! - gx, z[start]! - gz));
  while (open.size > 0) {
    const i = open.pop();
    if (done[i]) continue;
    if (i === goal) break;
    done[i] = 1;
    const c = cost[i]!;
    for (let k = first[i]!, e = first[i + 1]!; k < e; k++) {
      if (car && drive[k] === 0) continue;
      const j = arcTo[k]!;
      if (done[j]) continue;
      const nc = c + len[k]!;
      if (nc >= cost[j]!) continue;
      cost[j] = nc; prev[j] = i;
      open.push(j, nc + Math.hypot(x[j]! - gx, z[j]! - gz));
    }
  }
  if (cost[goal] === Infinity) return undefined;
  const points: XZ[] = [];
  for (let i = goal; i >= 0; i = prev[i]!) points.push({ x: x[i]!, z: z[i]! });
  points.reverse();
  let length = cost[goal]!;
  const last = points[points.length - 1]!;
  const tail = Math.hypot(to.x - last.x, to.z - last.z);
  if (tail > 0.5) { points.push({ x: to.x, z: to.z }); length += tail; }
  return { points, length };
}

/** The nearest point of the line to `p`: the segment index, the point and the squared distance. */
function closestOnLine(pts: readonly XZ[], p: XZ): { i: number; x: number; z: number; d2: number } {
  let best = { i: 0, x: pts[0]!.x, z: pts[0]!.z, d2: Infinity };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!; const b = pts[i + 1]!;
    const dx = b.x - a.x; const dz = b.z - a.z; const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    const x = a.x + dx * t; const z = a.z + dz * t; const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d2 < best.d2) best = { i, x, z, d2 };
  }
  if (pts.length === 1) best.d2 = (p.x - best.x) ** 2 + (p.z - best.z) ** 2;
  return best;
}

/**
 * Keeps the route to the current target. `update` is cheap to call often: it searches only when the target or the mode
 * changes, when the player is off the line by more than REROUTE_OFF_M, or (with no path yet) when the graph has changed,
 * and the last two at most once per REROUTE_MIN_MS.
 */
export class RouteTracker {
  /** Searches made so far (the tests and the perf harness read it). */
  searches = 0;
  /** Time of the last search, ms. */
  lastMs = 0;
  private current?: Route;
  private target?: XZ;
  private mode?: RouteMode;
  private version = -1;
  private at = -Infinity;

  get route(): Route | undefined { return this.current; }

  /** `routeBench` on this tracker's behalf, for the perf harness (`window.__ktm.route.bench(...)`). */
  bench(graph: NavGraph, from: XZ, runs?: number): ReturnType<typeof routeBench> { return routeBench(graph, from, runs); }

  update(graph: NavGraph, p: XZ, target: XZ | undefined, mode: RouteMode, nowMs: number): void {
    if (!target) { this.current = undefined; this.target = undefined; return; }
    const moved = !this.target || Math.hypot(target.x - this.target.x, target.z - this.target.z) > TARGET_SLOP_M;
    let search = moved || mode !== this.mode;
    if (!search && nowMs - this.at >= REROUTE_MIN_MS) {
      if (this.current) search = closestOnLine(this.current.points, p).d2 > REROUTE_OFF_M * REROUTE_OFF_M;
      else search = graph.version !== this.version;
    }
    if (!search) return;
    this.target = { x: target.x, z: target.z }; this.mode = mode; this.version = graph.version; this.at = nowMs;
    const t0 = performance.now();
    this.current = findRoute(graph, p, target, mode);
    this.lastMs = performance.now() - t0;
    this.searches++;
  }

  /**
   * The frame's call from main.ts (here, in the map chunk, so the first frame's code does not grow): the route runs to the
   * waypoint, else to the first mission target (the current one), else to the first job marker (the current stop).
   */
  follow(graph: NavGraph, p: XZ, waypoint: XZ | undefined, missions: readonly XZ[], jobs: readonly XZ[], driving: boolean, nowMs: number): void {
    this.update(graph, p, waypoint ?? missions[0] ?? jobs[0], driving ? 'drive' : 'walk', nowMs);
  }

  /** The line still ahead: from the player's nearest point on it to the end. Empty without a route. */
  ahead(p: XZ): XZ[] {
    const r = this.current;
    if (!r) return [];
    if (r.points.length < 2) return [...r.points];
    const c = closestOnLine(r.points, p);
    return [{ x: c.x, z: c.z }, ...r.points.slice(c.i + 1)];
  }

  /** Distance left along the line and the compass bearing to a point GUIDE_AHEAD_M along it; undefined without a route. */
  guide(p: XZ): { distance: number; bearing: number } | undefined {
    const pts = this.ahead(p);
    if (pts.length === 0) return undefined;
    let distance = 0; let aim: XZ | undefined;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!; const b = pts[i + 1]!; const l = Math.hypot(b.x - a.x, b.z - a.z);
      if (!aim && distance + l >= GUIDE_AHEAD_M && l > 0) { const t = (GUIDE_AHEAD_M - distance) / l; aim = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; }
      distance += l;
    }
    aim ??= pts[pts.length - 1]!;
    const off = Math.hypot(pts[0]!.x - p.x, pts[0]!.z - p.z);
    return { distance: distance + off, bearing: bearingDeg(p.x, p.z, aim.x, aim.z) };
  }
}

/**
 * The perf harness's figures: `runs` times, the graph packed afresh (what the first search after a tile change pays) and
 * one search from `from` to the loaded node furthest from it (the longest search the loaded tiles allow), on foot, which
 * may use every edge. Medians, ms; undefined when the graph is empty.
 */
export function routeBench(graph: NavGraph, from: XZ, runs = 5): { runs: number; nodes: number; searchMs: number; searchMaxMs: number; packMs: number; found: boolean } | undefined {
  let far: XZ | undefined; let farD = -1;
  for (const n of graph.nodes()) { const d = (n.x - from.x) ** 2 + (n.z - from.z) ** 2; if (d > farD) { farD = d; far = { x: n.x, z: n.z }; } }
  if (!far) return undefined;
  const pack_: number[] = []; const search: number[] = []; let found = false;
  for (let i = 0; i < runs; i++) {
    packs.delete(graph);
    const t0 = performance.now();
    pack(graph);
    const t1 = performance.now();
    found = findRoute(graph, from, far, 'walk') !== undefined;
    const t2 = performance.now();
    pack_.push(t1 - t0); search.push(t2 - t1);
  }
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;
  return { runs, nodes: graph.nodeCount, searchMs: mid(search), searchMaxMs: Math.max(...search), packMs: mid(pack_), found };
}
