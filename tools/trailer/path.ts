/**
 * The camera path of the 60-second trailer (#213 item 6): from Kathmandu Durbar Square (Hanuman Dhoka, Basantapur)
 * west over the Bishnumati to Swayambhunath, at sunset. Plain maths, free of the browser: `render.ts` asks the
 * view and the clock of each frame and puts them on the game's Explore camera.
 *
 * A view is the Explore camera's own language (`apps/game/src/camera/view.ts`): a ground point (x east, z = -north,
 * metres), a distance from it, a tilt (degrees below the horizon) and a heading (degrees clockwise from north).
 */

/** One Explore view: the shape of `View` in `apps/game/src/camera/view.ts`. */
export interface TrailerView { x: number; z: number; dist: number; tilt: number; heading: number }
/** A key of the path: the view the camera holds at `t` seconds. */
export interface TrailerKey { t: number; view: TrailerView; what: string }

export const TRAILER_SECONDS = 60;

/** Hanuman Dhoka, the centre of Kathmandu Durbar Square (tile x14_y17; the look gate's frame). */
export const DURBAR = { x: -6169, z: -463 } as const;
/** The stupa of Swayambhunath (tile x12_y18; the look gate's dusk frame). */
export const SWAYAMBHU = { x: -7822, z: -1606 } as const;

/** A point a fraction of the way from Durbar Square to Swayambhunath. */
const along = (f: number): { x: number; z: number } => ({ x: DURBAR.x + (SWAYAMBHU.x - DURBAR.x) * f, z: DURBAR.z + (SWAYAMBHU.z - DURBAR.z) * f });

export const KEYS: readonly TrailerKey[] = [
  { t: 0, view: { ...DURBAR, dist: 220, tilt: 32, heading: 30 }, what: 'Durbar Square from the south-west, low' },
  { t: 8, view: { x: DURBAR.x - 20, z: DURBAR.z - 10, dist: 170, tilt: 28, heading: 350 }, what: 'closer, turning round the temples' },
  { t: 18, view: { ...along(0.15), dist: 520, tilt: 40, heading: 310 }, what: 'up and back, facing Swayambhu' },
  { t: 30, view: { ...along(0.55), dist: 900, tilt: 34, heading: 300 }, what: 'over the Bishnumati, the hill ahead' },
  { t: 42, view: { ...along(0.92), dist: 600, tilt: 26, heading: 290 }, what: 'down toward the hill' },
  { t: 52, view: { ...SWAYAMBHU, dist: 400, tilt: 20, heading: 265 }, what: 'the stupa against the sunset' },
  { t: 60, view: { ...SWAYAMBHU, dist: 470, tilt: 18, heading: 255 }, what: 'a slow pull back to the end' },
];

/** The clock runs from this many hours before the sunset to `CLOCK_AFTER_H` after it, over the 60 s. */
const CLOCK_BEFORE_H = 35 / 60;
const CLOCK_AFTER_H = 10 / 60;

/** Frames in a render of the whole path at `fps`. */
export function frameCount(fps: number): number {
  return Math.round(TRAILER_SECONDS * fps);
}

/** The hour of the game clock at `t` seconds, for a day whose sunset is at `sunset` (local hours). */
export function clockAt(t: number, sunset: number): number {
  const f = Math.min(1, Math.max(0, t / TRAILER_SECONDS));
  return sunset - CLOCK_BEFORE_H + f * (CLOCK_BEFORE_H + CLOCK_AFTER_H);
}

/** The keys with each heading unwrapped onto the shortest turn from the key before it. */
const UNWRAPPED: readonly TrailerKey[] = KEYS.reduce<TrailerKey[]>((out, k) => {
  const prev = out.at(-1);
  if (!prev) return [k];
  const turn = ((((k.view.heading - prev.view.heading + 180) % 360) + 360) % 360) - 180;
  return [...out, { ...k, view: { ...k.view, heading: prev.view.heading + turn } }];
}, []);

const FIELDS = ['x', 'z', 'dist', 'tilt', 'heading'] as const;

/**
 * The view at `t` seconds: a cubic Hermite spline through the keys, with Catmull-Rom tangents (the slope from the key
 * before to the key after) and zero speed at the two ends, so the camera eases in and out and never stops on the way.
 */
export function viewAt(t: number): TrailerView {
  const keys = UNWRAPPED;
  const tt = Math.min(keys.at(-1)!.t, Math.max(keys[0]!.t, t));
  let i = 0;
  while (i < keys.length - 2 && tt > keys[i + 1]!.t) i++;
  const a = keys[i]!, b = keys[i + 1]!;
  const h = b.t - a.t, s = (tt - a.t) / h;
  const tangent = (k: number, f: (typeof FIELDS)[number]): number => {
    if (k === 0 || k === keys.length - 1) return 0;
    return (keys[k + 1]!.view[f] - keys[k - 1]!.view[f]) / (keys[k + 1]!.t - keys[k - 1]!.t);
  };
  const s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const out = {} as TrailerView;
  for (const f of FIELDS) out[f] = h00 * a.view[f] + h10 * h * tangent(i, f) + h01 * b.view[f] + h11 * h * tangent(i + 1, f);
  out.heading = ((out.heading % 360) + 360) % 360;
  return out;
}
