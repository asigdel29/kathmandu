import { resamplePolyline } from '../geom/resample.ts';
import { MeshBuilder, type V3 } from '../gltf/mesh.ts';
export type XZ = [number, number];
export interface RoadSpec { width: number; lanes: number; speed: number; material: 'asphalt' | 'unpaved' | 'path'; vehicle: boolean; lights: boolean }

const R = (width: number, lanes: number, speed: number, lights = false): RoadSpec => ({ width, lanes, speed, material: 'asphalt', vehicle: true, lights });
const P = (width: number): RoadSpec => ({ width, lanes: 0, speed: 5, material: 'path', vehicle: false, lights: false });
export const ROAD_SPEC: Record<string, RoadSpec> = {
  motorway: R(14, 4, 60, true), trunk: R(14, 4, 60, true), primary: R(12, 4, 50, true), secondary: R(10, 2, 40, true), tertiary: R(8, 2, 35, true),
  motorway_link: R(7, 1, 40), trunk_link: R(7, 1, 40), primary_link: R(7, 1, 40), secondary_link: R(6, 1, 30), tertiary_link: R(6, 1, 30),
  unclassified: R(5.5, 1, 25), residential: R(6, 2, 25), living_street: R(4, 1, 10), service: R(4.5, 1, 15),
  footway: P(2), path: P(1.5), pedestrian: P(4), track: P(2.5), steps: P(1.5),
};
/** Highway classes exported to nav.json as pedestrian-only edges (lanes 0). Mirrors FOOT_CLASSES in apps/game/src/traffic/NavGraph.ts. */
export const NAV_FOOT_CLASSES: ReadonlySet<string> = new Set(['footway', 'path', 'pedestrian', 'steps']);
export function roadSpec(cls: string, surface?: string): RoadSpec {
  const s = ROAD_SPEC[cls] ?? ROAD_SPEC.unclassified!;
  const unpaved = surface && /unpaved|dirt|gravel|ground|earth|compacted|fine_gravel|mud|sand/.test(surface);
  return unpaved && s.material === 'asphalt' ? { ...s, material: 'unpaved' } : s;
}

/** Height of the ribbon above the (flattened) terrain surface, m. */
export const ROAD_LIFT = 0.08;
/** Max spacing of terrain samples along a road centreline, m. */
export const ROAD_SAMPLE_M = 5;

/** Centreline resampled every ROAD_SAMPLE_M (original vertices kept) with hAt at each point. */
export function sampleRoad(pts: XZ[], hAt: (x: number, z: number) => number): { pts: XZ[]; heights: number[] } {
  const out = resamplePolyline(pts, ROAD_SAMPLE_M);
  return { pts: out, heights: out.map(([x, z]) => hAt(x, z)) };
}

export const navNodeId = (wx: number, wz: number): string => `n_${Math.round(wx * 100)}_${Math.round(wz * 100)}`;

/** The two edges at a road sample, shared by the mesh and the carriageway overlap check. */
export function ribbonEdges(pts: readonly XZ[], i: number, width: number): [XZ, XZ] {
  const p = pts[i]!;
  const a = pts[Math.max(i - 1, 0)]!;
  const b = pts[Math.min(i + 1, pts.length - 1)]!;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const x = (dz / len) * (width / 2);
  const z = (dx / len) * (width / 2);
  return [[p[0] - x, p[1] + z], [p[0] + x, p[1] - z]];
}

/**
 * Ribbon along pts (tile-local) draped over the terrain: left edge, centre and right edge are each
 * sampled with yAt at their own position and lifted by `lift`. u = meters along, v in {0, 0.5, 1}.
 */
export function ribbon(pts: XZ[], width: number, yAt: (x: number, z: number) => number, m: MeshBuilder, lift: number, style = 0): void {
  if (pts.length < 2) return;
  const n: V3 = [0, 1, 0];
  const L: number[] = [], C: number[] = [], Rr: number[] = [];
  const at = (x: number, z: number, u: number, v: number): number => m.vertex([x, yAt(x, z) + lift, z], n, [u, v], style);
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const [left, right] = ribbonEdges(pts, i, width);
    if (i > 0) u += Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1]);
    L.push(at(...left, u, 0));
    C.push(at(p[0], p[1], u, 0.5));
    Rr.push(at(...right, u, 1));
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    m.triUp(L[i]!, C[i]!, C[i + 1]!); m.triUp(L[i]!, C[i + 1]!, L[i + 1]!);
    m.triUp(C[i]!, Rr[i]!, Rr[i + 1]!); m.triUp(C[i]!, Rr[i + 1]!, C[i + 1]!);
  }
}
