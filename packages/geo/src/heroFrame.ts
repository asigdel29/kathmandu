import { lonLatToLocal } from './projection.ts';

/**
 * A lon/lat ring in the hero's own frame: metres [x east, z south] about the hero's anchor, turned back by the hero's
 * `rotationDeg`, rounded to 0.1 m. The runtime places a hero with `rotation.y = -rotationDeg * PI / 180`, which carries
 * a frame-local point (x, z) to (x cos t + z sin t, -x sin t + z cos t) with t = that angle; this is the inverse of it.
 */
export function footprintInHeroFrame(ring: readonly (readonly [number, number])[], anchor: { lat: number; lon: number }, rotationDeg: number): [number, number][] {
  const a = lonLatToLocal(anchor.lon, anchor.lat), t = (-rotationDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const r = (v: number) => Math.round(v * 10) / 10 + 0;
  return ring.map(([lon, lat]) => {
    const p = lonLatToLocal(lon, lat), dx = p.x - a.x, dz = p.z - a.z;
    return [r(c * dx - s * dz), r(s * dx + c * dz)];
  });
}
