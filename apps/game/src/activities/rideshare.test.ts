import { describe, expect, it } from 'vitest';
import { DROP_RADIUS_M, DROP_RANGE_M, FIRST_REQUEST_S, PICKUP_RANGE_M, REPLACE_S, RideShareRun, rateRide, type RideSession } from './rideshare.ts';
import type { ActivityTick, Toast, WorldPlace } from './types.ts';

const places: WorldPlace[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ id: `n${i}`, name: `Place ${i}`, nameNe: `ठाउँ ${i}`, kind: 'landmark', x: i * 350 - 400, z: (i % 3) * 300 }));
const sink = () => { const out: { text: string; detail?: string }[] = []; return { out, push: (text: string, detail?: string) => out.push({ text, detail }) }; };
const at = (x: number, z: number, speed = 0, dt = 0.1): ActivityTick => ({ dt, x, z, speed, yaw: 0, timeOfDay: 12 });
void ({} as Toast);

function ready(session: RideSession = { rides: 0, streak: 0 }) {
  const toasts = sink();
  const run = new RideShareRun(() => places, toasts, session, 1);
  run.tick(at(0, 0, 0, FIRST_REQUEST_S + 0.1));
  return { run, toasts, session };
}

describe('ride share requests', () => {
  it('waits a moment, then shows a request with a pickup and a drop in range', () => {
    const toasts = sink();
    const run = new RideShareRun(() => places, toasts, { rides: 0, streak: 0 }, 1);
    run.tick(at(0, 0, 0, 1));
    expect(run.view()).toMatchObject({ kind: 'ride', phase: 'request' });
    expect((run.view() as { pickup?: unknown }).pickup).toBeUndefined();
    run.tick(at(0, 0, 0, FIRST_REQUEST_S));
    const v = run.view() as Extract<ReturnType<RideShareRun['view']>, { kind: 'ride' }>;
    expect(v.phase).toBe('request');
    expect(v.pickup).toBeDefined(); expect(v.drop).toBeDefined();
    expect(v.pickup!.distanceM).toBeGreaterThanOrEqual(PICKUP_RANGE_M.min * 0.5);
    expect(run.markers()).toHaveLength(2);
    expect(DROP_RANGE_M.min).toBeGreaterThan(PICKUP_RANGE_M.min);
  });

  it('is the same request for the same seed', () => {
    const a = ready().run.view(), b = ready().run.view();
    expect(a).toEqual(b);
  });

  it('declining replaces the request after 8 s; accepting starts the pickup', () => {
    const { run } = ready();
    const first = (run.view() as { pickup: { name: string } }).pickup.name;
    run.choose(2);
    expect((run.view() as { pickup?: unknown }).pickup).toBeUndefined();
    run.tick(at(0, 0, 0, REPLACE_S - 1));
    expect((run.view() as { pickup?: unknown }).pickup).toBeUndefined();
    run.tick(at(0, 0, 0, 1.5));
    expect((run.view() as { pickup?: unknown }).pickup).toBeDefined();
    void first;
    run.choose(1);
    expect(run.view()).toMatchObject({ phase: 'pickup' });
  });

  it('shows no request without places and says so', () => {
    const run = new RideShareRun(() => [], sink(), { rides: 0, streak: 0 }, 1);
    run.tick(at(0, 0, 0, 30));
    expect(run.view()).toMatchObject({ phase: 'request', noPlaces: true });
  });
});

describe('a ride from accept to rating', () => {
  function drive(run: RideShareRun, secondsPerLeg: number, speed = 8) {
    const v = run.view() as { pickup?: { distanceM: number } };
    expect(v.pickup).toBeDefined();
    const pickup = run.markers()[0]!, drop = run.markers()[1]!;
    run.choose(1);
    run.tick(at(pickup.x, pickup.z, 5)); // too fast to count as stopped
    expect(run.view().kind === 'ride' && (run.view() as { phase: string }).phase).toBe('pickup');
    run.tick(at(pickup.x, pickup.z, 0));
    expect((run.view() as { phase: string }).phase).toBe('drive');
    for (let i = 0; i < secondsPerLeg * 10; i++) run.tick(at(pickup.x, pickup.z, speed));
    run.tick(at(drop.x, drop.z, 0));
    return { pickup, drop };
  }

  it('rates 5 stars for a ride at a fair pace and counts the streak', () => {
    const { run, session } = ready();
    drive(run, 5);
    expect(run.view()).toMatchObject({ phase: 'rate', rating: 5, streak: 1, rides: 1 });
    expect(session).toEqual({ rides: 1, streak: 1 });
  });

  it('loses a star for speeding and one per started 20 s over the expected time, and a low rating breaks the streak', () => {
    expect(rateRide(1000, 100, false)).toBe(5); // expected 187 s
    expect(rateRide(1000, 188, false)).toBe(4);
    expect(rateRide(1000, 187 + 40, false)).toBe(3);
    expect(rateRide(1000, 187 + 41, false)).toBe(2);
    expect(rateRide(1000, 100, true)).toBe(4);
    expect(rateRide(1000, 1e6, true)).toBe(1);
    const { run, session } = ready({ rides: 5, streak: 2 });
    drive(run, 400, 25); // 90 km/h, and far too long: 3 stars at most
    expect(session.rides).toBe(6);
    expect(session.streak).toBe(0);
  });

  it('three in a row unlocks nothing: only the streak count changes', () => {
    const session: RideSession = { rides: 0, streak: 0 };
    for (let i = 0; i < 3; i++) {
      const toasts = sink();
      const run = new RideShareRun(() => places, toasts, session, 10 + i);
      run.tick(at(0, 0, 0, FIRST_REQUEST_S + 0.1));
      drive(run, 5);
      expect(Object.keys(session).sort()).toEqual(['rides', 'streak']);
      expect(toasts.out.every((t) => !/unlock/i.test(t.text + (t.detail ?? '')))).toBe(true);
    }
    expect(session).toEqual({ rides: 3, streak: 3 });
  });

  it('asks for the next request after the rating has been shown', () => {
    const { run } = ready();
    drive(run, 5);
    run.tick(at(0, 0, 0, 4.1));
    expect((run.view() as { phase: string }).phase).toBe('request');
    expect((run.view() as { pickup?: unknown }).pickup).toBeUndefined();
    expect(DROP_RADIUS_M).toBe(20);
  });
});
