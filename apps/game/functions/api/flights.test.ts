import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FRESH_MS, handleFlights, LAST_GOOD_MS, normalizeAdsb, REST_MS, SOURCE_TIMEOUT_MS, SOURCES } from './flights.ts';

const lol = { now: 1795925535009, ac: [
  { hex: '70a9ac', type: 'adsb_icao', flight: 'BHA953  ', r: '9N-ANI', t: 'AT75', alt_baro: 13225, gs: 198.0, track: 122.7, baro_rate: 704, lat: 27.553, lon: 85.8317, seen_pos: 0.218, messages: 1696, rssi: -13.5 },
  { hex: '7823ab', flight: 'CCA437  ', t: 'A19N', alt_baro: 'ground', lat: 27.69, lon: 85.36, gs: 8 },
  { hex: 'nopos', flight: 'XXX1', alt_baro: 5000 },
] };
const fi = { now: 1795925534.001, aircraft: [{ hex: 'abc123', flight: 'YTI401', t: 'DHC6', alt_baro: 9000, lat: 27.7, lon: 85.4, gs: 140, track: 20 }] };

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

/** What the fake source does with a request. */
type Act = (req: IncomingMessage, res: ServerResponse) => void;
const gives = (body: unknown): Act => (_, res) => { res.end(JSON.stringify(body)); };
const refuses = (status: number, retryAfter?: string): Act => (_, res) => { res.writeHead(status, retryAfter ? { 'Retry-After': retryAfter } : {}); res.end(); };
const never: Act = () => {};
/** Sends its headers and then nothing more. */
const stalls: Act = (_, res) => { res.writeHead(200); res.write('{"now":'); };

describe('the function, against sources on this machine', () => {
  const act: Record<string, Act> = {};
  let asked: string[] = [], lines: string[] = [], now = 0, port = 0;
  /** The platform's cache: an entry is gone when its own max-age is over. */
  let store = new Map<string, { res: Response; until: number }>();
  const server = createServer((req, res) => { const name = req.url!.slice(1); asked.push(name); act[name]!(req, res); });
  beforeAll(async () => { await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); }); port = (server.address() as AddressInfo).port; });
  afterAll(() => { server.closeAllConnections(); server.close(); });
  beforeEach(() => { asked = []; lines = []; now = 1_796_000_000_000; store = new Map(); });

  /** One request of a player, as a separate run of the function: only the platform's cache is shared. */
  const ask = async (timeoutMs = SOURCE_TIMEOUT_MS) => {
    const jobs: Promise<unknown>[] = [];
    const res = await handleFlights(
      { request: new Request('https://x.test/api/flights?cb=1', { headers: { 'CF-Connecting-IP': '203.0.113.9' } }), waitUntil: (p) => { jobs.push(p); } },
      {
        fetchFn: (url, init) => fetch(`http://127.0.0.1:${port}/${SOURCES.find((s) => s.url === url)!.name}`, init),
        cache: { match: async (k) => { const e = store.get(k.url); return e && now < e.until ? e.res.clone() : undefined; },
          put: async (k, r) => { store.set(k.url, { res: r, until: now + Number(/max-age=(\d+)/.exec(r.headers.get('Cache-Control')!)![1]) * 1000 }); } },
        log: (l) => { lines.push(l); }, clock: () => now, timeoutMs,
      },
    );
    await Promise.all(jobs);
    return { status: res.status, headers: res.headers, body: await res.json() as { source?: string; age?: number; ac?: unknown[] } };
  };

  it('uses the first source that answers, and shares its answer for 30 s', async () => {
    act['adsb.lol'] = gives(lol);
    const first = await ask();
    expect(first.body).toMatchObject({ source: 'adsb.lol', age: 0 });
    expect(first.body.ac).toHaveLength(2);
    expect(first.headers.get('X-Flights-Cache')).toBe('MISS');
    now += FRESH_MS - 1000;
    const second = await ask();
    expect(second.body).toMatchObject({ source: 'adsb.lol', age: 29 });
    expect(second.headers.get('X-Flights-Cache')).toBe('HIT');
    expect(asked).toEqual(['adsb.lol']);
    now += 1000;
    expect((await ask()).body.age).toBe(0); // the new answer, not the kept one
    expect(asked).toEqual(['adsb.lol', 'adsb.lol']);
  });

  it('lets no browser and no edge keep an answer, for its age is right only once', async () => {
    act['adsb.lol'] = gives(lol);
    expect((await ask()).headers.get('Cache-Control')).toBe('no-store');
  });

  it('goes on to adsb.fi, and leaves the source that refused alone for 60 s', async () => {
    act['adsb.lol'] = refuses(429); act['adsb.fi'] = gives(fi);
    expect((await ask()).body.source).toBe('adsb.fi');
    now += FRESH_MS;
    await ask();
    expect(asked).toEqual(['adsb.lol', 'adsb.fi', 'adsb.fi']);
    now += REST_MS - FRESH_MS;
    await ask();
    expect(asked.slice(3)).toEqual(['adsb.lol', 'adsb.fi']);
  });

  it('waits as long as a refusal says, in seconds or as a date, and a day at most', async () => {
    act['adsb.fi'] = refuses(503);
    for (const [say, wait] of [['600', 600_000], [new Date(now + 900_000).toUTCString(), 900_000], ['9999999', 86_400_000], ['5', REST_MS]] as const) {
      store.clear(); asked = []; act['adsb.lol'] = refuses(429, say);
      const t0 = now;
      await ask();
      now = t0 + wait - 1000; await ask();
      expect(asked.filter((n) => n === 'adsb.lol'), say).toHaveLength(1);
      now = t0 + wait; await ask();
      expect(asked.filter((n) => n === 'adsb.lol'), say).toHaveLength(2);
      now = t0;
    }
  });

  it('keeps a failure: the players of the next minute get their answer with no source asked', async () => {
    act['adsb.lol'] = refuses(429); act['adsb.fi'] = refuses(500);
    expect((await ask()).status).toBe(502);
    now += REST_MS - 1000;
    for (let i = 0; i < 5; i++) expect((await ask()).status).toBe(502);
    expect(asked).toEqual(['adsb.lol', 'adsb.fi']);
  });

  it('serves the last good answer with its age while no source answers, until it is 90 s old', async () => {
    act['adsb.lol'] = gives(lol); act['adsb.fi'] = refuses(429);
    await ask();
    act['adsb.lol'] = refuses(429);
    now += 40_000;
    expect(await ask()).toMatchObject({ status: 200, body: { source: 'adsb.lol', age: 40 } });
    now += LAST_GOOD_MS - 40_000;
    expect(await ask()).toMatchObject({ status: 200, body: { age: 90 } });
    now += 1000;
    expect((await ask()).status).toBe(502);
  });

  it('keeps the answer of another player when its own request is refused at the same moment', async () => {
    let n = 0;
    act['adsb.lol'] = refuses(429, '3600');
    act['adsb.fi'] = (req, res) => { if (n++) setTimeout(() => refuses(429)(req, res), 100); else gives(fi)(req, res); };
    const both = await Promise.all([ask(), ask()]);
    expect(asked).toHaveLength(4); // neither saw the record of the other before it asked
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    now += 40_000;
    expect(await ask()).toMatchObject({ status: 200, body: { source: 'adsb.fi', age: 40 } });
    expect(asked).toHaveLength(4); // both rests are in the record
  });

  it('keeps the rest that another request wrote when its own answer comes later', async () => {
    let n = 0;
    act['adsb.lol'] = (req, res) => { if (n++) refuses(429, '3600')(req, res); else setTimeout(() => gives(lol)(req, res), 100); };
    act['adsb.fi'] = refuses(503);
    await Promise.all([ask(), ask()]);
    now += FRESH_MS;
    expect(await ask()).toMatchObject({ status: 200, body: { source: 'adsb.lol', age: 30 } });
    expect(asked).toEqual(['adsb.lol', 'adsb.lol', 'adsb.fi']);
  });

  it('gives the age to a tenth of a second', async () => {
    act['adsb.lol'] = gives(lol);
    await ask();
    now += 4260;
    expect((await ask()).body.age).toBe(4.3);
  });

  it('gives a source that never answers, or stops in the middle, its time and no more', async () => {
    act['adsb.lol'] = never; act['adsb.fi'] = stalls;
    const t0 = performance.now();
    expect((await ask(60)).status).toBe(502);
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(lines).toEqual(['flights: adsb.lol no answer in 60 ms, left alone for 60 s', 'flights: adsb.fi no answer in 60 ms, left alone for 60 s']);
    expect(SOURCE_TIMEOUT_MS * SOURCES.length).toBeLessThan(6000);
  });

  it('takes an empty sky as an answer, and an empty body as a failure', async () => {
    act['adsb.lol'] = (_, res) => { res.end(); }; act['adsb.fi'] = gives({ now: 1, aircraft: [] });
    expect(await ask()).toMatchObject({ status: 200, body: { source: 'adsb.fi', ac: [] } });
    expect(lines).toEqual(['flights: adsb.lol bad body, left alone for 60 s']);
  });

  it('logs which source failed and why, and nothing about the player', async () => {
    act['adsb.lol'] = refuses(429, '600'); act['adsb.fi'] = (req) => { req.socket.destroy(); };
    await ask();
    expect(lines).toEqual(['flights: adsb.lol status 429, left alone for 600 s', 'flights: adsb.fi network error, left alone for 60 s']);
    expect(JSON.stringify([...lines, ...await Promise.all([...store.values()].map((e) => e.res.clone().text()))])).not.toContain('203.0.113.9');
  });

  it('asks no source whose terms forbid a live game', () => {
    expect(SOURCES.map((s) => new URL(s.url).hostname)).toEqual(['api.adsb.lol', 'opendata.adsb.fi']);
  });
});
