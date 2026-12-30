/**
 * Where a walk begins, when the street point found for it would not show the player: inside a building, shut in, or with a
 * wall, a landmark or a tree between him and the chase camera, which then climbs to look straight down on him. It tries
 * street points near the one wanted and answers the first that is good. It loads with the first walk start that asks.
 */
import * as THREE from 'three';
import type { TileId } from '@ktm/geo';
import { BASE_ELEVATION_M, lonLatToLocal, tileOrigin } from '@ktm/geo';
import type { Manifest } from '@ktm/schema';
import type { TileStreamer } from '../world/TileStreamer.ts';
import type { WalkWorld } from '../physics/walker.ts';
import type { Cover } from '../world/landmarkPlan.ts';
import { footTests } from '../world/getOff.ts';
import { heroWaterAt, heroWaters, type HeroWater } from '../world/heroWater.ts';
import { freeOfWalls } from './cameraArm.ts';
import { dioramaPosition, yawOfHeading } from './FollowCamera.ts';
import type { NavNodes } from './streetSnap.ts';

/** The farthest a start is moved from the one wanted, m: the distance that a landmark's link already stands off. */
export const MAX_MOVE_M = 60;
/** Street points are tried this far apart along a way, m. */
const STEP_M = 4;
/** A landmark this near the wanted start is the one to face, m. */
const FACE_M = 200;
/** A tree's crown reaches this far from its trunk and this high at scale 1, m. */
const CROWN_M = 3, CROWN_TOP_M = 7;
/** Kept between the player and a wall, m. */
const CLEAR_M = 0.5;
/** A pitched roof rises this far above the top of its walls, m: the walls' grid does not know roofs. */
const ROOF_M = 2;
/** Above the ground: the point the camera looks at, and the start of its arm (`cameraArm.ts`), m. */
const LOOK_M = 1, EYE_M = 2.1;

/** A place to start a walk: heading in degrees clockwise from north, the way the camera looks. */
export interface Start { x: number; z: number; heading: number }

/** A loaded tile: its ways and the props that stand on it. */
export interface StartTile { id: TileId; nav?: Pick<NavNodes, 'nodes' | 'edges'>; props?: { props: readonly { type: string; x: number; z: number; scale: number }[] } }

export interface StartWorld {
  walk: WalkWorld;
  ground: (x: number, z: number) => number;
  covered: Cover;
  tiles: Iterable<StartTile>;
  landmarks: readonly { x: number; z: number }[];
  /** The landmarks' lakes and tanks: a point on the bed of one is under water, not a place to start. */
  waters?: readonly HeroWater[];
  /** The ground as printed, where loaded: on a lake's bank its cards stand above the walked ground. */
  printed?: (x: number, z: number) => number | undefined;
}

/** What the game holds, as it holds it. The chooser's world is read from it here, so that the first frame carries none of that. */
export interface StartHost {
  walk: WalkWorld;
  ground: StartWorld['ground'];
  covered: Cover;
  streamer: Pick<TileStreamer, 'loaded' | 'printedGroundAt'>;
  heroes: Manifest['heroes'];
}

/** `chooseStart` in the game's world, as loaded now. */
export function startFor({ walk, ground, covered, streamer, heroes }: StartHost, wanted: Start, dist: number, tilt: number): Start | undefined {
  const from = performance.now();
  const start = chooseStart({
    walk, ground, covered, tiles: [...streamer.loaded().values()].filter((t) => t.lod === 0),
    landmarks: Object.values(heroes ?? {}).map((h) => lonLatToLocal(h.lon, h.lat)),
    waters: heroWaters(heroes), printed: (x, z) => streamer.printedGroundAt(x, z),
  }, wanted, dist, tilt);
  performance.measure('ktm:walk-start', { start: from });
  return start;
}

const bearing = (ax: number, az: number, bx: number, bz: number) => ((Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI + 360) % 360;
const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * The start to use instead of `wanted` for a chase camera `dist` metres away at `tilt` degrees. Undefined keeps `wanted`:
 * it is good already, or no point within `MAX_MOVE_M` is.
 */
export function chooseStart(world: StartWorld, wanted: Start, dist: number, tilt: number): Start | undefined {
  const { walk, ground, covered } = world, { blocked, shutIn } = footTests(walk, ground, covered);
  const trees: { x: number; z: number; scale: number }[] = [];
  const points: { x: number; z: number; d: number; ways: number[] }[] = [];
  const add = (x: number, z: number, ways: number[]) => {
    const d = Math.hypot(x - wanted.x, z - wanted.z);
    if (d <= MAX_MOVE_M) points.push({ x, z, d, ways });
  };
  add(wanted.x, wanted.z, [wanted.heading]);
  for (const t of world.tiles) {
    const o = tileOrigin(t.id);
    for (const p of t.props?.props ?? []) {
      if (p.type === 'tree' && Math.hypot(o.x + p.x - wanted.x, o.z + p.z - wanted.z) < MAX_MOVE_M + dist) trees.push({ x: o.x + p.x, z: o.z + p.z, scale: p.scale });
    }
    const at = new Map((t.nav?.nodes ?? []).map((n) => [n.id, n]));
    for (const e of t.nav?.edges ?? []) {
      const a = at.get(e.from), b = at.get(e.to);
      if (!a || !b) continue;
      const ax = o.x + a.x, az = o.z + a.z, bx = o.x + b.x, bz = o.z + b.z, h = bearing(ax, az, bx, bz);
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP_M));
      for (let i = 0; i <= n; i++) add(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, [h, (h + 180) % 360]);
    }
  }

  const drowned = (x: number, z: number) => {
    const water = heroWaterAt(world.waters ?? [], x, z);
    return water !== undefined && ground(x, z) < water.elevation - BASE_ELEVATION_M;
  };
  const afloat = drowned(wanted.x, wanted.z);

  // the walls as built, with their passages shut: a passage lets a walker through, and its roof still hides him
  const built = { grids: new Map([...walk.grids].map(([id, g]) => [id, g.full])) };
  const eye = new THREE.Vector3(), cam = new THREE.Vector3(), look = new THREE.Vector3();
  const seen = (x: number, z: number, heading: number): boolean => {
    const y = ground(x, z);
    eye.set(x, y + EYE_M, z);
    dioramaPosition(look.set(x, y + LOOK_M, z), yawOfHeading(heading), tilt, dist, cam);
    const dx = cam.x - x, dz = cam.z - z, flat = Math.hypot(dx, dz), rise = (cam.y - eye.y) / flat;
    for (const t of trees) {
      // the point of the sight line nearest the trunk, in plan
      const s = Math.max(0, Math.min(1, ((t.x - x) * dx + (t.z - z) * dz) / (flat * flat)));
      if (Math.hypot(x + dx * s - t.x, z + dz * s - t.z) < CROWN_M * t.scale && EYE_M + rise * s * flat < CROWN_TOP_M * t.scale) return false;
    }
    // eaves count here: a roof that a walker stands under still hides him
    for (let d = 0; d <= flat; d++) {
      const px = x + (dx * d) / flat, pz = z + (dz * d) / flat;
      // from a start in a lake the next points are its banks: there the printed ground must not bury the line to his middle
      if (covered(px, pz) || (afloat && (world.printed?.(px, pz) ?? -Infinity) > y + LOOK_M + ((cam.y - y - LOOK_M) * d) / flat)) return false;
    }
    if (freeOfWalls(built, eye, cam) < 1) return false;
    // a second line, lower by a roof's height, meets the walls of a roof that the first one would pass into
    eye.y -= ROOF_M;
    cam.y -= ROOF_M;
    return freeOfWalls(built, eye, cam) === 1;
  };
  const stands = (x: number, z: number) => !drowned(x, z) && !blocked(x, z, CLEAR_M);

  if (stands(wanted.x, wanted.z) && seen(wanted.x, wanted.z, wanted.heading) && !shutIn(wanted.x, wanted.z)) return undefined;
  let face: { x: number; z: number } | undefined, near = FACE_M;
  for (const l of world.landmarks) {
    const d = Math.hypot(l.x - wanted.x, l.z - wanted.z);
    if (d < near) { near = d; face = l; }
  }
  for (const p of points.sort((a, b) => a.d - b.d)) {
    if (!stands(p.x, p.z)) continue;
    const to = face ? bearing(p.x, p.z, face.x, face.z) : wanted.heading;
    // the search for a way out is the costly question: it is asked of a point once, after a heading has passed
    const heading = [to, ...p.ways].sort((a, b) => turn(a, to) - turn(b, to)).find((h) => seen(p.x, p.z, h));
    if (heading !== undefined && !shutIn(p.x, p.z)) return { x: p.x, z: p.z, heading };
  }
  return undefined;
}
