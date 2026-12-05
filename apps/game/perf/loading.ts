// The loading figures of `bun run perf`: when the loading screen painted, when the start was complete, and what happened in the ten seconds after the
// hand-off. Pure maths over what the page recorded; no browser in here. The same figures are taken from a build without a loading screen (main), where
// the player's "hand-off" is the first frame and "complete" is the moment the last thing the first view needs has arrived.

/** What the recorder saw of a tile: the states it was in (`p` a preview, `0`, `1`, `2` the detail of the tile) and when. */
export interface TileRecord { st: string; at: [number, string][] }

export interface LoadInput {
  /** `paint` entries: first-contentful-paint, ms from the navigation start; the navigation's `responseEnd` (the floor the network sets under a first paint). */
  paintMs: number;
  htmlMs: number;
  /** The first frame, ms (the game's `ktm:ready`). */
  readyMs: number;
  /** `ktm:handoff` (the screen starts to fade) and `ktm:loaded` (it is gone): absent on a build with no loading screen. */
  handoffMs?: number;
  loadedMs?: number;
  /** The late parts' marks (`ktm:late:<name>`), ms. */
  lateMs: number[];
  /** What each tile of the first view must reach: its detail (0 full, 1 buildings, 2 terrain). */
  start: ReadonlyMap<string, number>;
  tiles: Record<string, TileRecord>;
  /** Every resource the page fetched: its URL, when it was asked for and when it was in. */
  resources: { name: string; startTime: number; responseEnd: number }[];
  /** The page's animation frames (ms) and its long tasks (start, duration). */
  frames: number[];
  long: { start: number; duration: number }[];
}

export interface AfterFigures {
  /** Tiles of the first view that arrived (or changed detail) after the hand-off, within the window. */
  startTilesAdded: number;
  /** Tiles beyond the first view that arrived in the window: the ring streaming in, as it does for a camera that moves. */
  otherTilesAdded: number;
  /** Scripts (modules and workers) fetched in the window. */
  modules: number;
  /** Late parts that came in after the hand-off. */
  lateParts: number;
  worstFrameMs: number;
  framesOver50: number;
  longTasks: number;
}

export interface LoadFigures extends AfterFigures {
  paintMs: number;
  htmlMs: number;
  firstFrameS: number;
  /** The hand-off, s: the first frame where there is no loading screen. */
  handoffS: number;
  /** Loaded, s: the screen gone with the start in, or, with no screen, the last thing the first view needed to arrive (a tile standing, a part, a script). */
  loadedS: number;
  /** What the first view waited for. */
  startTiles: number;
}

/** How long a tile takes to stand after it arrives (the rise), s: with no loading screen the first view is not still until then. */
export const RISE_S = 2;
/** The window after the hand-off the figures are taken over, s. */
export const WINDOW_S = 10;

const isScript = (name: string): boolean => { try { return new URL(name).pathname.endsWith('.js'); } catch { return false; } };

/** When a tile of the first view stood at the detail it needs, ms; Infinity when it never did. */
export function tileInAt(rec: TileRecord | undefined, lod: number): number {
  if (!rec) return Infinity;
  for (const [t, st] of rec.at) if (st === String(lod)) return t;
  return Infinity;
}

export function loadFigures(i: LoadInput): LoadFigures {
  const hasScreen = i.handoffMs !== undefined;
  const handoff = i.handoffMs ?? i.readyMs;
  const windowEnd = handoff + WINDOW_S * 1000;
  let inAt = 0;
  for (const [id, lod] of i.start) inAt = Math.max(inAt, tileInAt(i.tiles[id], lod) + (hasScreen ? 0 : RISE_S * 1000));
  const scriptsEnd = Math.max(0, ...i.resources.filter((r) => isScript(r.name)).map((r) => r.responseEnd));
  const eventsEnd = Math.max(i.readyMs, inAt, scriptsEnd, ...i.lateMs);
  const loaded = hasScreen ? Math.max(i.loadedMs ?? 0, 0) : eventsEnd;

  // the window: from the hand-off (the first frame, for a build with no screen) for ten seconds
  const tileAdds = Object.entries(i.tiles).flatMap(([id, r]) => r.at.filter(([t, st]) => t >= handoff && t <= windowEnd && st !== 'p').map(() => id));
  const startTilesAdded = tileAdds.filter((id) => i.start.has(id)).length;
  const frames = i.frames.filter((t) => t >= handoff && t <= windowEnd);
  let worst = 0, over = 0;
  for (let k = 1; k < frames.length; k++) { const g = frames[k]! - frames[k - 1]!; worst = Math.max(worst, g); if (g > 50) over++; }
  return {
    paintMs: i.paintMs, htmlMs: i.htmlMs, firstFrameS: i.readyMs / 1000, handoffS: handoff / 1000, loadedS: loaded / 1000, startTiles: i.start.size,
    startTilesAdded, otherTilesAdded: tileAdds.length - startTilesAdded,
    modules: i.resources.filter((r) => isScript(r.name) && r.startTime >= handoff && r.startTime <= windowEnd).length,
    lateParts: i.lateMs.filter((t) => t > handoff && t <= windowEnd).length,
    worstFrameMs: worst, framesOver50: over,
    longTasks: i.long.filter((l) => l.start >= handoff && l.start <= windowEnd && l.duration > 50).length,
  };
}

const med = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return s.length === 0 ? 0 : s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2; };

/** The median of runs, figure by figure. */
export function medianLoad(runs: readonly LoadFigures[]): LoadFigures {
  const out = {} as Record<string, number>;
  for (const k of Object.keys(runs[0]!) as (keyof LoadFigures)[]) out[k] = med(runs.map((r) => r[k]));
  return out as unknown as LoadFigures;
}
