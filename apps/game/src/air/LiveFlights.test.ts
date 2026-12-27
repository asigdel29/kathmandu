import { lonLatToLocal } from '@ktm/geo';
import { describe, expect, it } from 'vitest';
import { KT_MS } from './deadReckoning.ts';
import { BACKOFF_MAX_MS, LiveFlights, parseRoute } from './LiveFlights.ts';
import type { FeedAircraft, FlightsResponse } from './types.ts';

const feed = (a: Partial<FeedAircraft> & { hex: string }): FeedAircraft => ({ flight: '', lat: 27.6, lon: 85.3, alt_baro: 6000, gs: 150, track: 22, baro_rate: -700, seen_pos: 0, ...a });
const resp = (...ac: FeedAircraft[]): FlightsResponse => ({ now: 0, ac, source: 'adsb.lol' });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const routeBody = { response: { flightroute: { airline: { name: 'Buddha Air' }, origin: { iata_code: 'KTM', municipality: 'Kathmandu' }, destination: { iata_code: 'BDP', municipality: 'Bhadrapur' } } } };

/** A fake fetch: feed polls go to `flights`, route lookups to `route`; both record the calls. */
function rig(opts: { flights?: () => Response | Promise<Response>; route?: (cs: string) => Response | Promise<Response> } = {}) {
  const polls: number[] = []; const lookups: string[] = []; let inFlightRoutes = 0, maxRoutes = 0;
  const fetchFn = (async (input: string) => {
    const url = String(input);
    if (url.includes('/api/flights')) { polls.push(1); return (opts.flights ?? (() => json(resp(feed({ hex: 'aaa111' })))))(); }
    const cs = url.split('/').pop() ?? ''; lookups.push(cs); inFlightRoutes++; maxRoutes = Math.max(maxRoutes, inFlightRoutes);
    try { await Promise.resolve(); await Promise.resolve(); return await (opts.route ?? (() => json(routeBody)))(cs); } finally { inFlightRoutes--; }
  }) as unknown as typeof fetch;
  return { fetchFn, polls, lookups, maxRoutes: () => maxRoutes };
}

describe('cadence', () => {
  it('active: the second poll waits 20 s from the start of the first', async () => {
    const r = rig(); const lf = new LiveFlights({ fetchFn: r.fetchFn }); lf.start(0);
    lf.tick(0); await lf.settled(); expect(r.polls).toHaveLength(1);
    lf.tick(19_999); await lf.settled(); expect(r.polls).toHaveLength(1);
    lf.tick(20_000); await lf.settled(); expect(r.polls).toHaveLength(2);
    expect(lf.health(20_000).mode).toBe('active');
  });
  it('following: 8 s; idle: 45 s', async () => {
    const r = rig(); const lf = new LiveFlights({ fetchFn: r.fetchFn }); lf.start(0); lf.follow('aaa111');
    lf.tick(0); await lf.settled(); lf.tick(7999); await lf.settled(); expect(r.polls).toHaveLength(1);
    lf.tick(8000); await lf.settled(); expect(r.polls).toHaveLength(2);
    expect(lf.health(8000).mode).toBe('following');
    const r2 = rig(); const idle = new LiveFlights({ fetchFn: r2.fetchFn }); idle.start(0); idle.setIdle(true);
    idle.tick(0); await idle.settled(); idle.tick(44_999); await idle.settled(); expect(r2.polls).toHaveLength(1);
    idle.tick(45_000); await idle.settled(); expect(r2.polls).toHaveLength(2);
    expect(idle.health(45_000).mode).toBe('idle');
  });
  it('never has two polls in flight', async () => {
    let release: (r: Response) => void = () => {};
    const r = rig({ flights: () => new Promise<Response>((res) => { release = res; }) });
    const lf = new LiveFlights({ fetchFn: r.fetchFn }); lf.start(0);
    for (let t = 0; t < 100_000; t += 1000) lf.tick(t);
    expect(r.polls).toHaveLength(1);
    release(json(resp()));
    await lf.settled();
  });
});

describe('back-off', () => {
  it('doubles per failure up to 120 s and resets on success', async () => {
    let fail = true;
    const r = rig({ flights: () => (fail ? new Response('', { status: 503 }) : json(resp(feed({ hex: 'aaa111' })))) });
    const lf = new LiveFlights({ fetchFn: r.fetchFn }); lf.start(0);
    let now = 0; const waits: number[] = [];
    for (let i = 0; i < 5; i++) {
      lf.tick(now); await lf.settled();
      const wait = lf.health(now).nextPollInMs; waits.push(wait); now += wait;
    }
    expect(waits).toEqual([40_000, 80_000, 120_000, 120_000, 120_000]);
    expect(BACKOFF_MAX_MS).toBe(120_000);
    expect(lf.health(now).failures).toBe(5);
    expect(lf.health(now).ok).toBe(false);
    fail = false;
    lf.tick(now); await lf.settled();
    const h = lf.health(now);
    expect(h.failures).toBe(0); expect(h.ok).toBe(true); expect(h.nextPollInMs).toBe(20_000);
    expect(lf.aircraft(now)).toHaveLength(1);
  });
  it('a rejected fetch and a malformed body both count as failures', async () => {
    const lf = new LiveFlights({ fetchFn: (async (u: string) => { if (String(u).includes('flights')) throw new Error('offline'); return json({}); }) as unknown as typeof fetch }); lf.start(0);
    lf.tick(0); await lf.settled(); expect(lf.health(0).failures).toBe(1);
    const lf2 = new LiveFlights({ fetchFn: (async () => json({ nothing: true })) as unknown as typeof fetch }); lf2.start(0);
    lf2.tick(0); await lf2.settled(); expect(lf2.health(0).failures).toBe(1);
  });
});

describe('store', () => {
  it('dead-reckons between fixes and drops an aircraft after maxAge', async () => {
    const lf = new LiveFlights({ fetchFn: rig().fetchFn, maxAgeMs: 60_000 }); lf.start(0);
    lf.ingest(resp(feed({ hex: 'aaa111', track: 90, gs: 200, baro_rate: 0, alt_baro: 10000 })), 0);
    const p0 = lonLatToLocal(85.3, 27.6);
    const a = lf.aircraft(10_000)[0]!;
    expect(a.x - p0.x).toBeCloseTo(200 * KT_MS * 10, 0);
    expect(a.z).toBeCloseTo(p0.z, 3);
    expect(a.altM).toBeCloseTo(3048, 3);
    expect(a.cls).toBe('airliner');
    lf.tick(61_000);
    expect(lf.aircraft(61_000)).toHaveLength(0);
  });
  it('puts a plane from an older answer where it is now, and drops it 90 s after its last fix', () => {
    const lf = new LiveFlights({ fetchFn: rig().fetchFn, poll: false }); lf.start(0);
    lf.ingest({ ...resp(feed({ hex: 'aaa111', track: 90, gs: 200, seen_pos: 10 })), age: 40 }, 0);
    expect(lf.aircraft(0)[0]!.x - lonLatToLocal(85.3, 27.6).x).toBeCloseTo(200 * KT_MS * 50, 0);
    expect(lf.aircraft(40_000)).toHaveLength(1);
    expect(lf.aircraft(41_000)).toHaveLength(0);
    lf.ingest({ ...resp(feed({ hex: 'bbb222', seen_pos: 10 })), age: 81 }, 0);
    expect(lf.aircraft(0).map((a) => a.hex)).toEqual(['aaa111']);
  });
  it('classifies, scales and calls the phase from the feed', () => {
    const lf = new LiveFlights({ fetchFn: rig().fetchFn }); lf.start(0);
    lf.ingest(resp(feed({ hex: 'b1', t: 'AT75', flight: 'BHA953' }), feed({ hex: 'b2', t: 'B407', category: 'A7' }), feed({ hex: 'b3', t: 'A320', alt_baro: 'ground' })), 0);
    const by = Object.fromEntries(lf.aircraft(0).map((a) => [a.hex, a]));
    expect(by.b1?.cls).toBe('turboprop'); expect(by.b1?.wingspanM).toBe(27.1); expect(by.b1?.phase).toBe('arriving');
    expect(by.b2?.cls).toBe('helicopter'); expect(by.b2?.wingspanM).toBe(10.7);
    expect(by.b3?.onGround).toBe(true); expect(by.b3?.phase).toBe('ground');
  });
  it('blends a second fix: the position is continuous at the push', () => {
    const lf = new LiveFlights({ fetchFn: rig().fetchFn }); lf.start(0);
    lf.ingest(resp(feed({ hex: 'aaa111', track: 90, gs: 200 })), 0);
    const before = lf.aircraft(5000)[0]!;
    lf.ingest(resp(feed({ hex: 'aaa111', track: 90, gs: 200, lon: 85.31 })), 5000);
    const after = lf.aircraft(5000)[0]!;
    expect(after.x).toBeCloseTo(before.x, 6);
    const later = lf.aircraft(9000)[0]!; const pure = lonLatToLocal(85.31, 27.6).x + 200 * KT_MS * 4;
    expect(later.x).toBeCloseTo(pure, 3);
  });
  it('snapGround applies to aircraft on the ground only', () => {
    const lf = new LiveFlights({ fetchFn: rig().fetchFn, snapGround: (x, z) => ({ x: x + 1000, z, headingDeg: 45 }) }); lf.start(0);
    lf.ingest(resp(feed({ hex: 'g1', alt_baro: 'ground', gs: 0 }), feed({ hex: 'f1', gs: 0 })), 0);
    const by = Object.fromEntries(lf.aircraft(0).map((a) => [a.hex, a]));
    const p = lonLatToLocal(85.3, 27.6);
    expect(by.g1?.x).toBeCloseTo(p.x + 1000, 3); expect(by.g1?.headingDeg).toBe(45);
    expect(by.f1?.x).toBeCloseTo(p.x, 3);
  });
  it('stop() returns nothing and polls nothing', async () => {
    const r = rig(); const lf = new LiveFlights({ fetchFn: r.fetchFn }); lf.start(0);
    lf.ingest(resp(feed({ hex: 'aaa111' })), 0); lf.stop();
    lf.tick(100_000); await lf.settled();
    expect(lf.aircraft(100_000)).toEqual([]); expect(r.polls).toHaveLength(0); expect(lf.health(0).mode).toBe('stopped');
  });
});

describe('routes', () => {
  const many = (n: number) => resp(...Array.from({ length: n }, (_, i) => feed({ hex: `h${i}`, flight: `BHA${900 + i}` })));
  it('at most 2 lookups in flight, one new request per tick, and a cached callsign is not asked twice', async () => {
    const r = rig(); const lf = new LiveFlights({ fetchFn: r.fetchFn }); lf.start(0);
    lf.ingest(many(5), 0);
    lf.tick(0); expect(r.lookups).toHaveLength(1);       // one started this tick (the poll is the other fetch)
    lf.tick(1); expect(r.lookups).toHaveLength(2);
    lf.tick(2); expect(r.lookups).toHaveLength(2);       // two in flight: no third yet
    await lf.settled();
    for (let t = 3; t < 10; t++) { lf.tick(t); await lf.settled(); }
    expect(r.lookups.sort()).toEqual(['BHA900', 'BHA901', 'BHA902', 'BHA903', 'BHA904']);
    expect(r.maxRoutes()).toBeLessThanOrEqual(2);
    lf.ingest(many(5), 100);
    for (let t = 100; t < 110; t++) { lf.tick(t); await lf.settled(); }
    expect(r.lookups).toHaveLength(5);
    const a = lf.aircraft(110).find((x) => x.callsign === 'BHA900')!;
    expect(a.route).toEqual({ airline: 'Buddha Air', from: { iata: 'KTM', city: 'Kathmandu' }, to: { iata: 'BDP', city: 'Bhadrapur' } });
  });
  it('an unknown callsign is cached as a miss for 30 minutes', async () => {
    const r = rig({ route: () => json({ response: 'unknown callsign' }, 404) }); const lf = new LiveFlights({ fetchFn: r.fetchFn }); lf.start(0);
    lf.ingest(resp(feed({ hex: 'x', flight: 'ZZZ1' })), 0);
    lf.tick(0); await lf.settled();
    lf.ingest(resp(feed({ hex: 'x', flight: 'ZZZ1' })), 60_000); lf.tick(60_000); await lf.settled();
    expect(r.lookups).toEqual(['ZZZ1']);
    expect(lf.aircraft(60_000)[0]?.route).toBeUndefined();
    lf.ingest(resp(feed({ hex: 'x', flight: 'ZZZ1' })), 31 * 60_000); lf.tick(31 * 60_000); await lf.settled();
    expect(r.lookups).toEqual(['ZZZ1', 'ZZZ1']);
  });
  it('parseRoute reads the adsbdb shape and rejects the unknown-callsign string', () => {
    expect(parseRoute(routeBody)?.from?.iata).toBe('KTM');
    expect(parseRoute({ response: 'unknown callsign' })).toBeNull();
    expect(parseRoute(null)).toBeNull();
  });
});
