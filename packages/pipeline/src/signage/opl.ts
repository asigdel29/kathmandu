/**
 * Bus stops and their route numbers, read from the same OPL text and the same parser (`../transit/opl.ts`) that the
 * Drive activities' routes and places use: one reader for the extract, two views of it.
 */
import { parseOpl, type OplNode, type Tags } from '../transit/opl.ts';

export type { OplNode, Tags };
export interface OplRoute { id: number; tags: Tags; stops: number[] }

/** Nodes, and bus route relations with the node members that are stops or platforms (an empty role counts as a stop). */
export function parseStopsOpl(text: string): { nodes: Map<number, OplNode>; routes: OplRoute[] } {
  const data = parseOpl(text);
  const routes: OplRoute[] = [];
  for (const rel of data.relations.values()) {
    if (rel.tags.route !== 'bus' && rel.tags.route !== 'trolleybus') continue;
    const stops = rel.members
      .filter((m) => m.type === 'n' && (m.role === '' || m.role.startsWith('stop') || m.role.startsWith('platform')))
      .map((m) => m.ref);
    routes.push({ id: rel.id, tags: rel.tags, stops });
  }
  return { nodes: data.nodes, routes };
}

/** A route number a printed disc can hold: 1 to 4 letters or digits ("22", "07", "5A"). Names such as "RingRoad" are not numbers. */
export function routeNumber(ref: string | undefined): string | undefined {
  const r = ref?.trim();
  return r && /^[0-9A-Za-z]{1,4}$/.test(r) && /[0-9]/.test(r) ? r : undefined;
}

/** For every stop node: the route numbers of the bus routes that call at it, sorted (numbers first, ascending). */
export function refsByStop(routes: OplRoute[]): Map<number, string[]> {
  const out = new Map<number, Set<string>>();
  for (const r of routes) {
    const ref = routeNumber(r.tags.ref);
    if (!ref) continue;
    for (const n of r.stops) { let s = out.get(n); if (!s) out.set(n, (s = new Set())); s.add(ref); }
  }
  return new Map([...out].map(([k, v]) => [k, sortRefs(v)]));
}

const byValue = (a: string, b: string): number => (parseInt(a, 10) || 1e9) - (parseInt(b, 10) || 1e9) || a.localeCompare(b);
export const sortRefs = (v: Iterable<string>): string[] => [...v].sort(byValue);

/**
 * The route numbers that call at a bus stop: the stop's own memberships, plus those of route members (stop positions,
 * platforms) mapped within `reachM` of it. Many routes list the stop's position on the road, not the sign beside it.
 */
export function makeRefsAt(routes: OplRoute[], nodes: ReadonlyMap<number, OplNode>, reachM = 30): (id: number, lon: number, lat: number) => string[] {
  const own = refsByStop(routes);
  const CELL = 0.0006; // degrees, about 65 m
  const grid = new Map<string, { lon: number; lat: number; refs: string[] }[]>();
  for (const [n, refs] of own) {
    const p = nodes.get(n); if (!p) continue;
    const k = `${Math.floor(p.lon / CELL)}:${Math.floor(p.lat / CELL)}`;
    const cell = grid.get(k); if (cell) cell.push({ lon: p.lon, lat: p.lat, refs }); else grid.set(k, [{ lon: p.lon, lat: p.lat, refs }]);
  }
  const mPerLon = 111_320 * Math.cos((27.7 * Math.PI) / 180), mPerLat = 110_574;
  return (id, lon, lat) => {
    const set = new Set<string>(own.get(id) ?? []);
    const cx = Math.floor(lon / CELL), cy = Math.floor(lat / CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const m of grid.get(`${cx + dx}:${cy + dy}`) ?? []) {
        if (Math.hypot((m.lon - lon) * mPerLon, (m.lat - lat) * mPerLat) <= reachM) for (const r of m.refs) set.add(r);
      }
    }
    return sortRefs(set);
  };
}
