import { lonLatToLocal } from '@ktm/geo';

/**
 * Traffic density by the clock: the share of the traffic cap the world aims to hold. Knots in hours; the curve is
 * piecewise linear and wraps at midnight. 03:00 is the quietest hour, 09:30 and 18:00 the two peaks, midday sits at 0.7.
 */
export const DENSITY_KNOTS: readonly (readonly [number, number])[] = [
  [0, 0.5], [3, 0.4], [6, 0.6], [9.5, 1], [11, 0.75], [13, 0.7], [15, 0.8], [18, 1], [21, 0.65], [24, 0.5],
];

/** Traffic density 0..1 at a game-clock time (hours, any real; wrapped into [0, 24)). */
export function trafficDensity(timeOfDay: number): number {
  const t = ((timeOfDay % 24) + 24) % 24;
  for (let i = 1; i < DENSITY_KNOTS.length; i++) {
    const [t1, d1] = DENSITY_KNOTS[i]!;
    if (t <= t1) {
      const [t0, d0] = DENSITY_KNOTS[i - 1]!;
      return d0 + ((d1 - d0) * (t - t0)) / (t1 - t0);
    }
  }
  return DENSITY_KNOTS[DENSITY_KNOTS.length - 1]![1];
}

/**
 * Junctions that jam: Koteshwor, Kalanki and Chabahil, as the chowks sit on the map (approximate to a few tens of
 * metres), with how many times likelier a road within `radiusM` is to get a spawn.
 */
export const JUNCTIONS: readonly { name: string; lat: number; lon: number; weight: number; radiusM: number }[] = [
  { name: 'Koteshwor', lat: 27.6786, lon: 85.3496, weight: 2.5, radiusM: 250 },
  { name: 'Kalanki', lat: 27.6933, lon: 85.2814, weight: 2.5, radiusM: 250 },
  { name: 'Chabahil', lat: 27.7172, lon: 85.3463, weight: 2, radiusM: 250 },
];

const WORLD = JUNCTIONS.map((j) => ({ ...j, ...lonLatToLocal(j.lon, j.lat) }));

/** The spawn-weight multiplier at a world point: the junction's weight within its radius, easing to 1 at twice the radius. */
export function spawnWeightAt(x: number, z: number): number {
  let w = 1;
  for (const j of WORLD) {
    const d = Math.hypot(x - j.x, z - j.z);
    if (d <= j.radiusM) w = Math.max(w, j.weight);
    else if (d < 2 * j.radiusM) w = Math.max(w, 1 + (j.weight - 1) * (1 - (d - j.radiusM) / j.radiusM));
  }
  return w;
}

/** The two hooks the traffic sim takes, from the game clock. */
export function rushHour(time: () => number): { density: () => number; spawnWeight: (x: number, z: number) => number } {
  return { density: () => trafficDensity(time()), spawnWeight: spawnWeightAt };
}
