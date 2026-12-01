import { describe, expect, it } from 'vitest';
import { BoatSim } from './boat.ts';
import { WaterField } from './waterField.ts';

const rect = (x0: number, z0: number, x1: number, z1: number, y = 3): number[] => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];
const pond = (half = 50): WaterField => { const w = new WaterField(); w.setTile('p', new Float32Array(rect(-half, -half, half, half, 4))); return w; };
const run = (b: BoatSim, s: number, input: { row: boolean; back: boolean; turn: number }) => { for (let t = 0; t < s; t += 1 / 60) b.step(1 / 60, input); };

describe('BoatSim', () => {
  it('rows along its heading and stays on the water', () => {
    const b = new BoatSim('dunga', pond(), 0, -30, 0);
    run(b, 6, { row: true, back: false, turn: 0 });
    expect(b.z).toBeGreaterThan(-25);
    expect(Math.abs(b.x)).toBeLessThan(0.01);
    expect(b.level).toBe(4);
  });

  it('is stopped by a bank it meets square: the hull stays in the water and the way is lost', () => {
    const w = pond(); const b = new BoatSim('dunga', w, 0, 0, 0);
    let bumped = false;
    for (let t = 0; t < 40; t += 1 / 60) { b.step(1 / 60, { row: true, back: false, turn: 0 }); bumped ||= b.bumped; for (const [x, z] of b.hull(b.x, b.z, b.yaw)) expect(w.contains(x, z)).toBe(true); }
    expect(bumped).toBe(true);
    expect(b.z).toBeLessThanOrEqual(50 - b.length / 2 + 0.01);
    expect(b.z).toBeGreaterThan(50 - b.length / 2 - 1.5);
    expect(b.speed).toBeLessThan(1.0);
  });

  it('slides along a bank it meets at a slant instead of sticking', () => {
    const w = pond(); const b = new BoatSim('dunga', w, 0, 44, 0.5);
    run(b, 3, { row: true, back: false, turn: 0 });
    const z0 = b.z, x0 = b.x;
    run(b, 6, { row: true, back: false, turn: 0 });
    for (const [x, z] of b.hull(b.x, b.z, b.yaw)) expect(w.contains(x, z)).toBe(true);
    expect(b.x - x0).toBeGreaterThan(2); // it kept moving sideways along the bank
    expect(b.z).toBeLessThanOrEqual(z0 + 1);
  });

  it('turns left on a positive turn, more quickly with way on, and cannot swing its hull into a bank', () => {
    const b = new BoatSim('dunga', pond(), 0, 0, 0);
    run(b, 3, { row: true, back: false, turn: 1 });
    expect(b.yaw).toBeGreaterThan(0.5);
    expect(b.vx).toBeGreaterThan(0); // left of +z is +x
    const tight = new BoatSim('dunga', pond(3), 0, 0, 0);
    run(tight, 8, { row: false, back: false, turn: 1 });
    for (const [x, z] of tight.hull(tight.x, tight.z, tight.yaw)) expect(Math.abs(x) <= 3 && Math.abs(z) <= 3).toBe(true);
  });

  it('is carried downstream by a river and rows against it more slowly than with it', () => {
    const w = new WaterField();
    const tris: number[] = [];
    for (let i = -20; i < 20; i++) tris.push(...rect(-9, i * 20, 9, i * 20 + 20));
    w.setTile('r', new Float32Array(tris));
    w.outlet = { x: 0, z: 1e5 };
    const drift = new BoatSim('pedal', w, 0, 0, 0);
    run(drift, 10, { row: false, back: false, turn: 0 });
    expect(drift.z).toBeGreaterThan(4);
    expect(drift.vz).toBeGreaterThan(0.3);
    const down = new BoatSim('dunga', w, 0, -150, 0), up = new BoatSim('dunga', w, 0, 150, Math.PI);
    run(down, 20, { row: true, back: false, turn: 0 }); run(up, 20, { row: true, back: false, turn: 0 });
    expect(down.z + 150).toBeGreaterThan(150 - up.z);
  });
});
