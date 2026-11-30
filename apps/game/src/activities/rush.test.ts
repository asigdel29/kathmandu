import { describe, expect, it } from 'vitest';
import { lonLatToLocal } from '@ktm/geo';
import type { Nav, VehicleType } from '@ktm/schema';
import { tileOrigin, type TileId } from '@ktm/geo';
import { NavGraph } from '../traffic/NavGraph.ts';
import { TrafficSim, type TrafficSpec } from '../traffic/Traffic.ts';
import { JUNCTIONS, rushHour, spawnWeightAt, trafficDensity } from './rush.ts';

describe('trafficDensity', () => {
  it('is 0.4 at 03:00, 1.0 at 09:30 and 18:00, and about 0.7 at midday', () => {
    expect(trafficDensity(3)).toBeCloseTo(0.4, 10);
    expect(trafficDensity(9.5)).toBeCloseTo(1, 10);
    expect(trafficDensity(18)).toBeCloseTo(1, 10);
    for (const t of [12, 12.5, 13]) expect(Math.abs(trafficDensity(t) - 0.7)).toBeLessThanOrEqual(0.05);
  });

  it('is continuous across midnight and wraps any time into the day', () => {
    expect(trafficDensity(23.999)).toBeCloseTo(trafficDensity(0), 2);
    expect(trafficDensity(27)).toBeCloseTo(trafficDensity(3), 10);
    expect(trafficDensity(-5.5)).toBeCloseTo(trafficDensity(18.5), 10);
  });

  it('never leaves 0.4..1 and is lowest at 03:00', () => {
    let lo = Infinity, hi = -Infinity, at = 0;
    for (let t = 0; t < 24; t += 0.05) { const d = trafficDensity(t); if (d < lo) { lo = d; at = t; } hi = Math.max(hi, d); }
    expect(lo).toBeGreaterThanOrEqual(0.4 - 1e-9); expect(hi).toBeLessThanOrEqual(1 + 1e-9);
    expect(at).toBeCloseTo(3, 1);
  });
});

describe('junction weights', () => {
  it('weights Koteshwor, Kalanki and Chabahil above every other place, easing back to 1', () => {
    for (const j of JUNCTIONS) {
      const p = lonLatToLocal(j.lon, j.lat);
      expect(spawnWeightAt(p.x, p.z)).toBe(j.weight);
      expect(spawnWeightAt(p.x + 3 * j.radiusM, p.z)).toBe(1);
      const mid = spawnWeightAt(p.x + 1.5 * j.radiusM, p.z);
      expect(mid).toBeGreaterThan(1); expect(mid).toBeLessThan(j.weight);
    }
    const centre = lonLatToLocal(85.3141, 27.7068);
    expect(spawnWeightAt(centre.x, centre.z)).toBe(1);
  });
});

const T: TileId = 'x14_y17';
const O = tileOrigin(T);
const SPECS: Record<VehicleType, TrafficSpec> = {
  taxi: { length: 4, width: 1.7, maxSpeedKmh: 90 }, tempo: { length: 3.2, width: 1.2, maxSpeedKmh: 45 }, motorbike: { length: 2, width: 0.6, maxSpeedKmh: 80 },
  micro: { length: 4.6, width: 1.7, maxSpeedKmh: 80 }, bus: { length: 9.8, width: 2.45, maxSpeedKmh: 60 }, truck: { length: 7.2, width: 2.35, maxSpeedKmh: 60 },
  scooter: { length: 1.8, width: 0.55, maxSpeedKmh: 55 }, delivery: { length: 2, width: 0.62, maxSpeedKmh: 50 }, rickshaw: { length: 2.6, width: 1.1, maxSpeedKmh: 28 },
  bolero: { length: 3.9, width: 1.75, maxSpeedKmh: 85 }, police: { length: 3.9, width: 1.75, maxSpeedKmh: 95 }, localbus: { length: 6.6, width: 2.1, maxSpeedKmh: 55 },
  ebus: { length: 9, width: 2.45, maxSpeedKmh: 55 }, tractor: { length: 6.4, width: 1.8, maxSpeedKmh: 32 },
};
const rng = (seed = 1) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; };
const node = (x: number, z: number) => ({ id: `n_${Math.round((O.x + x) * 100)}_${Math.round((O.z + z) * 100)}`, x, y: 0, z, border: false });
const edge = (a: { id: string }, b: { id: string }) => ({ from: a.id, to: b.id, lanes: 2, oneway: false, speed: 25, cls: 'residential', width: 8 });
function gridGraph(): NavGraph {
  const nodes = [], edges = [];
  const at = (i: number, j: number) => node(100 + i * 100, 100 + j * 100);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { nodes.push(at(i, j)); if (i < 5) edges.push(edge(at(i, j), at(i + 1, j))); if (j < 5) edges.push(edge(at(i, j), at(i, j + 1))); }
  const nav: Nav = { nodes, edges };
  const g = new NavGraph(); g.addTile(T, nav); return g;
}

describe('rush hour in the traffic sim', () => {
  const settle = (hour: number) => {
    const sim = new TrafficSim(gridGraph(), SPECS, { max: 60, random: rng(7), density: rushHour(() => hour).density });
    const player = { x: O.x + 350, z: O.z + 350 };
    for (let i = 0; i < 600; i++) sim.step(1 / 30, player);
    return sim.cars.length;
  };

  it('holds fewer vehicles at 03:00 than at 09:30, with the same seed', () => {
    const night = settle(3), peak = settle(9.5);
    expect(peak).toBeGreaterThan(night);
    expect(night).toBeLessThanOrEqual(Math.round(60 * 0.4));
    expect(peak).toBeGreaterThanOrEqual(Math.round(60 * 0.9));
  });

  it('does not remove vehicles when the density falls, it stops replacing them', () => {
    let d = 1;
    const sim = new TrafficSim(gridGraph(), SPECS, { max: 40, random: rng(5), density: () => d });
    const player = { x: O.x + 350, z: O.z + 350 };
    for (let i = 0; i < 400; i++) sim.step(1 / 30, player);
    const full = sim.cars.length;
    d = 0.25;
    sim.step(1 / 30, player);
    expect(sim.cars.length).toBe(full);
  });

  it('spawns more near a weighted junction than elsewhere', () => {
    const count = (weight: (x: number, z: number) => number) => {
      let near = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const sim = new TrafficSim(gridGraph(), SPECS, { max: 12, random: rng(seed), spawnWeight: weight });
        sim.step(1 / 30, { x: O.x + 350, z: O.z + 350 });
        for (const c of sim.cars) if (Math.hypot(c.x - (O.x + 100), c.z - (O.z + 100)) < 150) near++;
      }
      return near;
    };
    const heavy = count((x, z) => (Math.hypot(x - (O.x + 100), z - (O.z + 100)) < 150 ? 8 : 1));
    expect(heavy).toBeGreaterThan(count(() => 1));
  });
});
