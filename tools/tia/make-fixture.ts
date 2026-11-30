/**
 * Writes apps/game/public/fixtures/flights-tia.json: a hand-placed set of aircraft around Tribhuvan International in
 * the proxy's response shape, for captures and tests (`?flights=/fixtures/flights-tia.json`). It is not a recording:
 * positions are laid out on the real stands, taxiways and runway so a frame shows every kind of plane the game draws.
 *
 *   bun tools/tia/make-fixture.ts
 */
import { writeFileSync } from 'node:fs';
import { localToLonLat } from '../../packages/geo/src/index.ts';
import tia from '../../apps/game/src/air/tia.json' with { type: 'json' };

const out = new URL('../../apps/game/public/fixtures/flights-tia.json', import.meta.url).pathname;
const FT = 3.28084;
type Pt = [number, number];
const [a, b] = [tia.runway.line[0] as Pt, tia.runway.line.at(-1) as Pt];
const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
const ux = (a[0] - b[0]) / len, uz = (a[1] - b[1]) / len;          // from the south end toward the north end (heading 22)
const along = (u: number, v = 0): Pt => [b[0] + ux * u - uz * v, b[1] + uz * u + ux * v];
const gate = (ref: string) => (tia.gates.find((g) => g.ref === ref)!.at) as Pt;
const taxiF = (tia.taxiways.find((t) => t.ref === 'F')!.line) as Pt[];
const mid = (l: Pt[]): { p: Pt; h: number } => { const i = Math.floor(l.length / 2); const p = l[i]!, q = l[i - 1]!; return { p, h: (Math.atan2(p[0] - q[0], -(p[1] - q[1])) * 180 / Math.PI + 360) % 360 }; };

interface Spec { hex: string; flight: string; r: string; t: string; at: Pt; altM?: number; gs: number; track: number; rate?: number; category?: string }
const ground = 'ground' as const;
const specs: Spec[] = [
  { hex: '70a001', flight: 'BHA801', r: '9N-AMB', t: 'AT72', at: gate('4'), gs: 0, track: 270 },
  { hex: '06a001', flight: 'QTR651', r: 'A7-BAB', t: 'A320', at: gate('5'), gs: 0, track: 270 },
  { hex: '70a002', flight: 'YTI203', r: '9N-AMG', t: 'DHC6', at: mid(taxiF).p, gs: 12, track: mid(taxiF).h },
  { hex: '70a003', flight: 'SHA307', r: '9N-ALZ', t: 'AT72', at: gate('2'), gs: 0, track: 270 },
  { hex: '801001', flight: 'IGO1423', r: 'VT-IZX', t: 'A20N', at: gate('1'), gs: 0, track: 270 },
  { hex: '896001', flight: 'FDB571', r: 'A6-FEL', t: 'B38M', at: along(1250), gs: 110, track: 22 },
  { hex: '896002', flight: 'ABY271', r: 'A6-AOA', t: 'A320', at: along(-900), altM: 1338 + 75, gs: 135, track: 22, rate: -700 },
  { hex: '70a004', flight: 'HIM204', r: '9N-ALQ', t: 'A320', at: along(380), altM: 1338 + 140, gs: 150, track: 22, rate: 1900 },
  { hex: '70a005', flight: 'FTA11', r: '9N-AMT', t: 'AS50', at: [gate('3')[0] + 60, gate('3')[1] - 20], altM: 1338 + 28, gs: 18, track: 200, category: 'A7' },
  { hex: '4bb001', flight: 'THY726', r: 'TC-JNL', t: 'A333', at: gate('3'), gs: 0, track: 270 },
];
specs.splice(specs.findIndex((s) => s.flight === 'THY726'), 1); // gate 3 is the helicopter's: the wide-body stays out of this set

const routes: Record<string, unknown> = {
  BHA801: { airline: 'Buddha Air', from: { iata: 'KTM', city: 'Kathmandu' }, to: { iata: 'PKR', city: 'Pokhara' } },
  QTR651: { airline: 'Qatar Airways', from: { iata: 'KTM', city: 'Kathmandu' }, to: { iata: 'DOH', city: 'Doha' } },
  YTI203: { airline: 'Yeti Airlines', from: { iata: 'BHR', city: 'Bharatpur' }, to: { iata: 'KTM', city: 'Kathmandu' } },
  SHA307: { airline: 'Shree Airlines', from: { iata: 'KTM', city: 'Kathmandu' }, to: { iata: 'BIR', city: 'Biratnagar' } },
  IGO1423: { airline: 'IndiGo', from: { iata: 'DEL', city: 'Delhi' }, to: { iata: 'KTM', city: 'Kathmandu' } },
  FDB571: { airline: 'flydubai', from: { iata: 'KTM', city: 'Kathmandu' }, to: { iata: 'DXB', city: 'Dubai' } },
  ABY271: { airline: 'Air Arabia', from: { iata: 'SHJ', city: 'Sharjah' }, to: { iata: 'KTM', city: 'Kathmandu' } },
  HIM204: { airline: 'Himalaya Airlines', from: { iata: 'KTM', city: 'Kathmandu' }, to: { iata: 'KUL', city: 'Kuala Lumpur' } },
};

const ac = specs.map((s) => {
  const { lon, lat } = localToLonLat(s.at[0], s.at[1]);
  const r = (v: number, d = 6) => Math.round(v * 10 ** d) / 10 ** d;
  return {
    hex: s.hex, flight: s.flight, r: s.r, t: s.t, lat: r(lat), lon: r(lon),
    alt_baro: s.altM === undefined ? ground : Math.round(s.altM * FT), gs: s.gs, track: s.track,
    baro_rate: s.rate ?? 0, seen_pos: 0.4, ...(s.category ? { category: s.category } : {}),
  };
});
writeFileSync(out, `${JSON.stringify({ fixture: true, note: 'Hand-placed aircraft for captures and tests; not a recording.', now: 1795925535000, ac, routes, source: 'adsb.lol' }, null, 1)}\n`);
console.log(`wrote ${out}: ${ac.length} aircraft`);
