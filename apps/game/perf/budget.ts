// The speed budgets of `bun run perf` and the check against them. Pure maths, no browser in here.
//
// One run is one profile (desktop or phone) along the valley route: Explore across the valley, the hand-off to Walk, a
// walk through Asan, the hand-off back and a drive. `budgets.json` holds two sets of numbers per profile: `target`,
// the owner's budgets, and `limit`, what the build must hold today (it only moves toward the target). `--check` fails
// on a `limit` breach and prints how far each figure is from its `target`.

export type Profile = 'desktop' | 'phone';

/** Every figure of one profile's route. */
export interface ValleyResult {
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
  /** When each late part was in (the vehicles, the maps, the landmarks and search, the sky, the air, the street, Sail and Fly, the missions, the audio), seconds after the first frame; a part that never arrived is absent. */
  lateAt: Record<string, number>;
  /** The last of the expected late parts to arrive, seconds after the first frame; `NEVER_S` when one never did. */
  lateWorstS: number;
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
}

export interface Budgets { target: Record<Profile, Limits>; limit: Record<Profile, Limits> }

/** Figures that depend on the machine's speed, not on the build: a software renderer reports them but is not held to them. */
const HARDWARE_ONLY = new Set(['first frame', 'late parts', 'fps', 'worst frame', 'long tasks', 'mode switch', 'mode switch long task']);

export interface Check { name: string; value: number; limit: number; unit: string; ok: boolean; /** The figure only means something on a real GPU. */ hardwareOnly: boolean }

const checks = (r: ValleyResult, l: Limits): Check[] => {
  const fps = Math.min(r.exploreFps, r.walkFps);
  // a switch that never arrived (-1) counts as the 20 s the route waits for it
  const sw = Math.max(...[r.switchWalkMs, r.switchExploreMs, r.switchDriveMs].map((v) => (v < 0 ? 20000 : v)));
  const c = (name: string, value: number, limit: number, unit: string, atLeast = false): Check => ({ name, value, limit, unit, ok: atLeast ? value >= limit : value <= limit, hardwareOnly: HARDWARE_ONLY.has(name) });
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
    c('late parts', r.lateWorstS, l.lateS, 's after the first frame'),
    c('draw calls per tile', Math.max(r.tileDrawsLod0, r.tileDrawsLod1, r.tileDrawsLod2), l.tileDraws, 'per LOD'),
  ];
};

/** Held to the `limit` set: the breaches. A software renderer is not held to the figures that depend on the machine. */
export function violations(r: ValleyResult, budgets: Budgets): Check[] {
  return checks(r, budgets.limit[r.profile]).filter((c) => !c.ok && (r.hardware || !c.hardwareOnly));
}

/** The same figures against the owner's `target` set, for the report. */
export function gaps(r: ValleyResult, budgets: Budgets): Check[] { return checks(r, budgets.target[r.profile]); }

const fixed = (n: number, d = 1) => n.toFixed(d);
const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
const mb = (n: number) => `${n.toFixed(0)} MB`;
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
    ['late parts, seconds after the first frame', Object.entries(r.lateAt).sort((a, b) => a[1] - b[1]).map(([n, t]) => `${n} ${t.toFixed(2)}`).join(', ') + (r.lateWorstS >= NEVER_S ? `; missing: ${LATE_PARTS.filter((n) => r.lateAt[n] === undefined).join(', ')}` : '')],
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
    const held = c.ok ? 'ok' : c.hardwareOnly && !r.hardware ? 'not held (software renderer)' : 'OVER';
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
