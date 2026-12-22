import type { NavGraph } from '../traffic/NavGraph.ts';
import { npr, num, t } from '../ui/strings.late.ts';
import { arrived, describe, dist, placeInBand, type Run, type ToastSink, type XZ } from './common.ts';
import { pickKerb, type Kerb } from './kerbs.ts';
import { rng, seedOf } from './rng.ts';
import { fixedOffer, isNight, Meter, type Tariff } from './taxi.ts';
import type { ActivityActor, ActivityTick, ActivityView, MarkerTarget, WorldPlace } from './types.ts';

/** People waving at once, and how far apart they stand, m. */
export const WAVERS = 3;
const KERB_SEPARATION_M = 40;
const KERB_MIN_DIST_M = 25;
/** A passenger this much farther than the pickup range is gone: they walk off. */
const KERB_DROP_EXTRA_M = 150;
/** Where the passenger wants to go from the kerb, m. */
export const RIDE_RANGE_M = { min: 600, max: 2500 };
/** The haggle is abandoned when the driver pulls away this far from the kerb, m. */
const HAGGLE_LEAVE_M = 40;
/** "Fare paid" stays this long. */
export const PAID_SHOWN_S = 3;
/** A jump in position larger than this in one tick is a teleport, not driving. */
const MAX_STEP_M = 100;

export interface TaxiSession { total: number; rides: number }

type Phase = 'seek' | 'haggle' | 'ride' | 'paid';

/**
 * Taxi fares. Up to three people wave at the kerb within 300 m; stop beside one to pick them up. They ask "Meter ma jaane
 * ho?" and the player answers by the meter or with a fixed offer at 1.5x the estimate (which some refuse). Then the meter
 * runs from the real movement until the destination, a named place, where the fare is paid.
 */
export class TaxiRun implements Run {
  private phase: Phase = 'seek';
  private kerbs: Kerb[] = [];
  private serial = 0;
  private current?: Kerb;
  private destination?: WorldPlace;
  private meter?: Meter;
  private fixed?: number;
  private offer?: number;
  private pos: XZ = { x: 0, z: 0 };
  private last?: XZ;
  private timer = 0;
  private lastFare = 0;
  private time = 12;

  constructor(private graph: NavGraph, private places: () => readonly WorldPlace[], private toasts: ToastSink, private tariff: Tariff, private session: TaxiSession, private seed: number) {}

  private fill(): void {
    if (this.places().length === 0) { this.kerbs = []; return; }
    this.kerbs = this.kerbs.filter((k) => dist(k, this.pos) <= this.tariff.passengerRadiusM + KERB_DROP_EXTRA_M);
    for (let tries = 0; this.kerbs.length < WAVERS && tries < 4; tries++) {
      const r = rng(seedOf(this.seed, 'kerb', this.serial));
      const k = pickKerb(this.graph, this.pos, this.serial++, { radius: this.tariff.passengerRadiusM, minDist: KERB_MIN_DIST_M, minSep: KERB_SEPARATION_M, r, avoid: this.kerbs });
      if (k) this.kerbs.push(k);
    }
  }

  tick(t: ActivityTick): void {
    this.pos = { x: t.x, z: t.z };
    this.time = t.timeOfDay;
    const dt = Math.max(0, t.dt);
    const moved = this.last ? dist(this.last, t) : 0;
    this.last = { x: t.x, z: t.z };
    switch (this.phase) {
      case 'seek': {
        this.fill();
        const hit = this.kerbs.find((k) => arrived(t, k, this.tariff.pickupRadiusM));
        if (hit) this.pickUp(hit);
        break;
      }
      case 'haggle':
        if (this.current && dist(this.current, t) > HAGGLE_LEAVE_M) this.walkOff();
        break;
      case 'ride':
        if (!this.meter || !this.destination) break;
        this.meter.update(dt, moved < MAX_STEP_M ? moved : 0, t.speed);
        if (arrived(t, this.destination, this.tariff.dropoffRadiusM)) this.pay();
        break;
      case 'paid':
        this.timer -= dt;
        if (this.timer <= 0) this.phase = 'seek';
        break;
    }
  }

  private pickUp(k: Kerb): void {
    const r = rng(seedOf(this.seed, 'dest', k.id));
    const dest = placeInBand(this.places(), k, RIDE_RANGE_M.min, RIDE_RANGE_M.max, r);
    if (!dest) return;
    this.current = k; this.destination = dest;
    this.meter = new Meter(this.tariff, isNight(this.tariff, this.time));
    this.offer = fixedOffer(this.tariff, dist(k, dest), this.meter.night);
    this.fixed = undefined;
    this.phase = 'haggle';
  }

  private walkOff(): void {
    this.kerbs = this.kerbs.filter((k) => k !== this.current);
    this.current = undefined; this.destination = undefined; this.meter = undefined;
    this.phase = 'seek';
  }

  choose(option: number): void {
    if (this.phase !== 'haggle' || !this.current) return;
    if (option === 1) { this.phase = 'ride'; this.fixed = undefined; return; }
    if (option !== 2) return;
    // the passenger's answer to a fixed price is the same every time for the same person
    if (rng(seedOf(this.seed, 'haggle', this.current.id))() < this.tariff.haggle.refuseChance) {
      this.toasts.push(t('toast.tooDear'), t('toast.walkOff'));
      this.walkOff();
      return;
    }
    this.fixed = this.offer; this.phase = 'ride';
  }

  private pay(): void {
    const fare = this.fixed ?? this.meter!.fare;
    this.session.total += fare; this.session.rides++;
    this.lastFare = fare;
    this.toasts.push(t('ah.farePaid'), this.tariff.currency === 'NPR' ? npr(fare) : `${this.tariff.currency} ${num(fare)}`, 'narrative');
    this.kerbs = this.kerbs.filter((k) => k !== this.current);
    this.current = undefined;
    this.phase = 'paid'; this.timer = PAID_SHOWN_S;
  }

  view(): ActivityView {
    const nearest = this.kerbs.reduce<number | undefined>((m, k) => { const d = dist(k, this.pos); return m === undefined || d < m ? d : m; }, undefined);
    const dest = this.destination && this.phase !== 'seek' && this.phase !== 'paid' ? describe(this.destination, this.pos) : undefined;
    return {
      kind: 'taxi', phase: this.phase,
      fare: this.phase === 'paid' ? this.lastFare : this.fixed ?? this.meter?.fare ?? this.tariff.flagFall,
      total: this.session.total, rides: this.session.rides,
      night: this.meter?.night ?? isNight(this.tariff, this.time), meter: this.fixed === undefined,
      ...(dest ? { destination: dest } : {}),
      ...(this.phase === 'haggle' && this.offer !== undefined ? { offer: { fixed: this.offer } } : {}),
      ...(this.phase === 'seek' && nearest !== undefined ? { nearestM: nearest } : {}),
      ...(this.places().length === 0 ? { noPlaces: true } : {}),
    };
  }

  markers(): MarkerTarget[] {
    if (this.phase === 'seek') return [...this.kerbs].sort((a, b) => dist(a, this.pos) - dist(b, this.pos)).slice(0, 2).map((k, i) => ({ x: k.x, z: k.z, radius: this.tariff.pickupRadiusM, current: i === 0 }));
    if (this.phase === 'ride' && this.destination) return [{ x: this.destination.x, z: this.destination.z, radius: this.tariff.dropoffRadiusM, current: true }];
    return [];
  }

  actors(): ActivityActor[] {
    return this.kerbs.map((k) => ({ id: k.id, x: k.x, z: k.z, yaw: k.yaw, pose: this.phase === 'seek' || k !== this.current ? 'wave' : 'wait', variant: k.variant }));
  }
}
