/**
 * Live aircraft: the poller and the store behind the paper planes.
 *
 * The class has no timers and no wall clock: the game calls `tick(nowMs)` every frame and reads `aircraft(nowMs)`,
 * so a fixed-step capture and a unit test drive it exactly like the browser does.
 *
 *   cadence      following a plane 8 s, normally 20 s, idle (tab hidden / player far away) 45 s; each interval runs
 *                from the start of one poll to the start of the next
 *   failures     the wait doubles per consecutive failure (min(120 s, cadence * 2^failures)); a success resets it
 *   positions    dead reckoning from each aircraft's last fix, a new fix blended in over 4 s (deadReckoning.ts)
 *   routes       adsbdb callsign lookups, at most 2 in flight and one new request per tick, cached
 */
import { lonLatToLocal } from '@ktm/geo';
import { classifyType, flightPhase, wingspanM, type AircraftClass, type Phase } from './classify.ts';
import { Blend, fixFromFeed } from './deadReckoning.ts';
import type { FeedAircraft, FlightsResponse } from './types.ts';

export interface RouteInfo { airline?: string; from?: { iata: string; city: string }; to?: { iata: string; city: string } }

export interface LiveAircraft {
  hex: string; callsign: string; reg?: string; type?: string;
  cls: AircraftClass; wingspanM: number;
  /** Local metres (x east, z = -north). */
  x: number; z: number;
  /** Metres above sea level. */
  altM: number;
  headingDeg: number; speedMs: number; vsMs: number;
  onGround: boolean; phase: Phase; route?: RouteInfo;
  /** Seconds since the position was true. */
  ageS: number;
}

export type PollMode = 'following' | 'active' | 'idle' | 'stopped';
export interface FeedHealth { ok: boolean; lastOkMs: number | null; failures: number; nextPollInMs: number; mode: PollMode; source?: string; polls: number }

export interface LiveFlightsOptions {
  endpoint?: string;
  fetchFn?: typeof fetch;
  /** Where callsign routes come from; null turns lookups off (fixtures bring their own routes). */
  routeEndpoint?: string | null;
  /** false: never poll (a fixture feeds `ingest` once); everything else still runs. */
  poll?: boolean;
  /** Pull a taxiing aircraft onto the apron: (x, z, heading) in, the snapped pose out (or null to leave it). */
  snapGround?: (x: number, z: number, headingDeg: number) => { x: number; z: number; headingDeg: number } | null;
  /** Drop an aircraft this long after its last fix. */
  maxAgeMs?: number;
}

export const CADENCE_MS = { following: 8000, active: 20_000, idle: 45_000 } as const;
export const BACKOFF_MAX_MS = 120_000;
export const MAX_ROUTE_LOOKUPS = 2;
export const ROUTE_HIT_TTL_MS = 6 * 3600_000;
export const ROUTE_MISS_TTL_MS = 30 * 60_000;

interface Entry {
  hex: string; callsign: string; reg?: string; type?: string; cls: AircraftClass; wingspanM: number;
  blend: Blend; phase: Phase; lastFixMs: number;
}
interface RouteEntry { value: RouteInfo | null; at: number }

export class LiveFlights {
  private readonly endpoint: string;
  private readonly fetchFn: typeof fetch;
  private readonly routeEndpoint: string | null;
  private readonly pollEnabled: boolean;
  private readonly snapGround: LiveFlightsOptions['snapGround'];
  private readonly maxAgeMs: number;

  private entries = new Map<string, Entry>();
  private running = false;
  private idle = false;
  private following: string | null = null;
  private nextPollAt = 0;
  private pollInFlight = false;
  private failures = 0;
  private lastOkMs: number | null = null;
  private polls = 0;
  private lastNow = 0;
  private source: string | undefined;

  private routes = new Map<string, RouteEntry>();
  private routeQueue: string[] = [];
  private routeQueued = new Set<string>();
  private routeInFlight = 0;
  private work = new Set<Promise<void>>();

  constructor(opts: LiveFlightsOptions = {}) {
    this.endpoint = opts.endpoint ?? '/api/flights';
    this.fetchFn = opts.fetchFn ?? (((...a: Parameters<typeof fetch>) => fetch(...a)) as typeof fetch);
    this.routeEndpoint = opts.routeEndpoint === undefined ? 'https://api.adsbdb.com/v0/callsign/' : opts.routeEndpoint;
    this.pollEnabled = opts.poll ?? true;
    this.snapGround = opts.snapGround;
    this.maxAgeMs = opts.maxAgeMs ?? 90_000;
  }

  start(nowMs: number): void { this.running = true; this.nextPollAt = nowMs; this.lastNow = nowMs; }
  /** Forget every aircraft and route (the capture hook's restart). */
  reset(): void { this.entries.clear(); this.routes.clear(); this.routeQueue = []; this.routeQueued.clear(); }
  stop(): void { this.running = false; }
  setIdle(idle: boolean): void { this.idle = idle; }
  follow(hex: string | null): void { this.following = hex; }

  private mode(): PollMode { return !this.running ? 'stopped' : this.following ? 'following' : this.idle ? 'idle' : 'active'; }
  private cadence(): number { const m = this.mode(); return m === 'stopped' ? CADENCE_MS.active : CADENCE_MS[m]; }

  tick(nowMs: number): void {
    this.lastNow = nowMs;
    if (!this.running) return;
    for (const [hex, e] of this.entries) if (nowMs - e.lastFixMs > this.maxAgeMs) this.entries.delete(hex);
    if (this.pollEnabled && !this.pollInFlight && nowMs >= this.nextPollAt) this.poll(nowMs);
    this.pumpRoutes(nowMs);
  }

  private track(p: Promise<void>): void { this.work.add(p); void p.finally(() => this.work.delete(p)); }

  private poll(startedAt: number): void {
    this.pollInFlight = true; this.polls++;
    this.nextPollAt = startedAt + this.cadence();
    this.track((async () => {
      try {
        const res = await this.fetchFn(this.endpoint);
        if (!res.ok) throw new Error(`flights ${res.status}`);
        const body = (await res.json()) as FlightsResponse;
        if (!body || !Array.isArray(body.ac)) throw new Error('flights: bad body');
        this.ingest(body, this.lastNow);
        this.failures = 0; this.lastOkMs = this.lastNow;
        this.nextPollAt = startedAt + this.cadence();
      } catch {
        this.failures++;
        this.nextPollAt = startedAt + Math.min(BACKOFF_MAX_MS, this.cadence() * 2 ** this.failures);
      } finally { this.pollInFlight = false; }
    })());
  }

  /** Apply a response: the same path a successful poll takes (fixtures and tests call it directly). */
  ingest(resp: FlightsResponse, nowMs: number): void {
    this.source = resp.source ?? this.source;
    for (const item of resp.ac) {
      const seen = (item.seen_pos ?? 0) + (resp.age ?? 0); // the position is as old as the answer that brought it, too
      const a = { ...item, seen_pos: seen };
      if (typeof a.lat !== 'number' || typeof a.lon !== 'number' || !a.hex) continue;
      if (seen * 1000 > this.maxAgeMs) continue;
      const fix = fixFromFeed(a, nowMs, lonLatToLocal);
      const callsign = (a.flight ?? '').trim();
      let e = this.entries.get(a.hex);
      if (!e) {
        const cls = classifyType(a.t, a.category);
        e = { hex: a.hex, callsign, reg: a.r, type: a.t, cls, wingspanM: wingspanM(a.t, cls), blend: new Blend(), phase: 'passing', lastFixMs: nowMs };
        this.entries.set(a.hex, e);
      }
      e.callsign = callsign || e.callsign; e.reg = a.r ?? e.reg;
      e.phase = flightPhase(a as FeedAircraft);
      e.lastFixMs = nowMs - seen * 1000;
      e.blend.push(fix, nowMs);
      if (e.callsign) this.queueRoute(e.callsign, nowMs);
    }
  }

  aircraft(nowMs: number): LiveAircraft[] {
    if (!this.running) return [];
    const out: LiveAircraft[] = [];
    for (const e of this.entries.values()) {
      if (nowMs - e.lastFixMs > this.maxAgeMs) continue;
      const fix = e.blend.latest; if (!fix) continue;
      let s = e.blend.at(nowMs);
      if (fix.onGround && this.snapGround) { const snapped = this.snapGround(s.x, s.z, s.headingDeg); if (snapped) s = { ...s, x: snapped.x, z: snapped.z, headingDeg: snapped.headingDeg }; }
      const r = e.callsign ? this.routes.get(e.callsign)?.value ?? undefined : undefined;
      out.push({
        hex: e.hex, callsign: e.callsign, reg: e.reg, type: e.type, cls: e.cls, wingspanM: e.wingspanM,
        x: s.x, z: s.z, altM: s.altM, headingDeg: s.headingDeg, speedMs: fix.speedMs, vsMs: fix.vsMs,
        onGround: fix.onGround, phase: e.phase, route: r, ageS: Math.max(0, (nowMs - fix.atMs) / 1000),
      });
    }
    return out.sort((a, b) => (a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : 0));
  }

  health(nowMs: number): FeedHealth {
    const cadence = this.cadence();
    const stale = this.lastOkMs !== null && nowMs - this.lastOkMs > 3 * cadence;
    return {
      ok: this.running && !(this.failures >= 2 || stale), lastOkMs: this.lastOkMs, failures: this.failures,
      nextPollInMs: Math.max(0, this.nextPollAt - nowMs), mode: this.mode(), source: this.source, polls: this.polls,
    };
  }

  /** Resolves when the poll in flight (if any) and the route lookups have settled. */
  async settled(): Promise<void> { while (this.work.size > 0) await Promise.all([...this.work]); }

  // ---- routes ------------------------------------------------------------------------------------------------

  /** Hand the store a route directly (fixtures). */
  setRoute(callsign: string, route: RouteInfo, nowMs: number): void { this.routes.set(callsign, { value: route, at: nowMs }); }

  private queueRoute(callsign: string, nowMs: number): void {
    if (this.routeEndpoint === null) return;
    const c = this.routes.get(callsign);
    const fresh = c && nowMs - c.at < (c.value ? ROUTE_HIT_TTL_MS : ROUTE_MISS_TTL_MS);
    if (fresh || this.routeQueued.has(callsign)) return;
    this.routeQueued.add(callsign); this.routeQueue.push(callsign);
  }

  private pumpRoutes(nowMs: number): void {
    if (this.routeInFlight >= MAX_ROUTE_LOOKUPS) return;
    const callsign = this.routeQueue.shift();
    if (!callsign) return;
    this.routeInFlight++;
    this.track((async () => {
      let value: RouteInfo | null = null;
      try {
        const res = await this.fetchFn((this.routeEndpoint ?? '') + encodeURIComponent(callsign));
        if (res.ok) value = parseRoute(await res.json());
      } catch { value = null; }
      this.routes.set(callsign, { value, at: nowMs });
      this.routeQueued.delete(callsign);
      this.routeInFlight--;
    })());
  }
}

/** The adsbdb callsign answer: `{response:{flightroute:{airline, origin, destination}}}`, or `{response:'unknown callsign'}`. */
export function parseRoute(json: unknown): RouteInfo | null {
  const r = (json as { response?: { flightroute?: Record<string, { name?: string; iata_code?: string; municipality?: string } | undefined> } } | null)?.response;
  const fr = r && typeof r === 'object' ? r.flightroute : undefined;
  if (!fr) return null;
  const place = (p: { iata_code?: string; municipality?: string } | undefined) => (p && (p.iata_code || p.municipality) ? { iata: p.iata_code ?? '', city: p.municipality ?? '' } : undefined);
  const out: RouteInfo = {};
  if (fr.airline?.name) out.airline = fr.airline.name;
  const from = place(fr.origin), to = place(fr.destination);
  if (from) out.from = from;
  if (to) out.to = to;
  return out.airline || out.from || out.to ? out : null;
}
