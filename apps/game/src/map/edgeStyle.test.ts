import { describe, expect, it } from 'vitest';
import { edgeStyle, outerWidth } from './edgeStyle.ts';

describe('edgeStyle', () => {
  it('draws foot classes as dotted paths', () => {
    for (const cls of ['footway', 'path', 'pedestrian', 'track', 'steps']) {
      const s = edgeStyle(cls);
      expect(s.kind).toBe('path');
      expect(s.dash.length).toBeGreaterThan(0);
    }
  });

  it('draws everything else as solid ink roads, wider for major classes, main roads in brick inside an ink casing', () => {
    const p = edgeStyle('primary'); const t = edgeStyle('tertiary'); const r = edgeStyle('residential');
    for (const s of [p, t, r, edgeStyle('unknown_class')]) { expect(s.kind).toBe('road'); expect(s.dash).toEqual([]); }
    expect(p.color).toBe('#B0533A');
    expect(p.casing).toEqual({ color: '#2E2520', width: 10 });
    expect(p.casing!.width).toBeGreaterThan(p.width);
    expect(t.color).toBe('#3B2A1F');
    expect(r.color).toBe('#3B2A1F');
    expect(edgeStyle('unknown_class').color).toBe('#3B2A1F');
    expect(outerWidth(p)).toBeGreaterThan(outerWidth(t));
    expect(outerWidth(t)).toBeGreaterThan(outerWidth(r));
  });
});
