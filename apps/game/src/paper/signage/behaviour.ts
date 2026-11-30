/**
 * The small rules of the printed words that are not drawing: when a place tag is visible, how a bus-stop disc turns to
 * the lens, and where a road's name sits along its path on the screen. Pure functions, tested without a browser.
 */
import type { PlaceRank } from '@ktm/schema';

// ---- place tags -----------------------------------------------------------------------------------------------------

/** Width of a place tag lying on the page (m) by rank: a city's tag is the biggest, a hamlet's the smallest. */
export const TAG_WIDTH_M: Record<PlaceRank, number> = { city: 80, town: 66, suburb: 54, tole: 44, hamlet: 34 };
/** The lens must be at least this far (m) from its focus before a tole's tag shows; bigger tags show from higher. */
export const TAG_SHOW_FROM_M = 120;
/** Beyond this distance (m) a tole's tag is too small to read and goes. */
export const TAG_HIDE_ABOVE_M = 520;
/** The fade takes place over this many metres of camera distance. */
export const TAG_FADE_M = 50;
const RANK_REACH: Record<PlaceRank, number> = { city: 1.7, town: 1.5, suburb: 1.25, tole: 1, hamlet: 0.8 };

/** Opacity 0..1 of a place tag for a camera `dist` metres from its focus: in as the camera rises, out when the tag is too small to read. */
export function tagOpacity(dist: number, rank: PlaceRank): number {
  const k = RANK_REACH[rank];
  const from = TAG_SHOW_FROM_M * k, to = TAG_HIDE_ABOVE_M * k;
  const up = Math.min(1, Math.max(0, (dist - from) / TAG_FADE_M));
  const down = Math.min(1, Math.max(0, (to - dist) / (TAG_FADE_M * 2)));
  return Math.min(up, down);
}

// ---- the stop's disc ---------------------------------------------------------------------------------------------------

const TAU = Math.PI * 2;
const wrap = (a: number): number => { a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a; };

/**
 * The yaw a bus stop stands at so its disc never meets the lens edge-on. The disc's normal points along `rotY` (or the
 * opposite way, it is printed on both faces); `toCam` is the heading from the stop to the camera. Within `limit` radians
 * of face-on the disc stays where the road put it; beyond it, it turns just enough to be `limit` off face-on.
 */
export function discYaw(rotY: number, toCam: number, limit = 1.0): number {
  let off = wrap(toCam - rotY);
  let yaw = rotY;
  if (Math.abs(off) > Math.PI / 2) { yaw = rotY + Math.PI; off = wrap(toCam - yaw); }
  if (Math.abs(off) <= limit) return yaw;
  return yaw + Math.sign(off) * (Math.abs(off) - limit);
}

// ---- road names on the HUD ------------------------------------------------------------------------------------------------

export interface ScreenPt { x: number; y: number; /** false when the point is behind the lens. */ ok: boolean }
export interface View { w: number; h: number; /** Keep labels this far inside the edges, px. */ margin: number }
export interface Along { x: number; y: number; /** Degrees, upright: -90 < angle <= 90. */ angle: number; /** Length of the on-screen run it sits on, px. */ run: number }

const inside = (p: ScreenPt, v: View): boolean => p.ok && p.x >= v.margin && p.x <= v.w - v.margin && p.y >= v.margin && p.y <= v.h - v.margin;

/**
 * Where a name `textPx` long sits along a road's screen path: the middle of the longest run of consecutive segments
 * that lie inside the view, if that run is at least `textPx` x `slack` long; its angle follows the road there and is
 * kept upright. Undefined when no run is long enough (the name is then not shown: it would run off or crowd).
 */
export function placeAlong(pts: readonly ScreenPt[], textPx: number, view: View, slack = 1.25): Along | undefined {
  let best: { from: number; to: number; len: number } | undefined;
  let from = -1, len = 0;
  const close = (to: number): void => { if (from >= 0 && len > 0 && (!best || len > best.len)) best = { from, to, len }; from = -1; len = 0; };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    if (inside(a, view) && inside(b, view)) {
      if (from < 0) from = i;
      len += Math.hypot(b.x - a.x, b.y - a.y);
    } else close(i);
  }
  close(pts.length - 1);
  if (!best || best.len < textPx * slack) return undefined;
  // the point half way along the run, and the direction of the segment it falls on
  let target = best.len / 2;
  for (let i = best.from; i < best.to; i++) {
    const a = pts[i]!, b = pts[i + 1]!, l = Math.hypot(b.x - a.x, b.y - a.y);
    if (target <= l || i === best.to - 1) {
      const t = l > 0 ? Math.min(1, target / l) : 0;
      let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      if (angle > 90) angle -= 180; else if (angle <= -90) angle += 180;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle, run: best.len };
    }
    target -= l;
  }
  return undefined;
}
