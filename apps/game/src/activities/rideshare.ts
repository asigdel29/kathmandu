import { arrived, describe, dist, placeInBand, type Run, type ToastSink } from './common.ts';
import { t as tr } from '../ui/strings.late.ts';
import { rng, seedOf } from './rng.ts';
import type { ActivityActor, ActivityTick, ActivityView, MarkerTarget, WorldPlace } from './types.ts';

/** Where the pickup may be from the driver, and the drop from the pickup, m. */
export const PICKUP_RANGE_M = { min: 200, max: 900 };
export const DROP_RANGE_M = { min: 800, max: 2500 };
export const PICKUP_RADIUS_M = 10;
export const DROP_RADIUS_M = 20;
/** A declined request is replaced after this long; the first one, and the next after a rating, wait a moment. */
export const REPLACE_S = 8;
export const FIRST_REQUEST_S = 2.5;
export const RATING_SHOWN_S = 4;
/** Expected pace for a ride, straight distance x detour at this speed. */
const DETOUR = 1.5;
const EXPECTED_SPEED_MS = 8;
/** A star is lost for every started this-many seconds over the expected time, and one for any moment faster than this. */
const LATE_STAR_S = 20;
export const SPEEDING_MS = 70 / 3.6;

/** Stars from a finished ride: 5, minus one per started 20 s over the expected time, minus one for speeding, never below 1. */
export function rateRide(straightM: number, elapsedS: number, speeding: boolean): number {
  const expected = (straightM * DETOUR) / EXPECTED_SPEED_MS;
  const late = Math.max(0, elapsedS - expected);
  return Math.max(1, 5 - Math.ceil(late / LATE_STAR_S - 1e-9) - (speeding ? 1 : 0));
}

/** What the player has done across the session: it shows a count and a streak and unlocks nothing (a toy, not an economy). */
export interface RideSession { rides: number; streak: number }

type Phase = 'wait' | 'request' | 'pickup' | 'drive' | 'rate';

/**
 * Ride share: a request appears with a pickup and a drop (named places). Accept it, drive to the pickup, then to the drop,
 * and be rated. Three good ratings in a row are just a streak on the screen.
 */
export class RideShareRun implements Run {
  private phase: Phase = 'wait';
  private timer = FIRST_REQUEST_S;
  private pickup?: WorldPlace;
  private drop?: WorldPlace;
  private elapsed = 0;
  private speeding = false;
  private rating = 0;
  private serial = 0;
  private pos = { x: 0, z: 0 };

  constructor(private places: () => readonly WorldPlace[], private toasts: ToastSink, private session: RideSession, private seed: number) {}

  private newRequest(): void {
    const r = rng(seedOf(this.seed, 'ride', this.serial++));
    const all = this.places();
    const pickup = placeInBand(all, this.pos, PICKUP_RANGE_M.min, PICKUP_RANGE_M.max, r);
    const drop = pickup && placeInBand(all, pickup, DROP_RANGE_M.min, DROP_RANGE_M.max, r, undefined, new Set([pickup.id]));
    if (!pickup || !drop) { this.phase = 'wait'; this.timer = REPLACE_S; return; }
    this.pickup = pickup; this.drop = drop; this.phase = 'request';
  }

  tick(t: ActivityTick): void {
    this.pos = { x: t.x, z: t.z };
    const dt = Math.max(0, t.dt);
    switch (this.phase) {
      case 'wait':
        this.timer -= dt;
        if (this.timer <= 0) this.newRequest();
        break;
      case 'pickup':
        if (this.pickup && arrived(t, this.pickup, PICKUP_RADIUS_M)) {
          this.phase = 'drive'; this.elapsed = 0; this.speeding = false;
          this.toasts.push(tr('toast.onBoard'), this.drop?.name);
        }
        break;
      case 'drive':
        this.elapsed += dt;
        if (t.speed > SPEEDING_MS) this.speeding = true;
        if (this.drop && arrived(t, this.drop, DROP_RADIUS_M)) this.finish();
        break;
      case 'rate':
        this.timer -= dt;
        if (this.timer <= 0) { this.phase = 'wait'; this.timer = FIRST_REQUEST_S; }
        break;
      default: break;
    }
  }

  private finish(): void {
    this.rating = rateRide(dist(this.pickup!, this.drop!), this.elapsed, this.speeding);
    this.session.rides++;
    this.session.streak = this.rating >= 4 ? this.session.streak + 1 : 0;
    this.phase = 'rate'; this.timer = RATING_SHOWN_S;
    this.toasts.push(tr('ah.rideDone'), `${'★'.repeat(this.rating)}${'☆'.repeat(5 - this.rating)}`, 'narrative');
  }

  choose(option: number): void {
    if (this.phase !== 'request') return;
    if (option === 1) { this.phase = 'pickup'; }
    else if (option === 2) { this.phase = 'wait'; this.timer = REPLACE_S; this.pickup = undefined; this.drop = undefined; }
  }

  view(): ActivityView {
    const places = this.places().length > 0;
    const base = { streak: this.session.streak, rides: this.session.rides, ...(places ? {} : { noPlaces: true }) };
    if (this.phase === 'wait') return { kind: 'ride', phase: 'request', ...base };
    return {
      kind: 'ride', phase: this.phase,
      ...(this.pickup && this.phase !== 'rate' && this.phase !== 'drive' ? { pickup: describe(this.pickup, this.pos) } : {}),
      ...(this.drop ? { drop: describe(this.drop, this.pos) } : {}),
      ...(this.phase === 'rate' ? { rating: this.rating } : {}), ...base,
    };
  }

  markers(): MarkerTarget[] {
    if (this.phase === 'request' && this.pickup && this.drop) return [{ x: this.pickup.x, z: this.pickup.z, radius: PICKUP_RADIUS_M, current: true }, { x: this.drop.x, z: this.drop.z, radius: DROP_RADIUS_M, current: false }];
    if (this.phase === 'pickup' && this.pickup && this.drop) return [{ x: this.pickup.x, z: this.pickup.z, radius: PICKUP_RADIUS_M, current: true }, { x: this.drop.x, z: this.drop.z, radius: DROP_RADIUS_M, current: false }];
    if (this.phase === 'drive' && this.drop) return [{ x: this.drop.x, z: this.drop.z, radius: DROP_RADIUS_M, current: true }];
    return [];
  }

  actors(): ActivityActor[] {
    // the person at the pickup waits for the car
    if ((this.phase === 'pickup' || this.phase === 'request') && this.pickup) return [{ id: `ride:${this.serial}`, x: this.pickup.x, z: this.pickup.z, yaw: 0, pose: this.phase === 'pickup' ? 'wave' : 'wait', variant: this.serial % 4 }];
    return [];
  }
}
