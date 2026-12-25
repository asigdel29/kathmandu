// The speed budgets of `bun run perf` and the check against them. Pure maths, no browser in here.
//
// One run is one profile (desktop or phone) along the valley route: Explore across the valley, the hand-off to Walk, a
// walk through Asan, the hand-off back and a drive. `budgets.json` holds two sets of numbers per profile: `target`,
// the owner's budgets, and `limit`, what the build must hold today (it only moves toward the target). `--check` fails
// on a `limit` breach and prints how far each figure is from its `target`.

import type { HandlerFields, InputFields, MainFields } from './latencyStats.ts';

export type Profile = 'desktop' | 'phone';

/** Every figure of one profile's route. */
export interface ValleyResult extends MainFields, InputFields, HandlerFields {
  label: string;
  profile: Profile;
  gpu: string;
  viewport: string;
  dpr: number;
  /** True when the browser draws on a real GPU: the time and frame figures of a software renderer say nothing about a player's. */
  hardware: boolean;
  firstFrameS: number;
  /** Gzip bytes of everything that had arrived by the first frame: the app and the tiles. */
  bytesBeforeFirstFrame: number;
  /** ... of which the scripts (the core JS). */
  coreJsBeforeFirstFrame: number;
  /** ... of which the world's tiles. */
  worldBeforeFirstFrame: number;
  requestsBeforeFirstFrame: number;
  exploreFps: number;
  walkFps: number;
  /** The worst gap between two frames from the first frame to the end of the route. */
  worstFrameMs: number;
  slowFrames: number;
  /** Long tasks (over 50 ms) that started after the first frame. */
  longTasks: number;
  longTaskWorstMs: number;
  longTaskMs: number;
  heapMb: number;
  heapAfterGcMb: number;
  /** Buffer geometries and textures held by the renderer at the end, and the most geometries held at any point of the route. */
  geometries: number;
  textures: number;
  maxGeometries: number;
  /** Milliseconds from the request to the new mode taking over, and the longest task inside that window; -1 where the switch did not happen. */
  switchWalkMs: number; switchExploreMs: number; switchDriveMs: number;
  switchLongTaskMs: number;
  bytesTotal: number;
  /** Draw calls a loaded tile adds to a frame, the most over the tiles of each detail (full, buildings, terrain); and the calls of a whole frame, the median after the first. */
  tileDrawsLod0: number; tileDrawsLod1: number; tileDrawsLod2: number; drawsPerFrame: number;
  /** Triangles of a whole frame, the median after the first. */
  trisPerFrame: number;
  /** The longest gap between two animation frames inside the Explore and the Walk route, ms. */
  gapExploreMax: number; gapWalkMax: number;
  /** Frames of the Explore and the Walk route whose main-thread time was over 16.7 ms. */
  mainOver17Explore: number; mainOver17Walk: number;
  /** When each late part was in (the vehicles, the maps, the landmarks and search, the sky, the air, the street, Sail and Fly, the missions, the audio), seconds after the first frame; a part that never arrived is absent. */
  lateAt: Record<string, number>;
  /** The last of the expected late parts to arrive, seconds after the first frame; `NEVER_S` when one never did. */
  lateWorstS: number;
  /** The loading screen: the first contentful paint, ms from the navigation start, and when the page itself had arrived (the floor the network puts under a first paint). */
  paintMs: number; htmlMs: number;
  /** The hand-off and the moment the start is complete, s: the loading screen gone with the first view standing; in a build with no screen, the first frame and the last arrival the first view needs. */
  handoffS: number; loadedS: number;
  /** Bytes on the wire before it was complete, and the tiles the first view shows. */
  bytesToLoaded: number; startTiles: number;
  /** In the ten seconds after the hand-off: tiles of the first view that arrived, tiles beyond it, scripts fetched, late parts that came in, the worst gap between frames, frames over 50 ms, long tasks. */
  afterStartTiles: number; afterOtherTiles: number; afterModules: number; afterLateParts: number; afterWorstFrameMs: number; afterFramesOver50: number; afterLongTasks: number;
  /** A repeat visit (the page opened again in the same browser): the paint, the moment the start was complete (s) and the bytes the network still carried. */
  repeatPaintMs: number; repeatLoadedS: number; repeatBytes: number;
  /** The core view (Walk in Asan): draw calls and triangles of a frame, the median over the walk. */
  coreDraws: number; coreTris: number;
  /** Main-thread ms a frame of Explore or Walk spent in GPU uploads (texture and buffer data): p95 and the worst. */
  uploadP95Ms: number; uploadMaxMs: number;
  /** JS heap a frame allocated, KB (the growth between frames with no collection), Walk and Explore. */
  allocKbWalk: number; allocKbExplore: number;
  /** The longest route search the loaded tiles allow (to the node furthest from the player), the median of the medians of several batches, ms; the pack of the graph that the first search after a tile change also pays, ms; and the loaded nav nodes. -1 when the route code was not there. */
  routeMs: number; routePackMs: number; routeNodes: number;
}

/**
 * The parts the game loads after the first frame, which a player's visit always has by the end of the route (`ktm:late:<name>` marks), and which are held to
 * `lateS`. Two more are marked and shown but not held: `life` (the street's creatures, whose paper cards are printed on the main thread) and `hero` (his
 * paper model, hidden until the first Walk).
 */
export const LATE_PARTS = ['street', 'explore', 'maps', 'drive', 'rides', 'sky', 'air', 'missions', 'audio'] as const;
/** Stands for "never" in the late-part figure: a part missing from the run. */
export const NEVER_S = 99;

/** The late parts' arrival after the first frame, from the page's `ktm:late:<name>` marks (milliseconds on the page's clock). */
export function lateArrivals(marks: readonly { name: string; startTime: number }[], readyMs: number): { at: Record<string, number>; worstS: number } {
  const at: Record<string, number> = {};
  for (const m of marks) if (m.name.startsWith('ktm:late:')) at[m.name.slice(9)] = Math.max(0, (m.startTime - readyMs) / 1000);
  const worstS = Math.max(0, ...LATE_PARTS.map((n) => at[n] ?? NEVER_S));
  return { at, worstS };
}

export interface Limits {
  firstFrameS: number;
  bytesBeforeFirstFrameKb: number;
  coreJsKb: number;
  fps: number;
  worstFrameMs: number;
  longTasks: number;
  heapMb: number;
  switchMs: number;
  /** The longest task allowed inside a mode switch, ms. */
  switchLongTaskMs: number;
  /** The most draw calls one tile may add to a frame, at any detail. */
  tileDraws: number;
  /** The longest after the first frame that a late part may take to appear, s. */
  lateS: number;
  /** The loading screen's first paint, ms from the navigation start. */
  paintMs: number;
  /** The start complete (the screen gone, the first view standing), s, on a first visit and on a repeat one. */
  loadedS: number;
  repeatS: number;
  /** After the hand-off, in ten seconds: the most tiles of the first view that may arrive, scripts that may be fetched, and the longest gap between frames, ms. */
  afterTiles: number;
  afterModules: number;
  afterWorstFrameMs: number;
  /** The p95 of the main-thread time of a frame (the slower of Explore and Walk), ms. */
  mainP95Ms: number;
  /** The p95 of the time from the browser's stamp on a key or drag event to the end of the handler that writes its state (the slower of the two), ms. */
  inputP95Ms: number;
  /** The p95 of the handlers' own time (the slowest of keys, drag, wheel), ms. */
  handlerP95Ms: number;
  /** Draw calls of a whole frame, the median. */
  drawsPerFrame: number;
  /** Draw calls of a frame of the core view (Walk in Asan), the median. */
  coreDraws: number;
  /** The p95 of the main-thread time a frame spends in GPU uploads, ms. */
  uploadP95Ms: number;
  /** JS heap a frame allocates, KB (the more of Walk and Explore). Printed, never held. */
  allocKbPerFrame: number;
  /** A route search over the loaded tiles, ms. */
  routeMs: number;
}

export interface Budgets { /** What each figure means and how it is held (prose, read by people). */ rules?: Record<string, string>; target: Record<Profile, Limits>; limit: Record<Profile, Limits> }

/** Figures that depend on the machine's speed, not on the build: a software renderer reports them but is not held to them. */
const HARDWARE_ONLY = new Set(['first frame', 'late parts', 'fps', 'worst frame', 'long tasks', 'mode switch', 'mode switch long task', 'loading screen painted', 'start complete', 'start complete, repeat visit', 'worst frame after the hand-off', 'tiles of the first view after the hand-off', 'scripts fetched after the hand-off', 'main-thread frame p95', 'input to state p95', 'draw calls per frame', 'draw calls in the core view', 'GPU uploads per frame p95', 'heap allocated per frame']); // the draw calls are the view's: a slower route covers other ground, so a software renderer's figure is not a player's. The handler's own time is held everywhere: it is a few lines of JS that run the same on any machine (0.1 ms on the CI runner).

/**
 * Figures that are printed against their limit and target but never fail a check. The input's time to state is its handler plus the
 * wait behind whatever the main thread was doing when the event arrived: the handler is a few lines of JS and is held (everywhere,
 * 0.1 ms measured); the wait is the length of the task the event arrived behind, so it swings with the frame it lands in (2 to 17 ms between
 * identical runs) and is bounded by the frame-time, long-task and worst-frame limits, which are held.
 */
const REPORT_ONLY = new Set(['input to state p95', 'heap allocated per frame']); // the allocation of a frame moves with when the collector runs: it points at garbage, it is no gate

export interface Check { name: string; value: number; limit: number; unit: string; ok: boolean; /** The figure only means something on a real GPU. */ hardwareOnly: boolean; /** Printed, never held (see REPORT_ONLY). */ reportOnly: boolean }

const checks = (r: ValleyResult, l: Limits): Check[] => {
  const fps = Math.min(r.exploreFps, r.walkFps);
  // a switch that never arrived (-1) counts as the 20 s the route waits for it
  const sw = Math.max(...[r.switchWalkMs, r.switchExploreMs, r.switchDriveMs].map((v) => (v < 0 ? 20000 : v)));
  const c = (name: string, value: number, limit: number, unit: string, atLeast = false): Check => ({ name, value, limit, unit, ok: atLeast ? value >= limit : value <= limit, hardwareOnly: HARDWARE_ONLY.has(name), reportOnly: REPORT_ONLY.has(name) });
  return [
    c('first frame', r.firstFrameS, l.firstFrameS, 's'),
    c('bytes before the first frame', r.bytesBeforeFirstFrame / 1024, l.bytesBeforeFirstFrameKb, 'KB gzip'),
    c('core JS before the first frame', r.coreJsBeforeFirstFrame / 1024, l.coreJsKb, 'KB gzip'),
    c('fps', fps, l.fps, 'fps', true),
    c('worst frame', r.worstFrameMs, l.worstFrameMs, 'ms'),
    c('long tasks', r.longTasks, l.longTasks, 'over 50 ms'),
    c('JS heap retained', r.heapAfterGcMb, l.heapMb, 'MB'),
    c('mode switch', sw, l.switchMs, 'ms'),
    c('mode switch long task', r.switchLongTaskMs, l.switchLongTaskMs, 'ms'),
    c('late parts', r.lateWorstS, l.lateS, 's after the loading screen goes (after the first frame, where there is none)'),
    c('loading screen painted', r.paintMs, l.paintMs, 'ms after the navigation began'),
    c('start complete', r.loadedS, l.loadedS, 's'),
    c('start complete, repeat visit', r.repeatLoadedS, l.repeatS, 's'),
    c('tiles of the first view after the hand-off', r.afterStartTiles, l.afterTiles, 'in 10 s'),
    c('scripts fetched after the hand-off', r.afterModules, l.afterModules, 'in 10 s'),
    c('worst frame after the hand-off', r.afterWorstFrameMs, l.afterWorstFrameMs, 'ms'),
    c('draw calls per tile', Math.max(r.tileDrawsLod0, r.tileDrawsLod1, r.tileDrawsLod2), l.tileDraws, 'per LOD'),
    c('main-thread frame p95', Math.max(r.mainExploreP95, r.mainWalkP95), l.mainP95Ms, 'ms'),
    c('input to state p95', Math.max(r.inputKeyP95, r.inputDragP95), l.inputP95Ms, 'ms'),
    c('input handler p95', Math.max(r.handlerKeyP95, r.handlerDragP95, r.handlerWheelP95), l.handlerP95Ms, 'ms'),
    c('draw calls per frame', r.drawsPerFrame, l.drawsPerFrame, 'calls'),
    c('draw calls in the core view', r.coreDraws ?? 0, l.coreDraws ?? Infinity, 'calls'),
    c('GPU uploads per frame p95', r.uploadP95Ms ?? 0, l.uploadP95Ms ?? Infinity, 'ms'),
    c('heap allocated per frame', Math.max(r.allocKbWalk ?? 0, r.allocKbExplore ?? 0), l.allocKbPerFrame ?? Infinity, 'KB'),
    c('route search', r.routeMs ?? -1, l.routeMs, 'ms'),
  ];
};

/** Held to the `limit` set: the breaches. A software renderer is not held to the figures that depend on the machine. */
export function violations(r: ValleyResult, budgets: Budgets): Check[] {
  return checks(r, budgets.limit[r.profile]).filter((c) => !c.ok && !c.reportOnly && (r.hardware || !c.hardwareOnly));
}

/** The same figures against the owner's `target` set, for the report. */
export function gaps(r: ValleyResult, budgets: Budgets): Check[] { return checks(r, budgets.target[r.profile]); }

const fixed = (n: number, d = 1) => n.toFixed(d);
const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
const mb = (n: number) => `${n.toFixed(0)} MB`;
const ms4 = (...v: number[]) => `${v.map((x) => x.toFixed(2)).join(' / ')} ms`;
const line = (cells: string[]) => `| ${cells.join(' | ')} |`;

/** [metric, value] rows of one run. */
export function valleyRows(r: ValleyResult): [string, string][] {
  const sw = (ms: number) => (ms < 0 ? 'n/a' : `${ms.toFixed(0)} ms`);
  return [
    ['loading screen painted', `${r.paintMs.toFixed(0)} ms after the navigation began (the page itself arrived at ${r.htmlMs.toFixed(0)} ms)`],
    ['start complete (the screen gone, the first view standing)', `${r.loadedS.toFixed(2)} s, after ${(r.bytesToLoaded / 1048576).toFixed(1)} MB on the wire (hand-off at ${r.handoffS.toFixed(2)} s; ${r.startTiles} tiles in the first view)`],
    ['start complete, repeat visit', `${r.repeatLoadedS.toFixed(2)} s (painted at ${r.repeatPaintMs.toFixed(0)} ms, ${(r.repeatBytes / 1024).toFixed(0)} KB on the network)`],
    ['in the 10 s after the hand-off', `${r.afterStartTiles} tiles of the first view arrived (${r.afterOtherTiles} beyond it), ${r.afterModules} scripts fetched, ${r.afterLateParts} late parts, worst frame ${r.afterWorstFrameMs.toFixed(0)} ms, ${r.afterFramesOver50} frames over 50 ms, ${r.afterLongTasks} long tasks`],
    ['time to the first frame of the city', `${r.firstFrameS.toFixed(2)} s`],
    ['bytes before the first frame (gzip)', `${kb(r.bytesBeforeFirstFrame)} in ${r.requestsBeforeFirstFrame} requests`],
    ['... of which core JS', kb(r.coreJsBeforeFirstFrame)],
    ['... of which world tiles', kb(r.worldBeforeFirstFrame)],
    ['fps, Explore across the valley', fixed(r.exploreFps)],
    ['fps, Walk in Asan', fixed(r.walkFps)],
    ['worst frame after the first', `${r.worstFrameMs.toFixed(0)} ms`],
    ['frames over 33 ms', String(r.slowFrames)],
    ['long tasks over 50 ms after the first frame', `${r.longTasks} (worst ${r.longTaskWorstMs.toFixed(0)} ms, ${r.longTaskMs.toFixed(0)} ms in all)`],
    ['JS heap after the route', `${mb(r.heapMb)} (${mb(r.heapAfterGcMb)} after a collection)`],
    ['GPU resources at the end (most geometries held)', `${r.geometries} geometries, ${r.textures} textures (${r.maxGeometries})`],
    ['mode switch to Walk', sw(r.switchWalkMs)],
    ['mode switch to Explore', sw(r.switchExploreMs)],
    ['mode switch to Drive', sw(r.switchDriveMs)],
    ['longest task inside a switch', `${r.switchLongTaskMs.toFixed(0)} ms`],
    ['bytes over the whole route', kb(r.bytesTotal)],
    ['draw calls per tile (full detail, buildings, terrain)', `${r.tileDrawsLod0}, ${r.tileDrawsLod1}, ${r.tileDrawsLod2}`],
    ['draw calls per frame (median)', r.drawsPerFrame.toFixed(0)],
    ['late parts, seconds after the first frame', Object.entries(r.lateAt).sort((a, b) => a[1] - b[1]).map(([n, t]) => `${n} ${t.toFixed(2)}`).join(', ') + (r.lateWorstS >= NEVER_S ? `; missing: ${LATE_PARTS.filter((n) => r.lateAt[n] === undefined).join(', ')}` : '')],
    ['triangles per frame (median)', r.trisPerFrame.toFixed(0)],
    ['draw calls and triangles in the core view (Walk in Asan)', `${(r.coreDraws ?? 0).toFixed(0)} calls, ${((r.coreTris ?? 0) / 1000).toFixed(0)}k triangles`],
    ['GPU uploads per frame (p95 / max)', ms4(r.uploadP95Ms ?? 0, r.uploadMaxMs ?? 0)],
    ['heap allocated per frame (Explore, Walk)', `${(r.allocKbExplore ?? 0).toFixed(1)} KB, ${(r.allocKbWalk ?? 0).toFixed(1)} KB`],
    ['route search, the longest over the loaded tiles (median of 9 batch medians)', (r.routeMs ?? -1) < 0 ? 'n/a' : `${r.routeMs.toFixed(2)} ms over ${r.routeNodes} nav nodes (+ ${(r.routePackMs ?? 0).toFixed(2)} ms to pack the graph after a tile change)`],
    ...(['Explore', 'Walk', 'Stream'] as const).map((w): [string, string] => [`main-thread ms per frame, ${w === 'Stream' ? 'streaming' : w} (p50 / p95 / p99 / max)`, ms4(r[`main${w}P50`], r[`main${w}P95`], r[`main${w}P99`], r[`main${w}Max`])]),
    ['frames over 16.7 ms on the main thread (Explore, Walk)', `${r.mainOver17Explore}, ${r.mainOver17Walk}`],
    ['longest gap between frames (Explore, Walk)', `${r.gapExploreMax.toFixed(0)} ms, ${r.gapWalkMax.toFixed(0)} ms`],
    ...(['Key', 'Drag', 'Wheel'] as const).map((k): [string, string] => [`input to state, ${k.toLowerCase()} (p50 / p95 / p99 / max)`, ms4(r[`input${k}P50`], r[`input${k}P95`], r[`input${k}P99`], r[`input${k}Max`])]),
    ...(['Key', 'Drag', 'Wheel'] as const).map((k): [string, string] => [`... of which the handler alone, ${k.toLowerCase()}`, ms4(r[`handler${k}P50`], r[`handler${k}P95`], r[`handler${k}P99`], r[`handler${k}Max`])]),
  ];
}

export function valleyTable(r: ValleyResult): string {
  return [line(['metric', r.label]), line(['---', '---']), ...valleyRows(r).map(([k, v]) => line([k, v]))].join('\n');
}

export function valleyCompare(a: ValleyResult, b: ValleyResult): string {
  const ra = valleyRows(a), rb = valleyRows(b);
  return [line(['metric', a.label, b.label]), line(['---', '---', '---']), ...ra.map(([k, v], i) => line([k, v, rb[i]![1]]))].join('\n');
}

/** The report of the check: every figure with its limit and its target. */
export function report(r: ValleyResult, budgets: Budgets): string {
  const lim = checks(r, budgets.limit[r.profile]);
  const tgt = checks(r, budgets.target[r.profile]);
  const rows = lim.map((c, i) => {
    const t = tgt[i]!;
    const held = c.reportOnly ? (c.ok ? 'reported, not held' : 'reported, not held (past the figure)') : c.ok ? 'ok' : c.hardwareOnly && !r.hardware ? 'not held (software renderer)' : 'OVER';
    const dir = c.name === 'fps' ? '>=' : '<=';
    return line([c.name, `${fixed(c.value, 1)} ${c.unit}`, `${dir} ${fixed(c.limit, 1)}`, held, `${dir} ${fixed(t.limit, 1)}: ${t.ok ? 'met' : 'not met'}`]);
  });
  return [`### ${r.profile} (${r.gpu}, ${r.viewport} at DPR ${r.dpr})`, line(['figure', 'measured', 'limit held today', 'limit', 'owner target']), line(['---', '---', '---', '---', '---']), ...rows].join('\n');
}

const middle = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2; };

/** The median of every figure over several runs of the same route. */
export function medianValley(runs: readonly ValleyResult[]): ValleyResult {
  if (runs.length === 0) throw new Error('no runs');
  const first = runs[0]!;
  const out: Record<string, unknown> = { ...first };
  for (const [k, v] of Object.entries(first)) if (typeof v === 'number') out[k] = middle(runs.map((r) => (r as unknown as Record<string, number>)[k]!));
  // each late part's median over the runs that had it; a part missing from any run stays missing
  const lateAt: Record<string, number> = {};
  for (const n of Object.keys(first.lateAt ?? {})) if (runs.every((r) => r.lateAt?.[n] !== undefined)) lateAt[n] = middle(runs.map((r) => r.lateAt[n]!));
  return { ...(out as unknown as ValleyResult), lateAt };
}

/** Long tasks that started after the first frame, and the longest of them inside each window. */
export function longTasksAfter(tasks: readonly { start: number; duration: number }[], after: number): { count: number; worstMs: number; totalMs: number } {
  let count = 0, worstMs = 0, totalMs = 0;
  for (const t of tasks) if (t.start >= after && t.duration > 50) { count++; totalMs += t.duration; worstMs = Math.max(worstMs, t.duration); }
  return { count, worstMs, totalMs };
}

/** The longest task that overlaps [from, to]. */
export function longestIn(tasks: readonly { start: number; duration: number }[], from: number, to: number): number {
  let worst = 0;
  for (const t of tasks) if (t.start < to && t.start + t.duration > from) worst = Math.max(worst, t.duration);
  return worst;
}

/** The worst gap between frame callbacks after `after`. */
export function worstGapAfter(frames: readonly { t: number }[], after: number): { worstMs: number; slow: number } {
  let worstMs = 0, slow = 0;
  for (let i = 1; i < frames.length; i++) {
    if (frames[i]!.t <= after) continue;
    const dt = frames[i]!.t - frames[i - 1]!.t;
    worstMs = Math.max(worstMs, dt);
    if (dt > 33.4) slow++;
  }
  return { worstMs, slow };
}
