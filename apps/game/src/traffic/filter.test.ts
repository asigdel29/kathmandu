import { describe, expect, it } from 'vitest';
import { tileOrigin, type TileId } from '@ktm/geo';
import type { Nav, VehicleType } from '@ktm/schema';
import { NavGraph } from './NavGraph.ts';
import { TrafficSim, type TrafficSpec } from './Traffic.ts';

const T: TileId = 'x14_y17';
const O = tileOrigin(T);
const SPECS: Record<VehicleType, TrafficSpec> = {
  taxi: { length: 4, width: 1.7, maxSpeedKmh: 90 }, tempo: { length: 3.2, width: 1.2, maxSpeedKmh: 45 }, motorbike: { length: 2, width: 0.6, maxSpeedKmh: 80 },
  micro: { length: 4.6, width: 1.7, maxSpeedKmh: 80 }, bus: { length: 9.8, width: 2.45, maxSpeedKmh: 60 }, truck: { length: 7.2, width: 2.35, maxSpeedKmh: 60 },
  scooter: { length: 1.8, width: 0.55, maxSpeedKmh: 55 }, delivery: { length: 2, width: 0.62, maxSpeedKmh: 50 }, rickshaw: { length: 2.6, width: 1.1, maxSpeedKmh: 28 },
  bolero: { length: 3.9, width: 1.75, maxSpeedKmh: 85 }, police: { length: 3.9, width: 1.75, maxSpeedKmh: 95 }, localbus: { length: 6.6, width: 2.1, maxSpeedKmh: 55 },
  ebus: { length: 9, width: 2.45, maxSpeedKmh: 55 }, tractor: { length: 6.4, width: 1.8, maxSpeedKmh: 32 },
};
const node = (x: number, z: number) => ({ id: `n_${Math.round((O.x + x) * 100)}_${Math.round((O.z + z) * 100)}`, x, y: 0, z, border: false });

/** One straight 400 m street, west to east, of the given carriageway width. */
function street(width: number): NavGraph {
  const a = node(100, 400), b = node(500, 400);
  const nav: Nav = { nodes: [a, b], edges: [{ from: a.id, to: b.id, lanes: 2, oneway: true, speed: 50, cls: 'primary', width }] };
  const g = new NavGraph(); g.addTile(T, nav); return g;
}

/** A stopped taxi at 200 m and a vehicle 40 m behind it doing 8 m/s; returns how far each got after 25 s. */
function run(width: number, follower: VehicleType) {
  const g = street(width);
  const sim = new TrafficSim(g, SPECS, { max: 0, random: () => 0.5 });
  const edge = [...g.edges()][0]!;
  const stopped = sim.addCar('taxi', edge, true, 200, 0);
  stopped.maxSpeed = 0; // parked in the lane
  const car = sim.addCar(follower, edge, true, 160, 8);
  let lateral = 0;
  for (let i = 0; i < 25 * 30; i++) { sim.step(1 / 30, { x: O.x + 300, z: O.z + 400 }); lateral = Math.max(lateral, car.lat); }
  return { stoppedS: stopped.s, carS: car.s, lateral, gap: stopped.s - car.s };
}

describe('motorbikes filter past stopped vehicles', () => {
  it('passes a stopped taxi on a wide road, along the kerb, without touching it', () => {
    const r = run(8, 'motorbike');
    expect(r.carS).toBeGreaterThan(r.stoppedS + 5);
    expect(r.lateral).toBeGreaterThan(1); // it moved over to the kerb side to do it
  });

  it('does not pass on a road too narrow to leave room, and queues like any vehicle', () => {
    const r = run(2.4, 'motorbike');
    expect(r.carS).toBeLessThan(r.stoppedS);
    expect(r.lateral).toBe(0);
  });

  it('keeps a car behind the stopped taxi', () => {
    const r = run(8, 'taxi');
    expect(r.carS).toBeLessThan(r.stoppedS);
    expect(r.gap).toBeGreaterThan(0.5);
  });

  it('returns to the lane centre once past', () => {
    const g = street(8);
    const sim = new TrafficSim(g, SPECS, { max: 0, random: () => 0.5 });
    const edge = [...g.edges()][0]!;
    sim.addCar('taxi', edge, true, 150, 0).maxSpeed = 0;
    const bike = sim.addCar('motorbike', edge, true, 110, 8);
    for (let i = 0; i < 40 * 30; i++) sim.step(1 / 30, { x: O.x + 300, z: O.z + 400 });
    expect(bike.s).toBeGreaterThan(200);
    expect(bike.lat).toBe(0);
  });
});
