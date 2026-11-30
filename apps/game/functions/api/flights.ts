/**
 * Cloudflare Pages Function: GET /api/flights
 *
 * One JSON feed of the aircraft around Tribhuvan International, from the first public ADS-B source that answers
 * (adsb.lol, then adsb.fi, then the OpenSky Network), normalised to one shape and cached for 10 s so that every
 * player shares one upstream request. See docs/flights.md.
 */
import type { FeedAircraft, FlightsResponse } from '../../src/air/types.ts';

type FetchFn = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;
interface CacheLike { match(req: Request): Promise<Response | undefined>; put(req: Request, res: Response): Promise<void> }
interface Ctx { request: Request; waitUntil(p: Promise<unknown>): void }

export const CACHE_SECONDS = 10;
export const SOURCE_TIMEOUT_MS = 6000;
const LAT = 27.6966, LON = 85.3591, DIST_NM = 45;

export const SOURCES = [
  { name: 'adsb.lol', url: `https://api.adsb.lol/v2/point/${LAT}/${LON}/${DIST_NM}` },
  { name: 'adsb.fi', url: `https://opendata.adsb.fi/api/v2/lat/${LAT}/lon/${LON}/dist/${DIST_NM}` },
  { name: 'opensky', url: 'https://opensky-network.org/api/states/all?lamin=27.2&lomin=84.9&lamax=28.2&lomax=85.8' },
] as const;
type SourceName = (typeof SOURCES)[number]['name'];

const FT_PER_M = 3.28084, KT_PER_MS = 1.943844, FPM_PER_MS = 196.850394;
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

/** The adsb.lol and adsb.fi shape: `ac` (or `aircraft`) with `now` in ms (adsb.lol) or fractional seconds (adsb.fi). */
export function normalizeAdsb(json: unknown, source: 'adsb.lol' | 'adsb.fi' = 'adsb.lol', nowMs = Date.now()): FlightsResponse | undefined {
  const j = rec(json);
  const list = j && (Array.isArray(j.ac) ? j.ac : Array.isArray(j.aircraft) ? j.aircraft : undefined);
  if (!j || !list) return undefined;
  const ac: FeedAircraft[] = [];
  for (const item of list) { const r = rec(item); const p = r && pick(r); if (p) ac.push(p); }
  return { now: toMs(j.now, nowMs), ac, source };
}

/** OpenSky `states/all`: SI units converted to the ADS-B feeds' feet, knots and feet per minute. */
export function normalizeOpenSky(json: unknown, nowMs = Date.now()): FlightsResponse | undefined {
  const j = rec(json);
  if (!j || !Array.isArray(j.states)) return undefined;
  const nowS = isNum(j.time) ? j.time : nowMs / 1000;
  const ac: FeedAircraft[] = [];
  for (const s of j.states) {
    if (!Array.isArray(s)) continue;
    const lon = num(s[5]), lat = num(s[6]);
    if (lat === undefined || lon === undefined || typeof s[0] !== 'string') continue;
    const baro = num(s[7]);
    const out: FeedAircraft = {
      hex: s[0], flight: typeof s[1] === 'string' ? s[1].trim() : '', lat, lon,
      alt_baro: s[8] === true || baro === undefined ? 'ground' : Math.round(baro * FT_PER_M),
    };
    const v = num(s[9]); if (v !== undefined) out.gs = Math.round(v * KT_PER_MS * 10) / 10;
    const trk = num(s[10]); if (trk !== undefined) out.track = trk;
    const vr = num(s[11]); if (vr !== undefined) out.baro_rate = Math.round(vr * FPM_PER_MS);
    const tp = num(s[3]); if (tp !== undefined) out.seen_pos = Math.max(0, nowS - tp);
    if (s[17] === 8) out.category = 'A7';
    ac.push(out);
  }
  return { now: Math.round(nowS * 1000), ac, source: 'opensky' };
}

/** Try each source in order; the first that answers with a valid body wins. */
export async function fetchFlights(fetchFn: FetchFn, timeoutMs = SOURCE_TIMEOUT_MS): Promise<FlightsResponse | undefined> {
  for (const src of SOURCES) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchFn(src.url, { signal: ctl.signal });
      if (!res.ok) continue;
      const json: unknown = await res.json();
      const out = src.name === 'opensky' ? normalizeOpenSky(json) : normalizeAdsb(json, src.name as 'adsb.lol' | 'adsb.fi');
      if (out) return out;
    } catch { /* timeout, network or JSON error: next source */ } finally { clearTimeout(timer); }
  }
  return undefined;
}

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' };

function respond(body: string, status: number, cache: 'HIT' | 'MISS' | 'BYPASS', cacheControl: string): Response {
  return new Response(body, { status, headers: { ...JSON_HEADERS, 'Cache-Control': cacheControl, 'X-Flights-Cache': cache } });
}

export interface FlightsDeps { fetchFn: FetchFn; cache?: CacheLike }

/** The handler with its dependencies passed in, so tests need neither network nor the Workers runtime. */
export async function handleFlights(ctx: Ctx, deps: FlightsDeps): Promise<Response> {
  const key = new Request(new URL('/api/flights', ctx.request.url).toString());
  const cache = deps.cache;
  if (cache) {
    const hit = await cache.match(key);
    if (hit) {
      const headers = new Headers(hit.headers); headers.set('X-Flights-Cache', 'HIT');
      return new Response(hit.body, { status: hit.status, headers });
    }
  }
  const data = await fetchFlights(deps.fetchFn);
  if (!data) return respond(JSON.stringify({ error: 'feeds unavailable' }), 502, cache ? 'MISS' : 'BYPASS', 'no-store');
  const body = JSON.stringify(data);
  const cc = `public, max-age=${CACHE_SECONDS}`;
  if (cache) ctx.waitUntil(cache.put(key, respond(body, 200, 'MISS', cc)));
  return respond(body, 200, cache ? 'MISS' : 'BYPASS', cc);
}

export const onRequestGet = (ctx: Ctx): Promise<Response> => {
  const g = globalThis as unknown as { caches?: { default?: CacheLike } };
  return handleFlights(ctx, { fetchFn: (u, init) => fetch(u, init), cache: g.caches?.default });
};
