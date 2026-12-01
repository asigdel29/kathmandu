import { lonLatToLocal } from '@ktm/geo';
import type { TransitRoute, TransitStop } from '@ktm/schema';
import type { OplData, OplRelation, Tags } from './opl.ts';

export type XZ = [number, number];
/** A route whose line is still in world metres (the per-tile split turns it into pieces). */
export interface WorldRouteLine extends Omit<TransitRoute, 'pieces'> { line: XZ[][] }
export interface RouteReport { kept: WorldRouteLine[]; dropped: { id: string; name: string; why: string }[] }

const DEVANAGARI = /[\u0900-\u097F]/;
/** A stop this close to the route's line counts as on it when a route lists no stops itself, m. */
export const STOP_SNAP_M = 30;
const STOP_ROLE = /^stop/;
const BUS_STOP_NODE = (t: Tags): boolean => t.highway === 'bus_stop' || t.public_transport === 'platform' || t.public_transport === 'stop_position';
const LINE_ROLES = new Set(['', 'forward', 'backward', 'route']);

/** Latin and Devanagari spellings of a mapped name. A name written only in Devanagari serves as both. */
export function namePair(t: Tags): { name?: string; nameNe?: string } {
  const ne = (t['name:ne'] ?? (t.name && DEVANAGARI.test(t.name) ? t.name : undefined))?.split(';')[0]?.trim();
  const latin = [t['name:en'], t.name].find((n) => n && !DEVANAGARI.test(n))?.split(';')[0]?.trim();
  const name = latin ?? ne;
  return { name: name || undefined, nameNe: ne || undefined };
}

const toWorld = (lon: number, lat: number): XZ => { const p = lonLatToLocal(lon, lat); return [p.x, p.z]; };

/**
 * Join a relation's ways into one line. Ways come in driving order but face either way: each is turned to continue
 * from the end of the line so far, and a way that does not touch it starts a new piece (a gap in the mapping).
 */
export function chainWays(ways: number[][], coord: (node: number) => XZ | undefined): XZ[][] {
  const pieces: XZ[][] = [];
  let cur: XZ[] = [];
  let curEnd = -1;
  const flush = () => { if (cur.length >= 2) pieces.push(cur); cur = []; curEnd = -1; };
  const usable = ways.filter((w) => w.length >= 2 && w.every((n) => coord(n) !== undefined));
  usable.forEach((w, k) => {
    let nodes = w;
    if (curEnd >= 0 && nodes[0] !== curEnd) {
      if (nodes[nodes.length - 1] === curEnd) nodes = [...nodes].reverse();
      else flush();
    }
    if (curEnd < 0) {
      // The first way of a piece is turned so that the end it shares with the next way comes last.
      const next = usable[k + 1];
      if (next && (w[0] === next[0] || w[0] === next[next.length - 1])) nodes = [...w].reverse();
    }
    const pts = nodes.map((n) => coord(n)!);
    if (curEnd >= 0) cur.push(...pts.slice(1)); else cur.push(...pts);
    curEnd = nodes[nodes.length - 1]!;
  });
  flush();
  return pieces;
}

interface Sample { s: number; d: number }
/** Arc-length position and distance of a point projected onto a set of pieces, taking the nearest segment. */
export function projectOnLine(line: XZ[][], p: XZ): Sample {
  let best: Sample = { s: 0, d: Infinity };
  let offset = 0;
  for (const piece of line) {
    for (let i = 0; i + 1 < piece.length; i++) {
      const [ax, az] = piece[i]!, [bx, bz] = piece[i + 1]!;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, len = Math.sqrt(l2);
      const t = l2 ? Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2)) : 0;
      const d = Math.hypot(p[0] - (ax + dx * t), p[1] - (az + dz * t));
      if (d < best.d) best = { s: offset + len * t, d };
      offset += len;
    }
  }
  return best;
}

/** Share of consecutive pairs of `s` that increase. */
function risingShare(s: number[]): number {
  if (s.length < 2) return 1;
  let up = 0;
  for (let i = 1; i < s.length; i++) if (s[i]! >= s[i - 1]!) up++;
  return up / (s.length - 1);
}

function isLoop(line: XZ[][]): boolean {
  const a = line[0]?.[0], b = line.at(-1)?.at(-1);
  return !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 200;
}

interface StopCandidate { stop: TransitStop; at: XZ }

function stopOf(id: number, tags: Tags, lon: number, lat: number, fallback: string): TransitStop {
  const { name, nameNe } = namePair(tags);
  return { id: `n${id}`, name: name ?? fallback, ...(nameNe ? { nameNe } : {}), lon: +lon.toFixed(6), lat: +lat.toFixed(6) };
}

function routeStops(rel: OplRelation, data: OplData, line: XZ[][], pool: { id: number; at: XZ }[]): TransitStop[] {
  const listed = rel.members.filter((m) => m.type === 'n' && data.nodes.has(m.ref));
  const withRole = listed.filter((m) => STOP_ROLE.test(m.role));
  const members = withRole.length > 0 ? withRole
    : listed.filter((m) => /^platform/.test(m.role) || BUS_STOP_NODE(data.nodes.get(m.ref)!.tags) || m.role === 'start' || m.role === 'end');
  let cands: StopCandidate[] = [];
  const label = namePair(rel.tags).name ?? (rel.tags.ref ? `Route ${rel.tags.ref}` : `Route r${rel.id}`);
  const fallback = (k: number) => `${label} stop ${k + 1}`;
  if (members.length >= 4) {
    cands = members.map((m, k) => { const n = data.nodes.get(m.ref)!; return { stop: stopOf(n.id, n.tags, n.lon, n.lat, fallback(k)), at: toWorld(n.lon, n.lat) }; });
    // Stops listed in no useful order (neither with nor against the line) are put in the order the line passes them.
    const s = cands.map((c) => projectOnLine(line, c.at).s);
    const up = risingShare(s);
    if (up > 0.25 && up < 0.75 && !isLoop(line)) cands = cands.map((c, i) => ({ c, s: s[i]! })).sort((a, b) => a.s - b.s).map((x) => x.c);
  } else {
    // Few or no stops listed (often only the two terminals): they and the bus stops within reach of the line, in the
    // order the line passes them, turned to run from the first listed stop to the last when the relation says which way.
    interface Pooled { id: number; tags: Tags; lon: number; lat: number; at: XZ; s: number }
    const all = new Map<number, Pooled>();
    for (const p of pool) {
      const pr = projectOnLine(line, p.at);
      if (pr.d > STOP_SNAP_M) continue;
      const n = data.nodes.get(p.id)!;
      all.set(n.id, { id: n.id, tags: n.tags, lon: n.lon, lat: n.lat, at: p.at, s: pr.s });
    }
    for (const m of members) {
      const n = data.nodes.get(m.ref)!;
      const at = toWorld(n.lon, n.lat);
      all.set(n.id, { id: n.id, tags: n.tags, lon: n.lon, lat: n.lat, at, s: projectOnLine(line, at).s });
    }
    let ordered = [...all.values()].sort((a, b) => a.s - b.s);
    const first = members.length > 1 ? ordered.findIndex((x) => x.id === members[0]!.ref) : -1;
    const last = members.length > 1 ? ordered.findIndex((x) => x.id === members.at(-1)!.ref) : -1;
    if (first >= 0 && last >= 0 && first > last) ordered = ordered.reverse();
    cands = ordered.map((x, k) => ({ stop: stopOf(x.id, x.tags, x.lon, x.lat, fallback(k)), at: x.at }));
  }
  // The same stop mapped twice in a row (a platform and its stop position) counts once.
  const out: StopCandidate[] = [];
  for (const c of cands) {
    const last = out.at(-1);
    if (last && (last.stop.id === c.stop.id || (last.stop.name === c.stop.name && Math.hypot(last.at[0] - c.at[0], last.at[1] - c.at[1]) < 100))) continue;
    out.push(c);
  }
  return out.map((c) => c.stop);
}

/** Turn every `route=bus` / `route=trolleybus` relation of an extract into a route with a line and ordered stops. */
export function buildRoutes(data: OplData): RouteReport {
  const pool = [...data.nodes.values()].filter((n) => BUS_STOP_NODE(n.tags)).map((n) => ({ id: n.id, at: toWorld(n.lon, n.lat) }));
  const kept: WorldRouteLine[] = [];
  const dropped: RouteReport['dropped'] = [];
  for (const rel of data.relations.values()) {
    if (rel.tags.type !== 'route' || (rel.tags.route !== 'bus' && rel.tags.route !== 'trolleybus')) continue;
    const { name: mapped, nameNe } = namePair(rel.tags);
    const label = mapped ?? rel.tags.ref ?? `r${rel.id}`;
    const wayNodes = rel.members.filter((m) => m.type === 'w' && LINE_ROLES.has(m.role)).map((m) => data.ways.get(m.ref)?.nodes).filter((n): n is number[] => !!n);
    const line = chainWays(wayNodes, (n) => { const p = data.nodes.get(n); return p ? toWorld(p.lon, p.lat) : undefined; });
    if (line.length === 0) { dropped.push({ id: `r${rel.id}`, name: label, why: 'no line' }); continue; }
    const stops = routeStops(rel, data, line, pool);
    if (stops.length < 2) { dropped.push({ id: `r${rel.id}`, name: label, why: `${stops.length} stop(s)` }); continue; }
    // The line runs the way the stops do: a relation that lists its ways the other way round gets its line turned.
    const along = stops.map((st) => { const p = lonLatToLocal(st.lon, st.lat); return projectOnLine(line, [p.x, p.z]).s; });
    const oriented = risingShare(along) < 0.25 ? line.map((piece) => [...piece].reverse()).reverse() : line;
    const operator = rel.tags.operator || rel.tags.network || undefined;
    const sajha = /sajha/i.test(`${operator ?? ''} ${rel.tags.name ?? ''} ${rel.tags.network ?? ''}`);
    kept.push({
      id: `r${rel.id}`, ...(rel.tags.ref ? { ref: rel.tags.ref } : {}), name: mapped ?? (rel.tags.ref ? `Route ${rel.tags.ref}` : `Route r${rel.id}`),
      ...(nameNe ? { nameNe } : {}), ...(operator ? { operator } : {}), kind: sajha ? 'sajha' : 'local', stops, line: oriented,
    });
  }
  return { kept, dropped };
}
