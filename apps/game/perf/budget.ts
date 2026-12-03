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
  /** The p95 of the main-thread time of a frame (the slower of Explore and Walk), ms. */
  mainP95Ms: number;
  /** The p95 of the time from the browser's stamp on a key or drag event to the end of the handler that writes its state (the slower of the two), ms. */
  inputP95Ms: number;
  /** The p95 of the handlers' own time (the slowest of keys, drag, wheel), ms. */
  handlerP95Ms: number;
  /** Draw calls of a whole frame, the median. */
  drawsPerFrame: number;
}

export interface Budgets { /** What each figure means and how it is held (prose, read by people). */ rules?: Record<string, string>; target: Record<Profile, Limits>; limit: Record<Profile, Limits> }

/** Figures that depend on the machine's speed, not on the build: a software renderer reports them but is not held to them. */
const HARDWARE_ONLY = new Set(['first frame', 'fps', 'worst frame', 'long tasks', 'mode switch', 'mode switch long task', 'main-thread frame p95', 'input to state p95', 'draw calls per frame']); // the draw calls are the view's: a slower route covers other ground, so a software renderer's figure is not a player's. The handler's own time is held everywhere: it is a few lines of JS that run the same on any machine (0.1 ms on the CI runner).

/**
 * Figures that are printed against their limit and target but never fail a check. The input's time to state is its handler plus the
 * wait behind whatever the main thread was doing when the event arrived: the handler is a few lines of JS and is held (everywhere,
 * 0.1 ms measured); the wait is the length of the task the event arrived behind, so it swings with the frame it lands in (2 to 17 ms between
 * identical runs) and is bounded by the frame-time, long-task and worst-frame limits, which are held.
 */
const REPORT_ONLY = new Set(['input to state p95']);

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
    c('draw calls per tile', Math.max(r.tileDrawsLod0, r.tileDrawsLod1, r.tileDrawsLod2), l.tileDraws, 'per LOD'),
    c('main-thread frame p95', Math.max(r.mainExploreP95, r.mainWalkP95), l.mainP95Ms, 'ms'),
    c('input to state p95', Math.max(r.inputKeyP95, r.inputDragP95), l.inputP95Ms, 'ms'),
    c('input handler p95', Math.max(r.handlerKeyP95, r.handlerDragP95, r.handlerWheelP95), l.handlerP95Ms, 'ms'),
    c('draw calls per frame', r.drawsPerFrame, l.drawsPerFrame, 'calls'),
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
    ['triangles per frame (median)', r.trisPerFrame.toFixed(0)],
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
  const out: Record<string, string | number | boolean> = { ...first };
  for (const [k, v] of Object.entries(first)) if (typeof v === 'number') out[k] = middle(runs.map((r) => (r as unknown as Record<string, number>)[k]!));
  return out as unknown as ValleyResult;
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
