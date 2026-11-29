import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { armFold, armRise, armStanding, bakeTile, chooseVariants, NEVER } from './bake.ts';
import { groupBuildings } from './groups.ts';
import { bakeRiseCurves, CURVE_HZ, CURVE_N, flapAt, foldDelays, lidDrop, MAX_STAGGER_S, riseDelays, STAGGER_S, wallPose, WALL_LIFT_M } from './rise.ts';
import { VARIANTS } from './prints.ts';
import { syntheticTile, type SyntheticBuilding } from './testing.ts';

/** A street of ten buildings along x at z = 0..8, 12 m apart, plus one far off to the side. */
const STREET: SyntheticBuilding[] = Array.from({ length: 10 }, (_, i) => ({ x: i * 12, z: 0, w: 10, d: 8, levels: 3, style: i % 3 }));

describe('the rise curve (the kit flap spring, baked)', () => {
  const { rise, fold } = bakeRiseCurves();
  it('overshoots 8-15 % once and is still by about 1 s', () => {
    let peak = 0, peakAt = 0;
    rise.forEach((p, i) => { if (p > peak) { peak = p; peakAt = i / CURVE_HZ; } });
    expect(peak).toBeGreaterThan(1.08);
    expect(peak).toBeLessThan(1.15);
    expect(peakAt).toBeLessThan(0.5);
    // after 1.1 s every sample is within 1 % of upright
    for (let i = Math.round(1.1 * CURVE_HZ); i < CURVE_N; i++) expect(Math.abs(rise[i]! - 1)).toBeLessThan(0.01);
    expect(rise[0]).toBeLessThan(0.1);
  });
  it('quivers: more than one reversal after the first peak, then settles', () => {
    let reversals = 0;
    for (let i = 2; i < CURVE_N; i++) { const a = rise[i - 1]! - rise[i - 2]!, b = rise[i]! - rise[i - 1]!; if (a * b < 0 && Math.abs(rise[i]! - 1) > 1e-4) reversals++; }
    expect(reversals).toBeGreaterThanOrEqual(2);
  });
  it('falls from upright to flat and stays there', () => {
    expect(fold[0]).toBeGreaterThan(0.9);
    expect(fold[CURVE_N - 1]).toBe(0);
    expect(Math.min(...fold)).toBeGreaterThanOrEqual(0);
  });
  it('flapAt interpolates and clamps', () => {
    expect(flapAt(rise, -1, 0)).toBe(0);
    expect(flapAt(rise, 99, 0)).toBe(rise[CURVE_N - 1]);
    expect(flapAt(rise, 0.5 / CURVE_HZ, 0)).toBeCloseTo(rise[0]! * 0.5, 2);
  });
});

describe('rise order (nearest first)', () => {
  const centres = STREET.map((b) => ({ cx: b.x + b.w / 2, cz: b.z + b.d / 2 }));
  it('the building nearest the hero rises first, the rest in order of distance, 0.07 s apart', () => {
    const d = riseDelays(centres, 3 * 12 + 5, 4);
    const order = [...d.keys()].sort((a, b) => d[a]! - d[b]!);
    expect(order[0]).toBe(3);
    // distance never decreases along the order
    const dist = (i: number) => Math.hypot(centres[i]!.cx - 41, centres[i]!.cz - 4);
    for (let i = 1; i < order.length; i++) expect(dist(order[i]!)).toBeGreaterThanOrEqual(dist(order[i - 1]!) - 1e-9);
    expect(d[order[0]!]).toBe(0);
    for (let i = 1; i < order.length; i++) expect(d[order[i]!]! - d[order[i - 1]!]!).toBeCloseTo(STAGGER_S, 5);
  });
  it('keeps the whole stagger within MAX_STAGGER_S however many buildings there are', () => {
    const many = Array.from({ length: 4000 }, (_, i) => ({ cx: (i % 80) * 10, cz: Math.floor(i / 80) * 10 }));
    const d = riseDelays(many, 400, 250);
    expect(Math.max(...d)).toBeLessThanOrEqual(MAX_STAGGER_S + 1e-6);
    expect(d[Array.from(d.keys()).sort((a, b) => Math.hypot(many[a]!.cx - 400, many[a]!.cz - 250) - Math.hypot(many[b]!.cx - 400, many[b]!.cz - 250))[0]!]).toBe(0);
  });
  it('folds in the exact reverse: the building that rose last falls first', () => {
    const d = riseDelays(centres, 0, 0), f = foldDelays(d);
    const first = [...d.keys()].sort((a, b) => d[a]! - d[b]!);
    expect(f[first[0]!]).toBe(Math.max(...d));
    expect(f[first.at(-1)!]).toBe(0);
  });
  it('is deterministic: equal distances break by index', () => {
    const tie = [{ cx: -5, cz: 0 }, { cx: 5, cz: 0 }, { cx: 0, cz: 5 }];
    expect(Array.from(riseDelays(tie, 0, 0))).toEqual(Array.from(riseDelays(tie, 0, 0)));
    expect(Array.from(riseDelays(tie, 0, 0))).toEqual([0, STAGGER_S, 2 * STAGGER_S].map(Math.fround));
  });
});

describe('a synthetic tile: grouping, bake, arm and fold', () => {
  const build = () => bakeTile(syntheticTile(STREET), 1000, 2000)!;
  it('finds every building in the two meshes', () => {
    const g = groupBuildings(...(() => { const [w, r] = syntheticTile(STREET); return [{ geometry: w!.geometry, matrix: w!.matrixWorld }, { geometry: r!.geometry, matrix: r!.matrixWorld }] as const; })());
    expect(g.groups.length).toBe(STREET.length);
    expect(g.groups[0]!.height).toBeCloseTo(3 * 3.1 + 0.6, 4);
    expect(g.groups[0]!.baseY).toBe(0);
    expect(g.groups[0]!.cx).toBeCloseTo(5, 4);
    expect(g.groups.every((b) => !b.pitched)).toBe(true);
    // every vertex belongs to a building
    expect(g.wallIds.every((id) => id >= 0)).toBe(true);
    expect(g.roofIds.every((id) => id >= 0)).toBe(true);
  });
  it('gives neighbours of one style different print variants (twins apart)', () => {
    const same = Array.from({ length: 5 }, (_, i) => ({ cx: i * 10, cz: 0, style: 1, id: i, baseY: 0, radius: 5, height: 9.9, pitched: false, vertices: 24 }));
    const { variants } = chooseVariants(same);
    expect(new Set(variants).size).toBe(5);
    expect(Math.max(...variants)).toBeLessThan(VARIANTS);
  });
  it('writes variant, eave height, base and a seed per vertex', () => {
    const b = build();
    const bld = b.walls!.geometry.getAttribute('_bld') as THREE.BufferAttribute;
    expect(bld.count).toBe(b.walls!.geometry.getAttribute('position').count);
    expect(bld.getY(0)).toBeCloseTo(9.9, 4);
    expect(bld.getX(0)).toBeGreaterThanOrEqual(0);
    expect(bld.getX(0)).toBeLessThan(VARIANTS);
  });
  it('arms the nearest building first on the rise clock and writes no fold', () => {
    const b = build();
    armRise(b, 1000 + 41, 2000 + 4, 10, 0);
    const bld = b.walls!.geometry.getAttribute('_bld') as THREE.BufferAttribute;
    // the vertices of building 3 (its centre is nearest the hero) start at t = 10; the others later by their rank
    const startOf = (id: number) => { for (let i = 0; i < b.grouping.wallIds.length; i++) if (b.grouping.wallIds[i] === id) return bld.getZ(i); return NaN; };
    expect(startOf(3)).toBeCloseTo(10, 5);
    const starts = STREET.map((_, i) => startOf(i));
    expect(Math.min(...starts)).toBeCloseTo(10, 5);
    expect(starts.every((s) => s >= 10)).toBe(true);
    expect(bld.getW(0)).toBe(NEVER);
    // the roofs rise with their walls: the same start per building
    const rbld = b.roofs!.geometry.getAttribute('_bld') as THREE.BufferAttribute;
    for (let i = 0; i < b.grouping.roofIds.length; i++) expect(rbld.getZ(i)).toBeCloseTo(startOf(b.grouping.roofIds[i]!), 5);
    expect(b.endsAt).toBeGreaterThan(10 + Math.max(...b.riseDelay) + 1);
  });
  it('folds the farthest first, ends after the last has landed, and standing tiles never fold', () => {
    const b = build();
    armRise(b, 1000, 2000, 0, 0);
    const end = armFold(b, 5);
    const bld = b.walls!.geometry.getAttribute('_bld') as THREE.BufferAttribute;
    const folds = new Map<number, number>();
    b.grouping.wallIds.forEach((id, i) => folds.set(id, bld.getW(i)));
    const farthest = [...folds.entries()].sort((a, c) => a[1] - c[1])[0]![0];
    expect(folds.get(farthest)).toBeCloseTo(5, 5);
    expect(end).toBeGreaterThan(Math.max(...folds.values()));
    expect(b.folding).toBe(true);
    armStanding(b);
    expect(bld.getW(0)).toBe(NEVER);
  });
});

describe('the pose of a folding wall (the shader\'s twin)', () => {
  it('is upright at p = 1 and lies on its footprint, face up, at p = 0', () => {
    const up = wallPose([0, 0, 0], 10, 1, 0, 1);
    expect(up[0]).toBeCloseTo(0, 9); expect(up[1]).toBeCloseTo(10, 9); expect(up[2]).toBeCloseTo(0, 9);
    const flat = wallPose([0, 0, 0], 10, 1, 0, 0);
    expect(flat[0]).toBeCloseTo(-10, 6); // inward: the wall's outward normal is +x
    expect(flat[1]).toBeCloseTo(WALL_LIFT_M, 6); // lying on the page, never in it
    expect(flat[2]).toBeCloseTo(0, 6);
  });
  it('leans outward past upright on the overshoot', () => {
    const over = wallPose([0, 0, 0], 10, 1, 0, 1.12);
    expect(over[0]).toBeGreaterThan(0);
    expect(over[1]).toBeLessThan(10);
  });
  it('moves on a circle about its base edge: the height is constant', () => {
    for (const p of [0, 0.25, 0.5, 0.75, 1]) { const q = wallPose([0, 0, 0], 8, 0, -1, p, 0); expect(Math.hypot(q[1], q[2])).toBeCloseTo(8, 6); }
  });
  it('lowers the roof lid by the eave height when folded, and not at all when upright', () => {
    expect(lidDrop(9.9, 1)).toBeCloseTo(0, 9);
    expect(lidDrop(9.9, 0)).toBeLessThan(-9.9 + 1);
    expect(lidDrop(9.9, 0)).toBeGreaterThan(-9.9);
  });
});
