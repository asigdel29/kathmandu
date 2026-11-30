import { rng, seedOf } from './rng.ts';
import type { ActivityActor, ActivityTick, WorldRoute } from './types.ts';

/** A stop counts as reached within this distance, at or below STOP_SPEED_MS. */
export const STOP_RADIUS_M = 15;
export const STOP_SPEED_MS = 2;
/** Seconds the bus waits at a stop while people alight and board. */
export const DWELL_S = 4;
/** Boarding people walk for this share of the dwell and then stand in the door. */
const WALK_SHARE = 0.8;
/** Most people waiting at one stop. */
export const MAX_BOARDING = 4;
/** A passenger rides at most this many stops. */
const MAX_RIDE_STOPS = 6;
/** Waiting people are drawn when their stop is this close to the bus, m. */
const QUEUE_VISIBLE_M = 150;

interface Rider { id: number; alightAt: number; variant: number }

/** How many people wait at stop `index` of a route: the same every time, from the route id. */
export function boardingAt(routeId: string, index: number): number {
  return Math.floor(rng(seedOf(routeId, 'board', index))() * (MAX_BOARDING + 1));
}

/** Index of the stop nearest to a point. */
export function nearestStop(route: WorldRoute, x: number, z: number): number {
  let best = 0, bd = Infinity;
  route.stops.forEach((s, i) => { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = i; } });
  return best;
}

/**
 * The route whose stop is nearest to the point; a Sajha route wins when it is within 50 m of the nearest local one.
 * Undefined when no route has stops.
 */
export function pickRoute(routes: readonly WorldRoute[], x: number, z: number): WorldRoute | undefined {
  let best: { r: WorldRoute; score: number } | undefined;
  for (const r of routes) {
    if (r.stops.length === 0) continue;
    const s = r.stops[nearestStop(r, x, z)]!;
    // a Sajha route counts as 50 m nearer: it wins ties and near-ties, never a clearly nearer local route
    const score = Math.hypot(s.x - x, s.z - z) - (r.kind === 'sajha' ? 50 : 0);
    if (!best || score < best.score) best = { r, score };
  }
  return best?.r;
}

export type BusPhase = 'drive' | 'dwell' | 'done';

/**
 * A run along a route, stop to stop. Only the NEXT stop counts: reaching a later one does not skip the ones before it.
 * At a stop the bus waits DWELL_S while the riders whose stop it is alight and the people waiting there board (how many
 * is fixed by the route id and the stop's place in it); after the last stop the run is done.
 */
export class BusRun {
  phase: BusPhase = 'drive';
  /** Index of the next stop (the stop we are at, while dwelling). */
  next: number;
  private riders: Rider[] = [];
  private dwellS = 0;
  private alighting: Rider[] = [];
  private boarding: Rider[] = [];
  private nextRider = 1;
  private door = { x: 0, z: 0, yaw: 0 };
  private pos = { x: 0, z: 0, yaw: 0 };
  /** Stops served so far, and the people carried. */
  stopsServed = 0;
  carried = 0;

  constructor(readonly route: WorldRoute, from: { x: number; z: number }) {
    this.next = nearestStop(route, from.x, from.z);
  }

  get onboard(): number { return this.riders.length; }
  get stop() { return this.route.stops[this.next]!; }

  distanceM(): number { return Math.hypot(this.stop.x - this.pos.x, this.stop.z - this.pos.z); }

  tick(t: ActivityTick): void {
    this.pos = { x: t.x, z: t.z, yaw: t.yaw };
    if (this.phase === 'done') return;
    if (this.phase === 'drive') {
      if (this.distanceM() <= STOP_RADIUS_M && t.speed <= STOP_SPEED_MS) this.arrive(t);
      return;
    }
    this.dwellS += Math.max(0, t.dt);
    this.door = this.doorOf(t);
    if (this.dwellS >= DWELL_S) this.depart();
  }

  private doorOf(t: ActivityTick): { x: number; z: number; yaw: number } {
    // the kerb is on the left of the way the bus faces: (cos yaw, -sin yaw)
    const side = 1.4;
    return { x: t.x + Math.cos(t.yaw) * side, z: t.z - Math.sin(t.yaw) * side, yaw: t.yaw };
  }

  private arrive(t: ActivityTick): void {
    this.phase = 'dwell';
    this.dwellS = 0;
    this.door = this.doorOf(t);
    this.alighting = this.riders.filter((r) => r.alightAt <= this.next);
    this.riders = this.riders.filter((r) => r.alightAt > this.next);
    const last = this.next >= this.route.stops.length - 1;
    const n = last ? 0 : boardingAt(this.route.id, this.next);
    const r = rng(seedOf(this.route.id, 'who', this.next));
    this.boarding = Array.from({ length: n }, (_, k) => {
      const hi = Math.min(this.route.stops.length - 1, this.next + MAX_RIDE_STOPS);
      return { id: this.nextRider++, alightAt: this.next + 1 + Math.floor(r() * Math.max(1, hi - this.next)), variant: (this.next * 3 + k) % 4 };
    });
    this.riders.push(...this.boarding);
    this.carried += this.boarding.length;
  }

  private depart(): void {
    this.stopsServed++;
    this.alighting = []; this.boarding = [];
    if (this.next >= this.route.stops.length - 1) { this.phase = 'done'; this.riders = []; return; }
    this.next++;
    this.phase = 'drive';
  }

  /** The paper people around the bus: the queue at the next stop, boarders walking to the door, riders stepping off. */
  actors(): ActivityActor[] {
    const out: ActivityActor[] = [];
    const s = this.stop;
    if (this.phase === 'dwell') {
      const p = Math.min(1, this.dwellS / (DWELL_S * WALK_SHARE));
      // they queued on the kerb side of the stop, a few metres from where the bus pulled up
      const sx = this.pos.x + Math.cos(this.pos.yaw) * 3.2 - Math.sin(this.pos.yaw) * 3, sz = this.pos.z - Math.sin(this.pos.yaw) * 3.2 - Math.cos(this.pos.yaw) * 3;
      this.boarding.forEach((r, k) => {
        const off = (k - (this.boarding.length - 1) / 2) * 0.7;
        out.push({ id: `${this.route.id}:b${this.next}:${r.id}`, x: sx - Math.sin(this.pos.yaw) * off, z: sz - Math.cos(this.pos.yaw) * off, yaw: this.door.yaw + Math.PI / 2, pose: p >= 1 ? 'gone' : 'walk', toX: this.door.x, toZ: this.door.z, t: p, variant: r.variant });
      });
      const q = Math.min(1, this.dwellS / DWELL_S);
      this.alighting.forEach((r, k) => {
        out.push({ id: `${this.route.id}:a${this.next}:${r.id}`, x: this.door.x, z: this.door.z, yaw: this.door.yaw - Math.PI / 2, pose: 'walk', toX: this.door.x + Math.cos(this.pos.yaw) * (3 + k * 0.8), toZ: this.door.z - Math.sin(this.pos.yaw) * (3 + k * 0.8), t: q, variant: r.variant });
      });
      return out;
    }
    if (this.phase === 'drive' && this.distanceM() <= QUEUE_VISIBLE_M && this.next < this.route.stops.length) {
      const n = this.next >= this.route.stops.length - 1 ? 0 : boardingAt(this.route.id, this.next);
      for (let k = 0; k < n; k++) {
        out.push({ id: `${this.route.id}:q${this.next}:${k}`, x: s.x + (k - (n - 1) / 2) * 0.8, z: s.z, yaw: this.pos.yaw ? this.pos.yaw + Math.PI : 0, pose: 'wait', variant: (this.next * 3 + k) % 4 });
      }
    }
    return out;
  }
}
