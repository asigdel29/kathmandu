/**
 * Where the hero stands when the map camera hops out to walk. The ground point under the centre of the screen is often
 * inside a block in the old city, so it moves to the nearest street or footpath node when one is close: the hero is
 * always on a way, never inside a house. He then faces along the way that runs closest to the way the camera looked, so
 * the chase camera behind him is in the lane and not in the wall beside it. In the open (no node within `maxM`) the
 * point and the heading stay as they were.
 *
 * With `covered`, he never stands where a landmark's walls or roofs are. Covered ways are passed over; a point that is
 * itself covered moves to the nearest open way, or with none in reach to the nearest open ground, and faces the landmark.
 */
import type { Cover } from '../world/landmarkPlan.ts';

export interface NavNodes {
  origin: { x: number; z: number };
  nodes: readonly { id?: string; x: number; z: number }[];
  edges?: readonly { from: string; to: string }[];
}

export const SNAP_MAX_M = 30;
/** How far a way is looked for from a covered point, m: the largest landmarks are wider than `SNAP_MAX_M`. */
const COVERED_MAX_M = 150;
/** Open ground with no way in reach is looked for on rings this far apart, out to this far, m. */
const RING_M = 2, RING_MAX_M = 400;

/** The nearest point to (x, z), ring by ring, that no landmark covers; the point itself when there is none. */
function openGround(x: number, z: number, covered: Cover): { x: number; z: number } {
  for (let r = RING_M; r <= RING_MAX_M; r += RING_M) {
    for (let i = 0; i < 32; i++) {
      const px = x + r * Math.sin((i * Math.PI) / 16), pz = z + r * Math.cos((i * Math.PI) / 16);
      if (!covered(px, pz)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

/** Degrees clockwise from north (-z) of the way from (ax, az) to (bx, bz). */
const bearing = (ax: number, az: number, bx: number, bz: number) => ((Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI + 360) % 360;
const angleBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

export function snapToStreet(x: number, z: number, tiles: Iterable<NavNodes>, preferHeading = 0, covered?: Cover): { x: number; z: number; moved: number; heading: number } {
  const under = covered?.(x, z), maxM = under ? COVERED_MAX_M : SNAP_MAX_M;
  let best = maxM * maxM, bx = x, bz = z, found: { t: NavNodes; id?: string } | undefined;
  for (const t of tiles) for (const n of t.nodes) {
    const nx = t.origin.x + n.x, nz = t.origin.z + n.z, d = (nx - x) ** 2 + (nz - z) ** 2;
    if (d < best && !covered?.(nx, nz)) { best = d; bx = nx; bz = nz; found = { t, id: n.id }; }
  }
  let heading = preferHeading;
  if (found?.id && found.t.edges) {
    const at = new Map(found.t.nodes.map((n) => [n.id, n]));
    let bestTurn = Infinity;
    for (const e of found.t.edges) {
      const other = e.from === found.id ? e.to : e.to === found.id ? e.from : undefined;
      const n = other ? at.get(other) : undefined;
      if (!n) continue;
      const h = bearing(bx, bz, found.t.origin.x + n.x, found.t.origin.z + n.z), turn = angleBetween(h, preferHeading);
      if (turn < bestTurn) { bestTurn = turn; heading = h; }
    }
  }
  if (under && covered) {
    if (!found) ({ x: bx, z: bz } = openGround(x, z, covered));
    heading = bearing(bx, bz, under.x, under.z);
  }
  return { x: bx, z: bz, moved: Math.sqrt((bx - x) ** 2 + (bz - z) ** 2), heading };
}
