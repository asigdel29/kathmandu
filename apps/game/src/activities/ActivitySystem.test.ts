import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Nav } from '@ktm/schema';
import { NavGraph } from '../traffic/NavGraph.ts';
import { ActivitySystem } from './ActivitySystem.ts';
import { MOMO } from './momo.ts';
import { meterFare, TARIFF } from './taxi.ts';
import type { ActivityTick, ActivityView, WorldPlace, WorldRoute } from './types.ts';

const T: TileId = 'x14_y17';
const O = tileOrigin(T);
const node = (x: number, z: number) => ({ id: `n_${Math.round((O.x + x) * 100)}_${Math.round((O.z + z) * 100)}`, x, y: 0, z, border: false });

/** A street west-east through the tile, 8 m wide, from local x 50 to 750 at local z 400. */
function graph(): NavGraph {
  const near = [0, 1, 2, 3, 4, 5].map((i) => node(50 + i * 140, 400));
  const nav: Nav = { nodes: near, edges: near.slice(1).map((n, i) => ({ from: near[i]!.id, to: n.id, lanes: 2, oneway: false, speed: 30, cls: 'primary', width: 8 })) };
  const g = new NavGraph(); g.addTile(T, nav); return g;
}
const W = (lx: number, lz: number) => ({ x: O.x + lx, z: O.z + lz });
const mk = (id: string, name: string, kind: WorldPlace['kind'], lx: number, lz: number): WorldPlace => ({ id, name, nameNe: `${name} ने`, kind, ...W(lx, lz) });
const PLACES: WorldPlace[] = [
  mk('n1', 'Nice Momo', 'momo', 100, 380), mk('n2', 'Thamel', 'place', 300, 300), mk('n3', 'Ratna Park', 'landmark', 480, 420), mk('n4', 'Asan', 'place', 700, 380),
  mk('n5', 'Hospital', 'landmark', 760, 430), mk('n6', 'Kalanki', 'place', 100, 300), mk('n7', 'Chabahil', 'place', 640, 300),
];

function system(places: WorldPlace[] = PLACES, routes: WorldRoute[] = []) { return new ActivitySystem({ graph: graph(), places: () => places, routes: () => routes, seed: 3 }); }
const tick = (x: number, z: number, speed = 0, dt = 0.1, timeOfDay = 12): ActivityTick => ({ dt, x, z, speed, yaw: Math.PI / 2, timeOfDay });
const kind = <K extends ActivityView['kind']>(v: ActivityView, k: K) => { expect(v.kind).toBe(k); return v as Extract<ActivityView, { kind: K }>; };

describe('free drive', () => {
  it('has nothing to show, pin or say', () => {
    const s = system();
    s.start('free', W(100, 400));
    s.tick(tick(O.x + 100, O.z + 400));
    expect(s.view()).toEqual({ kind: 'none' });
    expect(s.markers()).toEqual([]); expect(s.actors()).toEqual([]); expect(s.takeToasts()).toEqual([]);
    s.stop();
    expect(s.active).toBeNull();
  });
});

describe('taxi fares', () => {
  function toPassenger(s: ActivitySystem, timeOfDay = 12) {
    const start = W(400, 400);
    s.start('taxi', start);
    s.tick(tick(start.x, start.z, 5, 0.1, timeOfDay));
    const people = s.actors();
    expect(people.length).toBeGreaterThan(0);
    expect(people.length).toBeLessThanOrEqual(3);
    expect(people.every((p) => p.pose === 'wave')).toBe(true);
    const near = [...people].sort((a, b) => Math.hypot(a.x - start.x, a.z - start.z) - Math.hypot(b.x - start.x, b.z - start.z))[0]!;
    expect(Math.hypot(near.x - start.x, near.z - start.z)).toBeLessThanOrEqual(TARIFF.passengerRadiusM);
    return { near, timeOfDay };
  }

  it('shows people waving within 300 m, pins them, and picks one up by stopping beside them', () => {
    const s = system();
    const { near } = toPassenger(s);
    expect(kind(s.view(), 'taxi')).toMatchObject({ phase: 'seek' });
    expect(s.markers().length).toBeGreaterThan(0);
    s.tick(tick(near.x, near.z, 6)); // driving past does not stop
    expect(kind(s.view(), 'taxi').phase).toBe('seek');
    s.tick(tick(near.x, near.z, 0));
    const v = kind(s.view(), 'taxi');
    expect(v.phase).toBe('haggle');
    expect(v.offer!.fixed).toBeGreaterThan(v.fare);
    expect(v.destination!.name).toBeTruthy();
    expect(v.destination!.nameNe).toContain('ने');
  });

  it('runs the meter from real movement and pays "Fare paid" at the destination, adding to the total', () => {
    const s = system();
    const { near } = toPassenger(s);
    s.tick(tick(near.x, near.z, 0));
    s.choose(1);
    const ride = kind(s.view(), 'taxi');
    expect(ride).toMatchObject({ phase: 'ride', meter: true, fare: TARIFF.flagFall });
    const dest = s.markers()[0]!;
    // drive 1 km in a straight line (10 m per 1 s tick at 36 km/h), then a leg to the destination
    let x = near.x, z = near.z;
    for (let i = 0; i < 100; i++) { x += 10; s.tick(tick(x, z, 10, 1)); }
    const mid = kind(s.view(), 'taxi');
    expect(mid.fare).toBe(meterFare(TARIFF, { distanceM: 1000, waitS: 0, night: false }));
    expect(mid.destination!.distanceM).toBeGreaterThan(0);
    expect(s.paid).toBe(0);
    s.tick(tick(dest.x, dest.z, 0, 0.1));
    expect(s.paid, 'a fare paid counts once').toBe(1);
    const paid = kind(s.view(), 'taxi');
    expect(paid.phase).toBe('paid');
    expect(paid.total).toBeGreaterThan(0); expect(paid.rides).toBe(1);
    const toasts = s.takeToasts();
    expect(toasts.map((t) => t.text)).toContain('Fare paid');
    expect(toasts.find((t) => t.text === 'Fare paid')).toMatchObject({ tone: 'narrative', detail: `NPR ${paid.fare}` });
    expect(s.takeToasts()).toEqual([]);
    // after three seconds the next passengers wave
    s.tick(tick(dest.x, dest.z, 0, 3.1));
    expect(kind(s.view(), 'taxi').phase).toBe('seek');
  });

  it('charges the night surcharge when the ride began after 21:00', () => {
    const s = system();
    const { near } = toPassenger(s, 22);
    s.tick(tick(near.x, near.z, 0, 0.1, 22));
    s.choose(1);
    expect(kind(s.view(), 'taxi')).toMatchObject({ night: true, fare: 21 });
  });

  it('counts waiting while stopped, and a fixed offer the passenger accepts is the price whatever the meter says', () => {
    // find a seed whose passenger accepts: try systems until the haggle is not refused
    for (let seed = 1; seed < 40; seed++) {
      const s = new ActivitySystem({ graph: graph(), places: () => PLACES, routes: () => [], seed });
      const start = W(400, 400);
      s.start('taxi', start); s.tick(tick(start.x, start.z, 5));
      const p = s.actors()[0]!;
      s.tick(tick(p.x, p.z, 0));
      const offer = kind(s.view(), 'taxi').offer!.fixed;
      s.choose(2);
      const v = s.view();
      if (v.kind === 'taxi' && v.phase === 'ride') {
        expect(v).toMatchObject({ meter: false, fare: offer });
        for (let i = 0; i < 600; i++) s.tick(tick(p.x, p.z, 0, 1)); // ten minutes standing still
        expect(kind(s.view(), 'taxi').fare).toBe(offer);
        return;
      }
    }
    throw new Error('no passenger accepted a fixed offer in 40 seeds');
  });

  it('lets a passenger refuse a fixed offer: "Dherai mahango!", they walk off, nobody is charged', () => {
    let refused = false;
    for (let seed = 1; seed < 60 && !refused; seed++) {
      const s = new ActivitySystem({ graph: graph(), places: () => PLACES, routes: () => [], seed });
      const start = W(400, 400);
      s.start('taxi', start); s.tick(tick(start.x, start.z, 5));
      const before = s.actors().length;
      const p = s.actors()[0]!;
      s.tick(tick(p.x, p.z, 0));
      s.choose(2);
      if (kind(s.view(), 'taxi').phase === 'seek') {
        refused = true;
        expect(s.takeToasts().map((t) => t.text)).toContain('Dherai mahango!');
        expect(kind(s.view(), 'taxi').total).toBe(0);
        expect(s.actors().some((a) => a.id === p.id)).toBe(false);
        expect(before).toBeGreaterThan(0);
      }
    }
    expect(refused).toBe(true);
  });

  it('is the same every time for the same seed', () => {
    const a = system(), b = system();
    for (const s of [a, b]) { s.start('taxi', W(400, 400)); s.tick(tick(O.x + 400, O.z + 400, 5)); }
    expect(a.actors()).toEqual(b.actors());
  });

  it('with no named places loaded, nobody waves and the view says why', () => {
    const s = system([]);
    s.start('taxi', W(400, 400)); s.tick(tick(O.x + 400, O.z + 400, 5));
    expect(s.actors()).toEqual([]);
    expect(kind(s.view(), 'taxi')).toMatchObject({ phase: 'seek', noPlaces: true });
  });

  it('keeps the totals across a restart of the activity until stop()', () => {
    const s = system();
    const { near } = toPassenger(s);
    s.tick(tick(near.x, near.z, 0)); s.choose(1);
    const dest = s.markers()[0]!;
    s.tick(tick(dest.x, dest.z, 0));
    const total = kind(s.view(), 'taxi').total;
    s.start('taxi', W(400, 400));
    expect(kind(s.view(), 'taxi').total).toBe(total);
    s.stop();
    s.start('taxi', W(400, 400));
    expect(kind(s.view(), 'taxi').total).toBe(0);
  });
});

describe('momo delivery', () => {
  it('hands over an order at a momo pasal, drains the heat on the clock, and tips by the heat left', () => {
    const s = system();
    const start = W(150, 400);
    s.start('momo', start);
    s.tick(tick(start.x, start.z, 5));
    expect(kind(s.view(), 'momo')).toMatchObject({ phase: 'pickup', heat: 1, restaurant: 'Nice Momo' });
    const pasal = s.markers()[0]!;
    s.tick(tick(pasal.x, pasal.z, 0));
    const v = kind(s.view(), 'momo');
    expect(v.phase).toBe('deliver');
    expect(v.destination!.name).toBeTruthy();
    expect(s.takeToasts().map((t) => t.text)).toContain('Order liyo!');
    // three minutes of driving: half the heat
    for (let i = 0; i < 180; i++) s.tick(tick(pasal.x, pasal.z, 8, 1));
    expect(kind(s.view(), 'momo').heat).toBeCloseTo(0.5, 6);
    expect(kind(s.view(), 'momo').secondsLeft).toBeCloseTo(180, 6);
    const drop = s.markers()[0]!;
    expect(s.paid).toBe(0);
    s.tick(tick(drop.x, drop.z, 0, 0));
    expect(s.paid, 'a delivery made counts once').toBe(1);
    const done = kind(s.view(), 'momo');
    expect(done).toMatchObject({ phase: 'done', tip: 50, deliveries: 1, total: MOMO.baseFee + 50 });
    const toasts = s.takeToasts();
    expect(toasts.find((t) => t.text === 'Momo aayo! Dhanyabad!')).toMatchObject({ tone: 'narrative', detail: 'Tip NPR 50' });
  });

  it('does not spend the heat while the tab is hidden (ticks of 0 s)', () => {
    const s = system();
    const start = W(150, 400);
    s.start('momo', start); s.tick(tick(start.x, start.z, 5));
    const pasal = s.markers()[0]!;
    s.tick(tick(pasal.x, pasal.z, 0));
    for (let i = 0; i < 1000; i++) s.tick(tick(pasal.x, pasal.z, 8, 0));
    expect(kind(s.view(), 'momo').heat).toBe(1);
  });

  it('delivers cold momo with no tip and a smaller fee', () => {
    const s = system();
    const start = W(150, 400);
    s.start('momo', start); s.tick(tick(start.x, start.z, 5));
    const pasal = s.markers()[0]!;
    s.tick(tick(pasal.x, pasal.z, 0));
    for (let i = 0; i < 400; i++) s.tick(tick(pasal.x, pasal.z, 8, 1));
    const drop = s.markers()[0]!;
    s.tick(tick(drop.x, drop.z, 0));
    expect(kind(s.view(), 'momo')).toMatchObject({ phase: 'done', tip: 0, total: Math.round(MOMO.baseFee * 0.5) });
  });

  it('takes the next order after the banner', () => {
    const s = system();
    const start = W(150, 400);
    s.start('momo', start); s.tick(tick(start.x, start.z, 5));
    const pasal = s.markers()[0]!;
    s.tick(tick(pasal.x, pasal.z, 0));
    const drop = s.markers()[0]!;
    s.tick(tick(drop.x, drop.z, 0));
    s.tick(tick(drop.x, drop.z, 0, MOMO.doneS + 0.1));
    expect(kind(s.view(), 'momo')).toMatchObject({ phase: 'pickup', heat: 1 });
  });
});

describe('bus route through the system', () => {
  const route: WorldRoute = { id: 'r9', ref: '5', name: 'Ratna Park - Budhanilkantha', nameNe: 'रत्नपार्क - बुढानिलकण्ठ', kind: 'local', pieces: [], stops: [0, 1, 2].map((i) => ({ id: `n${i}`, name: `Stop ${i}`, nameNe: `स्टप ${i}`, ...W(100 + i * 300, 400) })) };

  it('waits for a route to be loaded, then runs it stop to stop with Latin and Devanagari names', () => {
    let routes: WorldRoute[] = [];
    const s = new ActivitySystem({ graph: graph(), places: () => [], routes: () => routes, seed: 1 });
    const start = W(100, 400);
    s.start('bus', start);
    s.tick(tick(start.x, start.z, 0));
    expect(s.waitingForRoute).toBe(true);
    expect(s.view()).toEqual({ kind: 'none' });
    routes = [route];
    s.tick(tick(start.x, start.z, 5));
    const v = kind(s.view(), 'bus');
    expect(v).toMatchObject({ phase: 'drive', next: 0, route: { ref: '5', nameNe: 'रत्नपार्क - बुढानिलकण्ठ' } });
    expect(v.stops[0]).toEqual({ name: 'Stop 0', nameNe: 'स्टप 0' });
    expect(s.markers()).toHaveLength(2);
    for (let i = 0; i < 3; i++) {
      const stop = route.stops[i]!;
      s.tick(tick(stop.x, stop.z, 0));
      expect(kind(s.view(), 'bus').phase).toBe('dwell');
      s.tick(tick(stop.x, stop.z, 0, 4.1));
    }
    expect(kind(s.view(), 'bus').phase).toBe('done');
    expect(s.takeToasts().map((t) => t.text)).toContain('Route complete');
    expect(s.markers()).toEqual([]);
  });
});

describe('ride share through the system', () => {
  it('accepts a request, drives pickup and drop, and rates', () => {
    const s = system();
    const start = W(400, 400);
    s.start('ride', start);
    s.tick(tick(start.x, start.z, 5, 3));
    const req = kind(s.view(), 'ride');
    expect(req.phase).toBe('request');
    s.choose(1);
    const [pickup, drop] = s.markers();
    s.tick(tick(pickup!.x, pickup!.z, 0));
    for (let i = 0; i < 20; i++) s.tick(tick(pickup!.x, pickup!.z, 8, 1));
    s.tick(tick(drop!.x, drop!.z, 0));
    expect(kind(s.view(), 'ride')).toMatchObject({ phase: 'rate', rides: 1 });
    expect(s.takeToasts().map((t) => t.text)).toContain('Ride done');
    expect(s.paid, 'a ride done counts once').toBe(1);
    s.stop();
    expect(s.paid, 'stop() starts the count again').toBe(0);
  });
});
