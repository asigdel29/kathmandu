import { describe, expect, it } from 'vitest';
import { footLiftAt } from './footLift.ts';

describe('footLiftAt', () => {
  it('lifts the feet onto the printed contour step off the landmarks', () => {
    expect(footLiftAt({ smooth: 10, step: 1.2, surface: undefined })).toBeCloseTo(1.2);
    expect(footLiftAt({ smooth: 10, step: -2.5, surface: undefined })).toBeCloseTo(-2.5);
  });

  it('adds no lift on a terrace lid above the smooth ground (Kopan: he stood 0.63-1.56 m over the lid)', () => {
    // the walk stands him on the lid; the lid is laid just over the printed step
    for (const step of [0.63, 1.1, 1.56]) expect(footLiftAt({ smooth: 0, step, surface: step + 0.05 })).toBeCloseTo(0);
  });

  it('draws him on plinth steps that sit under the smooth ground (Changu Narayan: he was 0.6-0.72 m inside them)', () => {
    // court (printed step) 2 m below smooth, treads 0.6 and 0.72 m over the court: the walk keeps the smooth ground
    for (const rise of [0.6, 0.72]) {
      const surface = 10 - 2 + rise;
      const lift = footLiftAt({ smooth: 10, step: -2, surface });
      expect(10 + lift).toBeCloseTo(surface);
    }
  });

  it('never draws him under the printed paper where a landmark surface is buried in it', () => {
    // the walk stands him on the lid at 10.4; the card at 11 hides it
    expect(10.4 + footLiftAt({ smooth: 10, step: 1, surface: 10.4 })).toBeCloseTo(11);
  });
});
