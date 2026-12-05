/**
 * Extracts Tribhuvan International's aeroway features from the valley's OpenStreetMap extract into one small file,
 * apps/game/src/air/tia.json, in the game's local metres (x east, z = -north).
 *
 *   bun tools/tia/extract.ts [path/to/valley.geojsonl]
 *
 * The extract is `data/raw/valley.geojsonl` (see docs/contracts.md section 10). The output is derived geometry only
 * (ODbL, credited in the README and docs/credits.md), simplified to ~0.5 m and rounded to 0.1 m.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { lonLatToLocal } from '../../packages/geo/src/index.ts';

type Pt = [number, number];
const input = process.argv[2] ?? 'data/raw/valley.geojsonl';
const out = new URL('../../apps/game/src/air/tia.json', import.meta.url).pathname;
// the aerodrome fence and everything inside it
const BOX = { w: 85.349, s: 27.675, e: 85.369, n: 27.712 };

const round = (v: number) => Math.round(v * 10) / 10;
const proj = (c: number[]): Pt => { const p = lonLatToLocal(c[0]!, c[1]!); return [round(p.x), round(p.z)]; };
const inBox = (c: number[]) => c[0]! >= BOX.w && c[0]! <= BOX.e && c[1]! >= BOX.s && c[1]! <= BOX.n;

/** Douglas-Peucker. */
function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Array<boolean>(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1, bi = -1;
    const [ax, az] = pts[a]!, [bx, bz] = pts[b]!, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i]![0] - ax) * dz - (pts[i]![1] - az) * dx) / len; if (d > best) { best = d; bi = i; } }
    if (best > tol && bi > 0) { keep[bi] = true; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

interface Feature { id: string; geometry: { type: string; coordinates: unknown }; properties: Record<string, string | undefined> }
const feats: Feature[] = readFileSync(input, 'utf8').split('\n').filter((l) => l.includes('"aeroway"')).map((l) => JSON.parse(l) as Feature);
const byKind = (k: string, type: string) => feats.filter((f) => f.properties.aeroway === k && f.geometry.type === type && (f.geometry.type === 'Point' ? inBox(f.geometry.coordinates as number[]) : (f.geometry.coordinates as unknown[]).flat(f.geometry.type === 'MultiPolygon' ? 2 : 0).every((c) => inBox(c as number[]))));
const line = (f: Feature): Pt[] => simplify((f.geometry.coordinates as number[][]).map(proj), 0.5);
/** The outer ring of a (Multi)Polygon, without the repeated closing point. */
const ring = (f: Feature): Pt[] => {
  const all = ((f.geometry.coordinates as number[][][][])[0]![0]!).map(proj);
  const open = all.length > 1 && all[0]![0] === all.at(-1)![0] && all[0]![1] === all.at(-1)![1] ? all.slice(0, -1) : all;
  // Douglas-Peucker needs two distinct ends: simplify the two halves of the ring separately
  const mid = Math.floor(open.length / 2);
  const a = simplify(open.slice(0, mid + 1), 0.5), b = simplify([...open.slice(mid), open[0]!], 0.5);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
};
const num = (s: string | undefined, d: number) => { const v = parseFloat(s ?? ''); return Number.isFinite(v) ? v : d; };

const runways = byKind('runway', 'LineString');
const main = runways.find((f) => f.properties.runway !== 'displaced_threshold')!;
const data = {
  v: 1,
  source: 'OpenStreetMap contributors (ODbL), aeroway features inside the VNKT aerodrome',
  aerodrome: ring(byKind('aerodrome', 'MultiPolygon')[0]!),
  runway: { ref: main.properties.ref ?? '02/20', width: num(main.properties.width, 45), line: line(main), thresholds: runways.filter((f) => f !== main).map(line) },
  taxiways: byKind('taxiway', 'LineString').map((f) => ({ ref: f.properties.ref ?? '', width: num(f.properties.width, 23), line: line(f) })),
  aprons: byKind('apron', 'MultiPolygon').map((f) => ({ name: f.properties.name ?? '', ring: ring(f) })),
  terminals: byKind('terminal', 'MultiPolygon').map((f) => ({ name: f.properties.name ?? '', ring: ring(f), height: num(f.properties.height, 8) })),
  parking: byKind('parking_position', 'LineString').map((f) => ({ ref: f.properties.ref ?? '', line: line(f) })),
  gates: byKind('gate', 'Point').map((f) => ({ ref: f.properties.ref ?? f.properties.name ?? '', at: proj(f.geometry.coordinates as number[]) })),
  windsocks: byKind('windsock', 'Point').map((f) => proj(f.geometry.coordinates as number[])),
  towers: byKind('tower', 'MultiPolygon').map((f) => ring(f)),
  helipads: byKind('helipad', 'MultiPolygon').map((f) => ring(f)),
};
// the fence is a file of its own: the valley page asks it for every tile, the rest of the airport only when aircraft are shown
const { aerodrome, ...rest } = data;
writeFileSync(out, JSON.stringify(rest));
writeFileSync(new URL('../../apps/game/src/air/aerodrome.json', import.meta.url).pathname, JSON.stringify(aerodrome));
console.log(`wrote ${out}`);
console.log(`aerodrome ${data.aerodrome.length} pts, runway ${data.runway.line.length} pts (+${data.runway.thresholds.length} thresholds), ${data.taxiways.length} taxiways, ${data.aprons.length} aprons, ${data.terminals.length} terminals, ${data.parking.length} parking, ${data.gates.length} gates, ${data.helipads.length} helipads`);
