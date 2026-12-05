import { expect, it } from 'vitest';
import type { Prop } from '@ktm/schema';
import { dressFor } from './dressing.ts';
import { assignVariants, hash2, RENDERED, type PropType } from './meta.ts';
import { planBuffers, planProps } from './plan.ts';

/** A tile's worth of props in a street: lamps, shopfronts, trees, bikes, a few markers that are not drawn. */
function street(n: number): Prop[] {
  const types: Prop['type'][] = ['streetlight', 'awning', 'shutter', 'tree', 'parked_bike', 'sign', 'rubbish_pile', 'ped_spawn', 'wires', 'shrine', 'powerpole', 'vendor_cart'];
  return Array.from({ length: n }, (_, i) => ({ type: types[i % types.length]!, x: hash2(i, 1, 1) * 800, y: 3 + hash2(i, 2, 1), z: hash2(i, 3, 1) * 800, rotY: hash2(i, 4, 1) * 6.28, scale: 0.8 + hash2(i, 5, 1) * 0.4 }));
}

it('plans exactly what the renderer used to work out: the drawn props, their companions, their variants', () => {
  const list = street(600);
  const plan = planProps(list);
  const kept = list.filter((p) => RENDERED.has(p.type as PropType));
  const all = [...kept, ...dressFor(kept)];
  const variants = assignVariants(all);
  expect(plan.count).toBe(all.length);
  expect(plan.kept).toBe(kept.length);
  for (let i = 0; i < all.length; i++) {
    expect(plan.types[plan.type[i]!]).toBe(all[i]!.type);
    expect([plan.x[i], plan.y[i], plan.z[i], plan.rotY[i], plan.scale[i]]).toEqual([all[i]!.x, all[i]!.y, all[i]!.z, all[i]!.rotY, all[i]!.scale]);
    expect(plan.variant[i]).toBe(variants[i]);
  }
  // markers and wires are not drawn, and nothing dresses them
  expect(plan.types).not.toContain('ped_spawn');
  expect(plan.types).not.toContain('wires');
  expect(plan.count).toBeGreaterThan(plan.kept);
});

it('keeps the variants it is given and dresses nothing then (a showcase page)', () => {
  const list = street(24).filter((p) => RENDERED.has(p.type as PropType));
  const given = list.map((_, i) => i % 2);
  const plan = planProps(list, given);
  expect(plan.count).toBe(list.length);
  expect(plan.kept).toBe(list.length);
  expect([...plan.variant]).toEqual(given);
});

it('hands its arrays over as buffers a worker can transfer', () => {
  const plan = planProps(street(30));
  const buffers = planBuffers(plan);
  expect(buffers).toHaveLength(7);
  expect(new Set(buffers).size).toBe(7);
});
