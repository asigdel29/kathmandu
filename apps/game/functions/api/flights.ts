/**
 * Cloudflare Pages Function: GET /api/flights
 *
 * One JSON feed of the aircraft around Tribhuvan International, from the first public ADS-B source that answers (adsb.lol,
 * then adsb.fi), normalised to one shape. What it knows is kept in the platform's cache, so that the players of a data
 * centre share one request, and a source that refuses is left alone for a while. See docs/flights.md.
 */
import type { FeedAircraft, FlightsResponse } from '../../src/air/types.ts';

type FetchFn = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;
interface CacheLike { match(req: Request): Promise<Response | undefined>; put(req: Request, res: Response): Promise<void> }
interface Ctx { request: Request; waitUntil(p: Promise<unknown>): void }

/** A good answer is used this long before a source is asked again: the game carries each plane forward from its last fix. */
export const FRESH_MS = 30_000;
/**
 * The last good answer is served up to this age when no source answers. The game drops a plane 90 s after its last fix (LiveFlights.ts):
 * in that time an airliner flies about 12 km, and a straight line no longer says where it is.
 */
export const LAST_GOOD_MS = 90_000;
/** A source that failed is not asked again for this long, or for as long as its Retry-After says, up to a day. */
export const REST_MS = 60_000;
const REST_MAX_MS = 86_400_000;
/** Each source has this long to answer, body included: two that never answer cost 4 s. */
export const SOURCE_TIMEOUT_MS = 2000;
const LAT = 27.6966, LON = 85.3591, DIST_NM = 45;

/** The sources, in the order in which they are asked. To stop the use of one, take its line out. */
export const SOURCES = [
  { name: 'adsb.lol', url: `https://api.adsb.lol/v2/point/${LAT}/${LON}/${DIST_NM}` },
  { name: 'adsb.fi', url: `https://opendata.adsb.fi/api/v3/lat/${LAT}/lon/${LON}/dist/${DIST_NM}` },
] as const;
type SourceName = (typeof SOURCES)[number]['name'];

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown): number | undefined => (isNum(v) ? v : undefined);
const rec = (v: unknown): Record<string, unknown> | undefined => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** Epoch seconds or milliseconds to milliseconds (anything under 1e11 is seconds). */
function toMs(v: unknown, fallback: number): number {
  if (!isNum(v)) return fallback;
  return Math.round(v < 1e11 ? v * 1000 : v);
}

function pick(a: Record<string, unknown>): FeedAircraft | undefined {
  const lat = num(a.lat), lon = num(a.lon);
  if (lat === undefined || lon === undefined || typeof a.hex !== 'string') return undefined;
  const out: FeedAircraft = {
    hex: a.hex, flight: typeof a.flight === 'string' ? a.flight.trim() : '', lat, lon,
    alt_baro: a.alt_baro === 'ground' ? 'ground' : (num(a.alt_baro) ?? 'ground'),
  };
  if (typeof a.r === 'string') out.r = a.r;
  if (typeof a.t === 'string') out.t = a.t;
  // a feed without a ground track or ground speed (an aircraft only just seen) still has a computed track, a heading
  // and a true airspeed: close enough to carry the plane between fixes
  const gs = num(a.gs) ?? num(a.tas); if (gs !== undefined) out.gs = gs;
  const track = num(a.track) ?? num(a.calc_track) ?? num(a.true_heading); if (track !== undefined) out.track = track;
  const rate = num(a.baro_rate); if (rate !== undefined) out.baro_rate = rate;
  const seen = num(a.seen_pos); if (seen !== undefined) out.seen_pos = seen;
  if (typeof a.category === 'string') out.category = a.category;
  return out;
}

/** The adsb.lol and adsb.fi shape: `ac` (or `aircraft`) with `now` in ms, or in seconds in the older adsb.fi form. */
export function normalizeAdsb(json: unknown, source: SourceName = 'adsb.lol', nowMs = Date.now()): FlightsResponse | undefined {
  const j = rec(json);
  const list = j && (Array.isArray(j.ac) ? j.ac : Array.isArray(j.aircraft) ? j.aircraft : undefined);
  if (!j || !list) return undefined;
  const ac: FeedAircraft[] = [];
  for (const item of list) { const r = rec(item); const p = r && pick(r); if (p) ac.push(p); }
  return { now: toMs(j.now, nowMs), ac, source };
}

/** What is kept between requests: the last good answer with the time it came, and until when each failed source is left alone. */
interface Feed { good?: { at: number; data: FlightsResponse }; rest: Partial<Record<SourceName, number>> }

/** The wait that a refusal asks for, ms (a number of seconds or a date); 0 with none. */
function retryAfterMs(res: Response, nowMs: number): number {
  const v = res.headers.get('Retry-After');
  if (!v) return 0;
  const ms = Number.isFinite(Number(v)) ? Number(v) * 1000 : Date.parse(v) - nowMs;
  return Number.isFinite(ms) ? ms : 0;
}

/** Ask the sources that are not at rest, in order, until one gives a valid body. One that fails is logged (its name and why, nothing about the player) and put to rest. */
export async function askSources(feed: Feed, fetchFn: FetchFn, log: (line: string) => void, clock: () => number, timeoutMs = SOURCE_TIMEOUT_MS): Promise<void> {
  for (const { name, url } of SOURCES) {
    if ((feed.rest[name] ?? 0) > clock()) continue;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let why = 'network error', wait = 0;
    try {
      const res = await fetchFn(url, { signal: ctl.signal });
      if (res.ok) {
        why = 'bad body';
        const data = normalizeAdsb(await res.json(), name, clock());
        if (data) { feed.good = { at: clock(), data }; return; }
      } else { why = `status ${res.status}`; wait = retryAfterMs(res, clock()); }
    } catch { if (ctl.signal.aborted) why = `no answer in ${timeoutMs} ms`; } finally { clearTimeout(timer); }
    wait = Math.min(REST_MAX_MS, Math.max(REST_MS, wait));
    feed.rest[name] = clock() + wait;
    log(`flights: ${name} ${why}, left alone for ${Math.round(wait / 1000)} s`);
  }
}

/** Take over what other requests wrote to the record while this one waited for a source: the newer answer, and the longer rest of each source. */
function takeOver(feed: Feed, other: Feed): void {
  if (other.good && other.good.at > (feed.good?.at ?? 0)) feed.good = other.good;
  for (const { name } of SOURCES) feed.rest[name] = Math.max(feed.rest[name] ?? 0, other.rest[name] ?? 0);
}

export interface FlightsDeps { fetchFn: FetchFn; cache: CacheLike; log: (line: string) => void; clock?: () => number; timeoutMs?: number }

/** The handler with its dependencies passed in, so tests need neither network nor the Workers runtime. */
export async function handleFlights(ctx: Ctx, { fetchFn, cache, log, clock = Date.now, timeoutMs }: FlightsDeps): Promise<Response> {
  const key = new Request(new URL('/api/flights/kept', ctx.request.url).toString());
  const read = async (): Promise<Feed> => { const kept = await cache.match(key); return kept ? await kept.json() as Feed : { rest: {} }; };
  const feed = await read();
  const age = () => (feed.good ? clock() - feed.good.at : Infinity);
  // ponytail: requests that arrive while a source is being asked ask it too; a lock across requests needs a paid store
  const ask = age() >= FRESH_MS && SOURCES.some(({ name }) => (feed.rest[name] ?? 0) <= clock());
  if (ask) {
    await askSources(feed, fetchFn, log, clock, timeoutMs);
    takeOver(feed, await read()); // a write between this read and the next line is still lost: the cache has no lock
    ctx.waitUntil(cache.put(key, new Response(JSON.stringify(feed), { headers: { 'Cache-Control': `public, max-age=${REST_MAX_MS / 1000}` } })));
  }
  const ok = age() <= LAST_GOOD_MS;
  // the age is right only now: no browser and no edge may keep this answer
  return new Response(JSON.stringify(ok ? { ...feed.good!.data, age: Math.round(age() / 100) / 10 } : { error: 'feeds unavailable' }), {
    status: ok ? 200 : 502,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'X-Flights-Cache': ask ? 'MISS' : 'HIT' },
  });
}

/** Stands in for the platform's cache where there is none (the dev server): a local run does not ask the sources at each poll either. */
let local: Response | undefined;
const memory: CacheLike = { match: async () => local?.clone(), put: async (_key, res) => { local = res; } };

export const onRequestGet = (ctx: Ctx): Promise<Response> => {
  const g = globalThis as unknown as { caches?: { default?: CacheLike } };
  return handleFlights(ctx, { fetchFn: (u, init) => fetch(u, init), cache: g.caches?.default ?? memory, log: (line) => console.log(line) });
};
