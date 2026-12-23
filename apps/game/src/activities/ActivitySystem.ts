import type { NavGraph } from '../traffic/NavGraph.ts';
import { t as tr } from '../ui/strings.late.ts';
import { BusRun, pickRoute } from './busRoute.ts';
import type { Run } from './common.ts';
import { MOMO, type MomoConfig } from './momo.ts';
import { MomoRun, type MomoSession } from './momoRun.ts';
import { RideShareRun, type RideSession } from './rideshare.ts';
import { TARIFF, type Tariff } from './taxi.ts';
import { TaxiRun, type TaxiSession } from './taxiRun.ts';
import type { ActivityActor, ActivityId, ActivityTick, ActivityView, MarkerTarget, Toast, WorldPlace, WorldRoute } from './types.ts';

export interface ActivityDeps {
  places: () => readonly WorldPlace[];
  routes: () => readonly WorldRoute[];
  graph: NavGraph;
  seed?: number;
  tariff?: Tariff;
  momo?: MomoConfig;
}

/** What the session has added up to; it lives until stop(), across restarts of one activity. */
interface Totals { taxi: TaxiSession; momo: MomoSession; ride: RideSession }

/**
 * The one object the game talks to: start an activity, tick it with the driven vehicle's state, read the view, pins and
 * people it wants, drain its toasts. Free drive is an activity with nothing to do. Everything is seeded, so the same
 * ticks give the same run.
 */
export class ActivitySystem {
  private run?: Run;
  private id: ActivityId | null = null;
  private toasts: Toast[] = [];
  private nextToast = 1;
  private totals: Totals = { taxi: { total: 0, rides: 0 }, momo: { total: 0, deliveries: 0 }, ride: { rides: 0, streak: 0 } };
  private starts = 0;
  private last = { x: 0, z: 0 };
  /** A bus route is picked on the first tick that has routes, so a start before the tiles have loaded still finds one. */
  private pendingBus = false;
  private sink?: { push(text: string, detail?: string, tone?: Toast["tone"]): void };

  constructor(private deps: ActivityDeps) {}

  get active(): ActivityId | null { return this.id; }

  /** Fares paid, deliveries made and rides done since the last stop(): it goes up by one at each. */
  get paid(): number { const t = this.totals; return t.taxi.rides + t.momo.deliveries + t.ride.rides; }

  start(id: ActivityId, at: { x: number; z: number }): void {
    this.id = id;
    this.run = undefined;
    this.pendingBus = false;
    this.last = { ...at };
    this.starts++;
    const seed = (this.deps.seed ?? 1) + this.starts * 7919;
    const sink = { push: (text: string, detail?: string, tone: Toast['tone'] = 'plain') => { this.toasts.push({ id: this.nextToast++, text, ...(detail ? { detail } : {}), tone }); } };
    switch (id) {
      case 'taxi': this.run = new TaxiRun(this.deps.graph, this.deps.places, sink, this.deps.tariff ?? TARIFF, this.totals.taxi, seed); break;
      case 'momo': this.run = new MomoRun(this.deps.places, sink, this.deps.momo ?? MOMO, this.totals.momo, seed); break;
      case 'ride': this.run = new RideShareRun(this.deps.places, sink, this.totals.ride, seed); break;
      case 'bus': this.pendingBus = true; this.sink = sink; break;
      default: break;
    }
  }

  stop(): void {
    this.id = null; this.run = undefined; this.pendingBus = false;
    this.totals = { taxi: { total: 0, rides: 0 }, momo: { total: 0, deliveries: 0 }, ride: { rides: 0, streak: 0 } };
  }

  tick(t: ActivityTick): void {
    this.last = { x: t.x, z: t.z };
    if (this.pendingBus) {
      const r = pickRoute(this.deps.routes(), t.x, t.z);
      if (r) { this.run = new BusRunAdapter(new BusRun(r, t), this.sink!); this.pendingBus = false; }
    }
    this.run?.tick(t);
  }

  choose(option: number): void { this.run?.choose(option); }

  view(): ActivityView { return this.run?.view() ?? { kind: 'none' }; }
  markers(): MarkerTarget[] { return this.run?.markers() ?? []; }
  actors(): ActivityActor[] { return this.run?.actors() ?? []; }

  /** True while a bus run is asked for but no route is loaded yet. */
  get waitingForRoute(): boolean { return this.pendingBus; }

  takeToasts(): Toast[] { const out = this.toasts; this.toasts = []; return out; }

  /** Position of the last tick (for callers that place things relative to the activity). */
  get at(): { x: number; z: number } { return this.last; }
}

/** Gives a BusRun the Run shape, with its toasts. */
class BusRunAdapter implements Run {
  private lastPhase: BusRun['phase'] = 'drive';
  private lastNext = -1;
  constructor(private bus: BusRun, private toasts: { push(text: string, detail?: string, tone?: Toast['tone']): void }) { this.lastNext = bus.next; }
  tick(t: ActivityTick): void {
    this.bus.tick(t);
    if (this.bus.phase !== this.lastPhase) {
      if (this.bus.phase === 'done') this.toasts.push(tr('ah.routeDone'), this.bus.route.name, 'narrative');
      this.lastPhase = this.bus.phase;
    }
    this.lastNext = this.bus.next;
  }
  choose(): void { /* no choices on a route */ }
  view(): ActivityView {
    const b = this.bus;
    return { kind: 'bus', phase: b.phase, route: { id: b.route.id, ...(b.route.ref ? { ref: b.route.ref } : {}), name: b.route.name, ...(b.route.nameNe ? { nameNe: b.route.nameNe } : {}) }, stops: b.route.stops.map((s) => ({ name: s.name, ...(s.nameNe ? { nameNe: s.nameNe } : {}) })), next: b.next, onboard: b.onboard, distanceM: b.distanceM() };
  }
  markers(): MarkerTarget[] {
    const b = this.bus;
    if (b.phase === 'done') return [];
    const out: MarkerTarget[] = [{ x: b.stop.x, z: b.stop.z, radius: 15, current: true }];
    const after = b.route.stops[b.next + 1];
    if (after) out.push({ x: after.x, z: after.z, radius: 15, current: false });
    return out;
  }
  actors(): ActivityActor[] { return this.bus.actors(); }
}
