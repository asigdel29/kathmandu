/** The little of osmium's OPL text that bus stops need: node tags and the member lists of route relations. */

export type Tags = Record<string, string>;
export interface OplNode { id: number; lon: number; lat: number; tags: Tags }
export interface OplRoute { id: number; tags: Tags; stops: number[] }

/** OPL writes every character it cannot keep as `%<hex code point>%` (a space is `%20%`, a comma `%2c%`). */
export function decodeOpl(s: string): string {
  return s.replace(/%([0-9a-fA-F]+)%/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

function parseTags(field: string): Tags {
  const out: Tags = {};
  for (const kv of field.split(',')) {
    const eq = kv.indexOf('=');
    if (eq > 0) out[decodeOpl(kv.slice(0, eq))] = decodeOpl(kv.slice(eq + 1));
  }
  return out;
}

/** Nodes that carry tags, and bus route relations with the node members that are stops or platforms. */
export function parseStopsOpl(text: string): { nodes: Map<number, OplNode>; routes: OplRoute[] } {
  const nodes = new Map<number, OplNode>();
  const routes: OplRoute[] = [];
  for (const line of text.split('\n')) {
    const kind = line[0];
    if (kind !== 'n' && kind !== 'r') continue;
    const fields = line.split(' ');
    const id = Number(fields[0]!.slice(1));
    let tags: Tags = {}, lon = NaN, lat = NaN, members = '';
    for (let k = 1; k < fields.length; k++) {
      const f = fields[k]!;
      if (f[0] === 'T') tags = parseTags(f.slice(1));
      else if (f[0] === 'x') lon = Number(f.slice(1));
      else if (f[0] === 'y') lat = Number(f.slice(1));
      else if (f[0] === 'M') members = f.slice(1);
    }
    if (kind === 'n') { if (Number.isFinite(lon) && Number.isFinite(lat)) nodes.set(id, { id, lon, lat, tags }); continue; }
    if (tags.route !== 'bus' && tags.route !== 'trolleybus') continue;
    const stops: number[] = [];
    for (const m of members ? members.split(',') : []) {
      if (m[0] !== 'n') continue;
      const at = m.indexOf('@');
      const role = at < 0 ? '' : decodeOpl(m.slice(at + 1));
      if (role === '' || role.startsWith('stop') || role.startsWith('platform')) stops.push(Number(m.slice(1, at < 0 ? undefined : at)));
    }
    routes.push({ id, tags, stops });
  }
  return { nodes, routes };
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
