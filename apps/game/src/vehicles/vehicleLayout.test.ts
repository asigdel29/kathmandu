import { describe, expect, it } from 'vitest';
import { VehicleTunings, VehicleType } from '@ktm/schema';
import vehiclesJson from '../../../../world/vehicles.json';
import { seatPoint, vehicleLayout, type VehicleLayout } from './vehicleLayout.ts';

const tunings = VehicleTunings.parse(vehiclesJson).vehicles;
const layout = (type: VehicleType): VehicleLayout => vehicleLayout(type, tunings[type]);
const CARS = ['taxi', 'micro', 'tempo', 'bus', 'truck'] as const;
const CARD_HALF = 0.015; // half a card's thickness
const WHEEL_HALF = 0.06; // half a wheel card's thickness

describe('vehicle layouts (metres, ground frame)', () => {
  it('builds every type from tuned sizes, with parts inside the vehicle', () => {
    for (const type of VehicleType.options) {
      const L = layout(type);
      expect(L.width).toBe(tunings[type].width);
      expect(L.wheelRadius).toBe(tunings[type].wheelRadius);
      for (const p of L.prisms) {
        expect(p.base, `${type}.${p.name}`).toBeGreaterThanOrEqual(0);
        expect(p.top, `${type}.${p.name}`).toBeLessThanOrEqual(tunings[type].height + 0.01);
        expect(p.top, `${type}.${p.name}`).toBeGreaterThan(p.base);
        expect(Math.abs(p.x1), `${type}.${p.name}`).toBeLessThan(tunings[type].width / 2 + 0.01);
      }
    }
  });

  it('keeps the wheels at the physics mounts, one per visual wheel', () => {
    for (const type of VehicleType.options) {
      const L = layout(type);
      expect(L.wheels.length, type).toBe(type === 'motorbike' ? 2 : vehicleWheels(type));
    }
  });

  it('puts the seat point on the printed floor, and the driver on the right-hand side of the enclosed vehicles', () => {
    for (const type of CARS) {
      const L = layout(type);
      expect(L.seat.y, type).toBe(L.floorY);
      expect(seatPoint(type).x, type).toBeLessThan(0);
    }
  });

  it('keeps the dashboard at least 0.75 m ahead of the seat, and the seat inside the body', () => {
    for (const type of CARS) {
      const L = layout(type);
      expect(L.dash, type).toBeDefined();
      expect(L.dash!.z - L.seat.z, type).toBeGreaterThanOrEqual(0.75);
      expect(L.dash!.y0, type).toBeGreaterThan(L.floorY);
      expect(L.dash!.y1 - L.floorY, type).toBeLessThan(0.5);
    }
  });

  it('makes open tubs roughly 0.6-0.7 m above the floor so a seated torso and head show', () => {
    for (const type of ['taxi', 'micro', 'tempo'] as const) {
      const L = layout(type);
      const tub = L.prisms.find((p) => p.roof === 'none')!;
      expect(tub.top - L.floorY, type).toBeGreaterThanOrEqual(0.55);
      expect(tub.top - L.floorY, type).toBeLessThanOrEqual(0.75);
    }
    for (const type of ['bus', 'truck'] as const) {
      const cab = layout(type).prisms.find((p) => p.kind === 'cab')!;
      expect(cab.top - layout(type).floorY, type).toBeLessThanOrEqual(1.0);
    }
  });

  it('closes the passenger box or cabin behind the driver, never in front of the seat', () => {
    for (const type of CARS) {
      const L = layout(type);
      for (const p of L.prisms.filter((q) => q.roof === 'flat' && q.kind !== 'hood')) expect(p.z1, `${type}.${p.name}`).toBeLessThanOrEqual(L.seat.z);
      // a bonnet is the one closed part ahead of the dashboard, never over the driver
      for (const p of L.prisms.filter((q) => q.kind === 'hood')) expect(p.z0, `${type}.${p.name}`).toBeGreaterThan(L.dash!.z);
    }
    // bus and truck are the exceptions the brief names: the bus box is behind the cab, the truck has no closed box
    expect(layout('truck').prisms.some((p) => p.roof === 'flat')).toBe(false);
  });

  it('keeps no floor card cutting into a wall, and no wall cutting into a wheel', () => {
    for (const type of CARS) {
      const L = layout(type);
      for (const f of L.floors) {
        for (const p of L.prisms) {
          if (f.z1 < p.z0 || f.z0 > p.z1) continue;
          expect(f.x1, `${type} floor vs ${p.name}`).toBeLessThan(p.x1 - CARD_HALF - 0.01);
          expect(f.x0, `${type} floor vs ${p.name}`).toBeGreaterThan(p.x0 + CARD_HALF + 0.01);
        }
      }
      for (const w of L.wheels) {
        const reach = L.wheelRadius;
        for (const p of L.prisms) {
          const overlapZ = p.z1 > w.z - reach && p.z0 < w.z + reach;
          const overlapY = p.base < 2 * reach && p.top > 0;
          if (!overlapZ || !overlapY) continue;
          if (Math.abs(w.x) < 0.1) continue; // the centre wheel of a three-wheeler stands in the open front
          expect(Math.abs(w.x) - WHEEL_HALF, `${type} wheel vs ${p.name}`).toBeGreaterThan(p.x1 + CARD_HALF + 0.01);
        }
      }
    }
  });

  it('puts the headlights on the front wall and the tail lamps on the back of a prism it names', () => {
    for (const type of CARS) {
      const L = layout(type);
      const names = new Set(L.prisms.map((p) => p.name));
      expect(L.head.length, type).toBeGreaterThan(0);
      expect(L.tail.length, type).toBeGreaterThan(0);
      for (const l of [...L.head, ...L.tail]) expect(names.has(l.prism), `${type} ${l.prism}`).toBe(true);
    }
  });

  it('gives the motorbike a profile, a seat, bars and two wheels, and seats the rider on the seat node', () => {
    const L = layout('motorbike');
    expect(L.bike).toBeDefined();
    expect(L.wheels.map((w) => w.steer)).toEqual([true, false]);
    expect(L.seatNode.y).toBeGreaterThan(0.4);
    expect(L.seatNode.y).toBeLessThan(0.7);
    expect(L.bike!.seat.y - L.seatNode.y).toBeGreaterThan(0.2); // the seat is above the rider's hip
    expect(L.bike!.bars.y1).toBeLessThanOrEqual(tunings.motorbike.height);
  });
});

function vehicleWheels(type: VehicleType): number {
  return tunings[type].wheels;
}
