import { describe, expect, it } from 'vitest';
import { CACHE_SECONDS, fetchFlights, handleFlights, normalizeAdsb, normalizeOpenSky, SOURCES } from './flights.ts';

const lol = { now: 1795925535009, ac: [
  { hex: '70a9ac', type: 'adsb_icao', flight: 'BHA953  ', r: '9N-ANI', t: 'AT75', alt_baro: 13225, gs: 198.0, track: 122.7, baro_rate: 704, lat: 27.553, lon: 85.8317, seen_pos: 0.218, messages: 1696, rssi: -13.5 },
  { hex: '7823ab', flight: 'CCA437  ', t: 'A19N', alt_baro: 'ground', lat: 27.69, lon: 85.36, gs: 8 },
  { hex: 'nopos', flight: 'XXX1', alt_baro: 5000 },
] };
const fi = { now: 1795925534.001, aircraft: [{ hex: 'abc123', flight: 'YTI401', t: 'DHC6', alt_baro: 9000, lat: 27.7, lon: 85.4, gs: 140, track: 20 }] };
const sky = { time: 1795925530, states: [
  ['70a9ac', 'BHA953  ', 'Nepal', 1795925525, 1795925529, 85.83, 27.55, 4031, false, 100, 122.7, 3.5, null, 4100, null, false, 0, 1],
  ['aaaaaa', 'GRND    ', 'Nepal', 1795925520, 1795925529, 85.36, 27.69, 1338, true, 5, 200, 0, null, null, null, false, 0, 8],
  ['bbbbbb', 'NOPOS   ', 'Nepal', null, 1795925529, null, null, 1000, false, 100, 0, 0],
] };

const okJson = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const urlsOf = (fn: { calls: string[] }) => fn.calls;
function fakeFetch(plan: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const f = async (url: string) => { calls.push(url); const h = Object.entries(plan).find(([k]) => url.includes(k)); if (!h) throw new Error('no plan'); return h[1](); };
  return Object.assign(f, { calls });
}

describe('normalizeAdsb', () => {
  it('trims callsigns, keeps ground, drops extras and entries without a position', () => {
    const r = normalizeAdsb(lol)!;
    expect(r.now).toBe(1795925535009);
    expect(r.source).toBe('adsb.lol');
    expect(r.ac).toHaveLength(2);
    expect(r.ac[0]).toEqual({ hex: '70a9ac', flight: 'BHA953', r: '9N-ANI', t: 'AT75', lat: 27.553, lon: 85.8317, alt_baro: 13225, gs: 198, track: 122.7, baro_rate: 704, seen_pos: 0.218 });
    expect(r.ac[1]?.alt_baro).toBe('ground');
    expect(Object.keys(r.ac[0]!)).not.toContain('rssi');
  });
  it('reads the adsb.fi shape and turns seconds into milliseconds', () => {
    const r = normalizeAdsb(fi, 'adsb.fi')!;
    expect(r.now).toBe(1795925534001);
    expect(r.source).toBe('adsb.fi');
    expect(r.ac[0]?.flight).toBe('YTI401');
  });
  it('rejects a body without a list', () => { expect(normalizeAdsb({ msg: 'x' })).toBeUndefined(); expect(normalizeAdsb(null)).toBeUndefined(); });
  it('falls back to the computed track and the true airspeed when the feed has no ground track or ground speed', () => {
    const r = normalizeAdsb({ now: 1795925535009, ac: [{ hex: '70a9ac', flight: 'BHA254', alt_baro: 11200, tas: 229, calc_track: 48, true_heading: 47.2, lat: 27.36, lon: 85.17 }] })!;
    expect(r.ac[0]?.track).toBe(48); expect(r.ac[0]?.gs).toBe(229);
    const h = normalizeAdsb({ now: 1, ac: [{ hex: 'x1', alt_baro: 9000, true_heading: 90, lat: 27.5, lon: 85.2 }] })!;
    expect(h.ac[0]?.track).toBe(90); expect(h.ac[0]?.gs).toBeUndefined();
  });
});

describe('normalizeOpenSky', () => {
  it('converts metres, m/s and on_ground to the feeds units and drops null positions', () => {
    const r = normalizeOpenSky(sky)!;
    expect(r.source).toBe('opensky');
    expect(r.now).toBe(1795925530000);
    expect(r.ac).toHaveLength(2);
    const a = r.ac[0]!;
    expect(a.flight).toBe('BHA953');
    expect(a.alt_baro).toBe(Math.round(4031 * 3.28084));
    expect(a.gs).toBeCloseTo(194.4, 1);
    expect(a.baro_rate).toBe(Math.round(3.5 * 196.850394));
    expect(a.seen_pos).toBe(5);
    expect(r.ac[1]?.alt_baro).toBe('ground');
    expect(r.ac[1]?.category).toBe('A7');
  });
});

describe('source order', () => {
  it('uses the first source that answers', async () => {
    const f = fakeFetch({ 'api.adsb.lol': () => okJson(lol) });
    const r = await fetchFlights(f);
    expect(r?.source).toBe('adsb.lol');
    expect(urlsOf(f)).toEqual([SOURCES[0].url]);
  });
  it('falls back to adsb.fi when the first fails, then to OpenSky', async () => {
    const f1 = fakeFetch({ 'api.adsb.lol': () => new Response('x', { status: 500 }), 'opendata.adsb.fi': () => okJson(fi) });
    expect((await fetchFlights(f1))?.source).toBe('adsb.fi');
    const f2 = fakeFetch({ 'api.adsb.lol': () => { throw new Error('down'); }, 'opendata.adsb.fi': () => new Response('not json', { status: 200 }), 'opensky-network': () => okJson(sky) });
    expect((await fetchFlights(f2))?.source).toBe('opensky');
    expect(urlsOf(f2)).toHaveLength(3);
  });
  it('returns nothing when every source fails, and the handler answers 502 uncached', async () => {
    const f = fakeFetch({ 'api.adsb.lol': () => new Response('', { status: 503 }), 'opendata.adsb.fi': () => new Response('', { status: 503 }), 'opensky-network': () => new Response('', { status: 429 }) });
    expect(await fetchFlights(f)).toBeUndefined();
    const res = await handleFlights({ request: new Request('https://x.test/api/flights'), waitUntil() {} }, { fetchFn: f });
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('cache', () => {
  it('stores a miss for 10 s and serves the next call from the cache without calling upstream', async () => {
    const store = new Map<string, Response>(); const puts: Response[] = [];
    const cache = {
      async match(req: Request) { return store.get(req.url)?.clone(); },
      async put(req: Request, res: Response) { puts.push(res.clone()); store.set(req.url, res); },
    };
    const pending: Promise<unknown>[] = [];
    const ctx = { request: new Request('https://x.test/api/flights?cb=1'), waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
    const f = fakeFetch({ 'api.adsb.lol': () => okJson(lol) });
    const first = await handleFlights(ctx, { fetchFn: f, cache });
    await Promise.all(pending);
    expect(first.headers.get('X-Flights-Cache')).toBe('MISS');
    expect(first.headers.get('Cache-Control')).toBe(`public, max-age=${CACHE_SECONDS}`);
    expect(CACHE_SECONDS).toBe(10);
    expect(puts).toHaveLength(1);
    expect(puts[0]?.headers.get('Cache-Control')).toContain('max-age=10');
    const second = await handleFlights({ ...ctx, request: new Request('https://x.test/api/flights?cb=2') }, { fetchFn: f, cache });
    expect(second.headers.get('X-Flights-Cache')).toBe('HIT');
    expect(urlsOf(f)).toHaveLength(1);
    const body = (await second.json()) as { now: number; ac: unknown[] };
    expect(body.ac).toHaveLength(2);
  });
  it('bypasses the cache where there is none (dev server, tests)', async () => {
    const f = fakeFetch({ 'api.adsb.lol': () => okJson(lol) });
    const res = await handleFlights({ request: new Request('https://x.test/api/flights'), waitUntil() {} }, { fetchFn: f });
    expect(res.headers.get('X-Flights-Cache')).toBe('BYPASS');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});
