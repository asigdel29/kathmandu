import { describe, expect, it } from 'vitest';
import { Flock, GLIDER, GliderSim, PIGEON, PerchField, PigeonSim, SCATTER_M, glideSink, wingAngle, type Perch, type Sky } from './flight.ts';

const flat = (over: Partial<Sky> = {}): Sky => ({ groundY: () => 0, gradient: () => ({ x: 0, z: 0 }), thermals: [], wind: { x: 1, z: 0 }, windSpeed: 0, sunward: { x: -1, z: 0 }, ...over });
const fly = (g: GliderSim, s: number, sky: Sky, input = { turn: 0, fast: false, brake: false }) => { for (let t = 0; t < s; t += 1 / 60) g.step(1 / 60, input, sky); };

describe('paraglider', () => {
  it('glides about 8 to 1 in still air at trim speed', () => {
    const g = new GliderSim(0, 0, 600, 0);
    fly(g, 8, flat()); // settle onto trim
    const x0 = g.z, y0 = g.y;
    fly(g, 40, flat());
    const ratio = (g.z - x0) / (y0 - g.y);
    expect(ratio).toBeGreaterThan(7);
    expect(ratio).toBeLessThan(9.5);
  });

  it('has the least sink at trim, more with the speed bar or the brakes', () => {
    expect(glideSink(GLIDER.trim)).toBeCloseTo(GLIDER.sinkTrim, 9);
    expect(glideSink(GLIDER.fast)).toBeGreaterThan(glideSink(GLIDER.trim));
    expect(glideSink(GLIDER.slow)).toBeGreaterThan(glideSink(GLIDER.trim));
    const a = new GliderSim(0, 0, 900, 0), b = new GliderSim(0, 0, 900, 0);
    fly(a, 20, flat(), { turn: 0, fast: true, brake: false }); fly(b, 20, flat());
    expect(a.z).toBeGreaterThan(b.z);
    expect(a.y).toBeLessThan(b.y);
  });

  it('climbs in the core of a thermal and sinks outside it', () => {
    const sky = flat({ thermals: [{ x: 0, z: 200, radius: 70, strength: 3, base: 500 }] });
    const inCore = new GliderSim(0, 200, 300, 0);
    inCore.speed = GLIDER.trim;
    for (let t = 0; t < 3; t += 1 / 60) inCore.step(1 / 60, { turn: 0, fast: false, brake: false }, sky);
    expect(inCore.air).toBeGreaterThan(2);
    expect(inCore.vy).toBeGreaterThan(0.5);
    const outside = new GliderSim(900, 900, 300, 0);
    fly(outside, 3, sky);
    expect(outside.vy).toBeLessThan(-0.9);
    // circling in the core gains height (the point of a thermal)
    const circler = new GliderSim(-30, 200, 300, 0);
    const y0 = circler.y;
    fly(circler, 40, sky, { turn: 1, fast: false, brake: false });
    expect(circler.y).toBeGreaterThan(y0 + 10);
  });

  it('turns left on a positive turn and costs a little height doing it', () => {
    const a = new GliderSim(0, 0, 900, 0), b = new GliderSim(0, 0, 900, 0);
    fly(a, 10, flat(), { turn: 1, fast: false, brake: false }); fly(b, 10, flat());
    expect(a.yaw).toBeGreaterThan(0.3);
    expect(a.y).toBeLessThan(b.y);
  });

  it('gains height on a windward, sunlit slope', () => {
    const slope = flat({ groundY: (x) => Math.max(0, x * 0.4 + 200), gradient: () => ({ x: 0.4, z: 0 }), wind: { x: 1, z: 0 }, windSpeed: 7, sunward: { x: -1, z: 0 } });
    const g = new GliderSim(-300, 0, 80, Math.PI / 2); // heading +x, into the hill
    g.step(1 / 60, { turn: 0, fast: false, brake: false }, slope);
    expect(g.air).toBeGreaterThan(0.5);
  });

  it('lands where it touches the ground, flat or rough, and stays down', () => {
    const g = new GliderSim(0, 0, 30, 0);
    fly(g, 60, flat());
    expect(g.landed).toBe(true);
    expect(g.rough).toBe(false);
    expect(g.y).toBeCloseTo(0.2, 6);
    const z = g.z; fly(g, 3, flat()); expect(g.z).toBe(z);
    const steep = new GliderSim(0, 0, 30, 0);
    fly(steep, 60, flat({ gradient: () => ({ x: 0.6, z: 0 }) }));
    expect(steep.landed && steep.rough).toBe(true);
  });
});

const roof: Perch = { x: 10, y: 8, z: 10, kind: 'roof', r: 2 };
const tier: Perch = { x: 40, y: 14, z: 0, kind: 'tier', r: 2 };

describe('perches', () => {
  it('finds perches near a point, nearest first, within a height band, and forgets a source that is replaced', () => {
    const f = new PerchField();
    f.set('a', [roof, tier]);
    expect(f.count).toBe(2);
    expect(f.near(12, 10, 5).map((p) => p.kind)).toEqual(['roof']);
    expect(f.near(0, 0, 100).map((p) => p.kind)).toEqual(['roof', 'tier']);
    expect(f.near(10, 10, 5, 30, 2)).toEqual([]);
    f.set('a', [tier]);
    expect(f.near(10, 10, 5)).toEqual([]);
    f.remove('a');
    expect(f.count).toBe(0);
  });
});

const sky = { groundY: () => 0 };
describe('pigeon', () => {
  it('flaps to level flight, climbs with strong flaps, and sinks in a glide', () => {
    const p = new PigeonSim(0, 0, 20, 0);
    for (let t = 0; t < 2; t += 1 / 60) p.step(1 / 60, { flap: true, climb: false, brake: false, turn: 0 }, sky);
    expect(Math.abs(p.vy)).toBeLessThan(0.6);
    const y1 = p.y;
    for (let t = 0; t < 2; t += 1 / 60) p.step(1 / 60, { flap: true, climb: true, brake: false, turn: 0 }, sky);
    expect(p.y).toBeGreaterThan(y1 + 4);
    const y2 = p.y;
    for (let t = 0; t < 6; t += 1 / 60) p.step(1 / 60, { flap: false, climb: false, brake: false, turn: 0 }, sky);
    expect(p.y).toBeLessThan(y2 - 1);
    expect(p.flapping).toBe(false);
  });

  it('never goes through the ground', () => {
    const p = new PigeonSim(0, 0, 3, 0);
    for (let t = 0; t < 10; t += 1 / 60) p.step(1 / 60, { flap: false, climb: false, brake: false, turn: 0 }, sky);
    expect(p.y).toBeGreaterThanOrEqual(PIGEON.minAgl - 1e-9);
  });

  it('settles on a perch it comes in slowly to, sits wings folded, and takes off again on a flap', () => {
    const f = new PerchField(); f.set('r', [roof]);
    const p = new PigeonSim(10, 7.9, 9, 0);
    p.x = 9.2; p.z = 8.8; p.y = 8.3; p.speed = 3;
    let perched = false;
    for (let t = 0; t < 3 && !perched; t += 1 / 60) { p.step(1 / 60, { flap: false, climb: false, brake: true, turn: 0 }, sky, f); perched = p.justPerched; }
    expect(perched).toBe(true);
    expect(p.perch).toBe(roof);
    expect([p.x, p.y, p.z]).toEqual([10, 8, 10]);
    expect(wingAngle(0, false, true)).toBeLessThan(-0.2); // lowered, never a vertical sliver
    p.step(1 / 60, { flap: false, climb: false, brake: false, turn: 0 }, sky, f);
    expect(p.perch).toBe(roof);
    p.step(1 / 60, { flap: true, climb: false, brake: false, turn: 0 }, sky, f);
    expect(p.justLeft).toBe(true);
    expect(p.perch).toBeNull();
    for (let t = 0; t < 1; t += 1 / 60) p.step(1 / 60, { flap: true, climb: true, brake: false, turn: 0 }, sky, f);
    expect(p.y).toBeGreaterThan(9);
  });

  it('does not perch while flying fast past a perch', () => {
    const f = new PerchField(); f.set('r', [roof]);
    const p = new PigeonSim(10, 0, 8, 0); p.z = 5; p.speed = 9;
    for (let t = 0; t < 1; t += 1 / 60) { p.step(1 / 60, { flap: true, climb: false, brake: false, turn: 0 }, sky, f); expect(p.perch).toBeNull(); }
  });

  it('swings the wings through a full beat while flapping, and folds them on a perch', () => {
    let lo = 9, hi = -9;
    for (let i = 0; i <= 20; i++) { const a = wingAngle(i / 20, true, false); lo = Math.min(lo, a); hi = Math.max(hi, a); }
    expect(hi).toBeGreaterThan(0.6); expect(lo).toBeLessThan(-0.6);
    expect(wingAngle(0.5, false, false)).toBeGreaterThan(0);
  });
});

describe('the flock', () => {
  const perches: Perch[] = Array.from({ length: 6 }, (_, i) => ({ x: i * 12, y: 10, z: 0, kind: 'roof' as const, r: 2 }));
  it('sits until the player comes near, then bursts away from him', () => {
    const f = new Flock(perches, 3);
    f.update(1, { x: 200, y: 10, z: 0 });
    expect(f.perchedCount).toBe(6);
    f.update(0.1, { x: -3, y: 10, z: 0 });
    expect(f.scatteredNow).toBeGreaterThan(0);
    expect(f.birds[0]!.state).toBe('scattered');
    expect(Math.hypot(f.birds[1]!.x + 3, f.birds[1]!.z)).toBeGreaterThan(SCATTER_M); // the second perch is out of reach
    expect(f.birds[1]!.state).toBe('perched');
  });

  it('wheels round for a few seconds and comes back to settle, all of them, after the player has gone', () => {
    const f = new Flock(perches, 3);
    f.update(0.1, { x: 30, y: 10, z: 0 });
    const away = f.birds.filter((b) => b.state === 'scattered').length;
    expect(away).toBeGreaterThan(0);
    for (let t = 0; t < 40; t += 0.1) f.update(0.1, { x: 5000, y: 10, z: 0 });
    expect(f.perchedCount).toBe(6);
    for (const b of f.birds) expect([b.x, b.y, b.z]).toEqual([b.perch.x, b.perch.y, b.perch.z]);
  });
});
