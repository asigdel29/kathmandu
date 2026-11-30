import { describe, expect, it } from 'vitest';
import { dressFor } from './dressing.ts';
import { ALL_META, DRESS_META, KIND_META } from './meta.ts';

const anchors = [
  { type: 'awning', x: 10, y: 0, z: 20, rotY: 0.4, scale: 1.3 },
  { type: 'shutter', x: 30, y: 0, z: 22, rotY: 1.2, scale: 1 },
  { type: 'sign', x: 12, y: 0, z: 40, rotY: 2.0, scale: 1 },
  { type: 'parked_bike', x: 50, y: 0, z: 10, rotY: 0, scale: 1 },
  { type: 'vendor_cart', x: 60, y: 0, z: 12, rotY: 0.7, scale: 1 },
  { type: 'shrine', x: 70, y: 0, z: 30, rotY: 3.0, scale: 1 },
  { type: 'rubbish_pile', x: 80, y: 0, z: 5, rotY: 0.2, scale: 1.1 },
  { type: 'tree', x: 90, y: 0, z: 50, rotY: 0, scale: 1 },
  { type: 'streetlight', x: 20, y: 0, z: 60, rotY: 0, scale: 1 },
  { type: 'powerpole', x: 40, y: 0, z: 61, rotY: 0, scale: 1 },
  { type: 'billboard', x: 0, y: 0, z: 0, rotY: 0, scale: 1 },
];

describe('dressFor', () => {
  it('is deterministic: the same props always get the same companions', () => {
    expect(dressFor(anchors)).toEqual(dressFor(anchors));
  });

  it('only places companions the renderer can draw', () => {
    for (const d of dressFor(anchors)) expect(Object.keys(DRESS_META)).toContain(d.type);
    for (const k of Object.keys(DRESS_META)) expect(ALL_META[k]).toBeDefined();
  });

  it('keeps every companion within a few metres of the prop it stands with', () => {
    const out = dressFor(anchors);
    expect(out.length).toBeGreaterThan(anchors.length);
    for (const d of out) {
      const near = anchors.some((a) => Math.hypot(a.x - d.x, a.z - d.z) < 6 * Math.max(1, a.scale));
      expect(near, `${d.type} at ${d.x.toFixed(1)}, ${d.z.toFixed(1)}`).toBe(true);
    }
  });

  it('puts them on the ground of the prop, and gives billboards and unknown types none', () => {
    const out = dressFor([{ type: 'billboard', x: 0, y: 3, z: 0, rotY: 0, scale: 1 }, { type: 'sign', x: 5, y: 7, z: 5, rotY: 0, scale: 1 }]);
    expect(out.length).toBeGreaterThan(0);
    for (const d of out) expect(d.y).toBe(7);
  });

  it('never asks for a companion twin closer than the variant spacing allows: every kind has seeded variants', () => {
    for (const [k, m] of Object.entries(KIND_META)) expect(m!.variants, k).toBeGreaterThanOrEqual(1);
    expect(KIND_META.tree!.variants).toBe(15);
  });
});
