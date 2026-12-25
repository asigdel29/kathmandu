/**
 * The ground the landmarks' walls and roofs cover, from their paper recipes alone. A start point is chosen with it before
 * the landmarks are built, so it asks nothing of their walls, which may load after the player. Terraces, plinths, stairs and
 * the open ground between the parts of a landmark are not covered: a player can stand there.
 */
import { lonLatToLocal } from '@ktm/geo';
import type { EnsemblePart, ManifestHero, PaperRecipe } from '@ktm/schema';

/**
 * Where the landmark that covers a point stands (world axes, m), or undefined on open ground. With `walls`, only a point
 * inside the walls is covered, with no room kept: a walker can stand against a wall or under an eave.
 */
export type Cover = (x: number, z: number, walls?: boolean) => { x: number; z: number } | undefined;

/** Room kept between a start point and a wall or an eave, m: the body and a step. */
const MARGIN_M = 1;

/**
 * A landmark is asked about a point only this far past its farthest box corner, m. It must be more than the margin
 * reaches out from a corner (MARGIN_M on each axis).
 */
const SLACK_M = 4;

/**
 * A covered rectangle in a part's own frame (centre, half width, half depth; unscaled by the part). `eave` is how far it
 * reaches out past the walls on each side; `round` walls are the stupa
 * dome's 14 sides.
 */
type Box = [cx: number, cz: number, hw: number, hd: number, eave?: number, round?: boolean];
/** A position, a turn (degrees clockwise) and a scale: how a part sits in its landmark, and a landmark in the world. */
interface Frame { x: number; z: number; yawDeg: number; scale: number }

/** (x, z) of an outer frame in the frame `f` places inside it. */
function into(f: Frame, x: number, z: number): [number, number] {
  const a = (f.yawDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = (x - f.x) / f.scale, dz = (z - f.z) / f.scale;
  return [dx * c + dz * s, -dx * s + dz * c];
}

/** The dome's wall solid: a 14-gon with its corners this share of the dome's radius out (`stupa.ts`). */
const DOME_WALLS = 0.96, DOME_SIDE = Math.PI / 7;

/** The rectangles one part builds over, in its own frame; `S` is the recipe's toy scale. A stupa's round dome is covered as a square. */
function boxes(kit: EnsemblePart['kit'], params: unknown, S: number): Box[] {
  if (kit === 'stupa') { const r = (params as Extract<EnsemblePart, { kit: 'stupa' }>['params']).radius * S; return [[0, 0, r, r, r * (1 - DOME_WALLS), true]]; }
  if (kit === 'shikhara') {
    const p = params as Extract<EnsemblePart, { kit: 'shikhara' }>['params'], half = (p.width * S) / 2;
    return [[0, 0, half, half, p.storeys ? 0 : half * 0.14]]; // the tower alone is 0.86 of the width
  }
  if (kit === 'pagoda') {
    const p = params as Extract<EnsemblePart, { kit: 'pagoda' }>['params'];
    return [[0, 0, (p.width / 2 + p.overhang) * S, ((p.depth ?? p.width) / 2 + p.overhang) * S, p.overhang * S]];
  }
  if (kit !== 'facade') return []; // stairs, lions and columns leave no one under a roof
  const p = params as Extract<EnsemblePart, { kit: 'facade' }>['params'];
  const L = p.length * S, D = p.depth * S, bay = L / p.bays;
  const out: Box[] = [[0, 0, L / 2, D / 2]];
  if (p.portico) { const o = p.portico.projection * S; out.push([0, D / 2 + o / 2, (p.portico.bays * bay) / 2, o / 2]); }
  if (p.pavilions) {
    const o = p.pavilions.projection * S, w = p.pavilions.bays * bay;
    for (const side of [-1, 1]) out.push([side * (L / 2 - w / 2 + o / 2), 0, (w + o) / 2, D / 2 + o]);
  }
  return out;
}

/** The parts of a recipe and where each sits in the landmark's frame. */
function parts(r: PaperRecipe): { at: Frame; boxes: Box[] }[] {
  if (r.kit === 'ensemble') return r.params.parts.map((p) => ({ at: { x: p.at[0], z: p.at[1], yawDeg: p.yawDeg, scale: p.scale }, boxes: boxes(p.kit, p.params, r.scale) }));
  return [{ at: { x: 0, z: 0, yawDeg: r.yawDeg, scale: 1 }, boxes: boxes(r.kit, r.params, r.scale) }];
}

/** The farthest a box corner of these parts is from their landmark's anchor, in the landmark's own units. */
function span(list: ReturnType<typeof parts>): number {
  return Math.max(0, ...list.flatMap((p) => p.boxes.map(([cx, cz, hw, hd]) => Math.hypot(p.at.x, p.at.z) + p.at.scale * (Math.hypot(cx, cz) + Math.hypot(hw, hd)))));
}

/** For tests: `slackM` of Infinity asks every landmark about every point, and `onBox` counts the boxes tried. */
export interface CoverProbe { slackM?: number; onBox?: () => void }

export function landmarkCover(heroes: Readonly<Record<string, Pick<ManifestHero, 'lat' | 'lon' | 'rotationDeg' | 'scale' | 'paper'>>>, { slackM = SLACK_M, onBox }: CoverProbe = {}): Cover {
  const built = Object.values(heroes).flatMap((h) => {
    if (!h.paper) return [];
    const list = parts(h.paper);
    return [{ at: { ...lonLatToLocal(h.lon, h.lat), yawDeg: h.rotationDeg, scale: h.scale }, parts: list, reach: h.scale * span(list) + slackM }];
  });
  return (x, z, walls) => built.find((h) => {
    // most landmarks are far from a point: they are left out before their boxes, as a search for a place asks many points
    if (Math.abs(x - h.at.x) > h.reach || Math.abs(z - h.at.z) > h.reach) return false;
    const [hx, hz] = into(h.at, x, z);
    return h.parts.some((p) => {
      const [px, pz] = into(p.at, hx, hz), m = MARGIN_M / (h.at.scale * p.at.scale);
      return p.boxes.some(([cx, cz, hw, hd, eave = 0, round]) => {
        onBox?.();
        const dx = Math.abs(px - cx), dz = Math.abs(pz - cz), grow = walls ? 1e-6 - eave : m; // on the wall itself is in it
        if (!(dx <= hw + grow && dz <= hd + grow)) return false;
        return !(walls && round) || Math.hypot(dx, dz) * Math.cos((Math.atan2(dz, dx) % DOME_SIDE) - DOME_SIDE / 2) <= (hw - eave) * Math.cos(DOME_SIDE / 2);
      });
    });
  })?.at;
}
