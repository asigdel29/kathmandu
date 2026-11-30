import { describe, expect, it } from 'vitest';
import { crossTurn, riseCurve } from './sway.ts';

/** Width of each plane of a cross as seen along the line of sight, once the cross is turned: cos and sin of its angle to the lens. */
function planeWidths(rel: number, spread: number): [number, number] {
  const seen = rel - crossTurn(rel, spread); // the camera's azimuth in the cross's own frame after the turn
  return [Math.abs(Math.cos(seen)), Math.abs(Math.sin(seen))];
}

describe('crossTurn', () => {
  it('keeps both planes of a cross at least 45 deg - spread away from edge-on, from every camera heading', () => {
    for (const spread of [0.25, 0.3]) {
      const floor = Math.cos(Math.PI / 4 + spread) - 1e-9;
      for (let i = 0; i < 720; i++) {
        const rel = (i / 720) * Math.PI * 2;
        const [a, b] = planeWidths(rel, spread);
        expect(Math.min(a, b)).toBeGreaterThanOrEqual(floor);
      }
    }
  });

  it('is a smooth function of the heading: no jump while the camera orbits', () => {
    let prev = crossTurn(0);
    for (let i = 1; i <= 3600; i++) {
      const t = crossTurn((i / 3600) * Math.PI * 2);
      expect(Math.abs(t - prev)).toBeLessThan(0.01);
      prev = t;
    }
  });

  it('a cross standing edge-on to the lens (the old state) is turned away from it', () => {
    // rel = 0: plane A faces the lens, plane B is edge-on; after the turn neither is
    const [a, b] = planeWidths(0, 0.3);
    expect(a).toBeLessThan(0.9);
    expect(b).toBeGreaterThan(0.4);
  });
});

describe('riseCurve', () => {
  it('settles at 1', () => { expect(riseCurve(2)).toBe(1); });
});
