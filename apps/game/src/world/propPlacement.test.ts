import { expect, it } from 'vitest';
import * as THREE from 'three';
import { assignVariants, hash2, KIND_META, placeMatrix, RENDERED, TWIN_WIDTHS } from './propPlacement.ts';
import { ALL_META, DRESS_META } from '../paper/props/meta.ts';
import { dressFor } from '../paper/props/dressing.ts';

const prop = (o: Partial<{ type: string; x: number; y: number; z: number; rotY: number; scale: number }>) =>
  ({ type: 'streetlight', x: 0, y: 0, z: 0, rotY: 0, scale: 1, ...o });

it('rotY is a heading: local +Z points along (sin rotY, cos rotY)', () => {
  const m = placeMatrix(prop({ x: 10, y: 2, z: -5, rotY: Math.PI / 2 }), { x: 100, z: 200 }, new THREE.Matrix4());
  const p = new THREE.Vector3(0, 0, 1).applyMatrix4(m);
  expect(p.x).toBeCloseTo(111); expect(p.y).toBeCloseTo(2); expect(p.z).toBeCloseTo(195);
});

it('scales every piece uniformly', () => {
  const m = placeMatrix(prop({ type: 'tree', scale: 1.5 }), { x: 0, z: 0 }, new THREE.Matrix4());
  expect(new THREE.Vector3(0, 2, 0).applyMatrix4(m).y).toBeCloseTo(3);
  expect(new THREE.Vector3(2, 0, 0).applyMatrix4(m).x).toBeCloseTo(3);
});

it('draws no wires: thin lines are banned, markers are not drawn', () => {
  expect(RENDERED.has('wires' as never)).toBe(false);
  expect(RENDERED.has('ped_spawn' as never)).toBe(false);
  expect(RENDERED.has('tree')).toBe(true);
});

it('gives every drawn kind 2 or more seeded variants, and the trees 15', () => {
  for (const [type, meta] of Object.entries(KIND_META)) expect(meta!.variants, type).toBeGreaterThanOrEqual(2);
  expect(KIND_META.tree!.variants).toBe(15);
});

it('assigns a stable variant, always within the kind range', () => {
  const props = Array.from({ length: 300 }, (_, i) => ({ type: i % 3 ? 'tree' : 'sign', x: (i * 37) % 211, z: (i * 53) % 197 }));
  const a = assignVariants(props), b = assignVariants(props);
  expect([...a]).toEqual([...b]);
  props.forEach((p, i) => expect(a[i]!).toBeLessThan(ALL_META[p.type]!.variants));
});

it('keeps twins at least three design widths apart where the kind has variants enough', () => {
  // a row of awnings 8 m apart (a design width is 2.6 m, so twins need 7.8 m): no two neighbours alike
  const row = Array.from({ length: 40 }, (_, i) => ({ type: 'awning', x: i * 8, z: 0 }));
  const v = assignVariants(row);
  const reach = KIND_META.awning!.width * TWIN_WIDTHS;
  for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length; j++) {
    if (Math.hypot(row[i]!.x - row[j]!.x, row[i]!.z - row[j]!.z) < reach) expect(v[i]).not.toBe(v[j]);
  }
  expect(new Set(v).size).toBeGreaterThan(2);
});

it('mixes all three tree species', () => {
  const trees = Array.from({ length: 200 }, (_, i) => ({ type: 'tree', x: i * 13.7, z: i * 5.1 }));
  const species = new Set([...assignVariants(trees)].map((v) => Math.floor(v / 5)));
  expect([...species].sort()).toEqual([0, 1, 2]);
});

it('hash2 is stable and in [0, 1)', () => {
  expect(hash2(3, 4, 5)).toBe(hash2(3, 4, 5));
  for (let i = 0; i < 100; i++) { const h = hash2(i * 1.7, i * 0.3, 2); expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThan(1); }
});

it('dresses a street deterministically with pieces that exist', () => {
  const props = [
    prop({ type: 'awning', x: 10, z: 4, rotY: 1 }), prop({ type: 'shutter', x: 20, z: 4 }), prop({ type: 'tree', x: 30, z: 9 }),
    prop({ type: 'shrine', x: 40, z: 1 }), prop({ type: 'streetlight', x: 5, z: 2 }), prop({ type: 'rubbish_pile', x: 50, z: 3 }),
  ];
  const a = dressFor(props), b = dressFor(props);
  expect(a).toEqual(b);
  expect(a.length).toBeGreaterThan(5);
  for (const d of a) expect(Object.keys(DRESS_META)).toContain(d.type);
});

it('never shows a row of identical parked bikes: twins in a kerb row stand 3 widths apart, and no 4 in a window are twins', () => {
  expect(KIND_META.parked_bike!.variants).toBeGreaterThanOrEqual(10);
  const row = Array.from({ length: 8 }, (_, i) => ({ type: 'parked_bike', x: 100 + i * 1.6, z: 40 + (i % 2) * 0.4 }));
  const rv = assignVariants(row), reach = KIND_META.parked_bike!.width * TWIN_WIDTHS;
  for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length; j++) {
    if (rv[i] === rv[j]) expect(Math.hypot(row[i]!.x - row[j]!.x, row[i]!.z - row[j]!.z)).toBeGreaterThanOrEqual(reach);
  }
  // a long, dense street of bikes: within any 10 m window at most 3 share a variant
  const street = Array.from({ length: 120 }, (_, i) => ({ type: 'parked_bike', x: i * 1.7, z: (i % 3) * 0.5 }));
  const v = assignVariants(street);
  for (let i = 0; i < street.length; i++) {
    const counts = new Map<number, number>();
    for (let j = 0; j < street.length; j++) if (Math.abs(street[j]!.x - street[i]!.x) < 5) counts.set(v[j]!, (counts.get(v[j]!) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
  }
});
