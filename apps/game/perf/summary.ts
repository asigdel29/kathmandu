// Pure maths of `bun run perf`: turns the page's frame log into the numbers of the table. No browser in here.

/** One animation-frame callback of the page's recorder: when it ran, and how many draw calls were issued since the one before. */
export interface FrameSample {
  t: number; draws: number; /** Triangles drawn since the frame before. */ tris?: number;
  /** Main-thread ms spent in GPU uploads (texture and buffer data) since the frame before. */ upMs?: number;
  /** The JS heap in use at the callback, bytes (`performance.memory`, precise with `--enable-precise-memory-info`). */ heap?: number;
}
export interface LongTask { start: number; duration: number }
export interface Window { from: number; to: number }

/** A frame counts as slow above this (30 fps). Frame callbacks arrive ~16.7 ms apart, so 33.4 skips timer jitter. */
export const SLOW_FRAME_MS = 33.4;
/** After a pause begins the picture may still settle (paper finishing a rise); the pause figure starts after this. */
export const SETTLE_S = 4;

export interface WalkStats { seconds: number; frames: number; drawn: number; fps: number; worstMs: number; slow: number }

/** Samples whose callback time lies in (from, to]; the interval of a sample is the gap to the one before it. */
function within(frames: readonly FrameSample[], w: Window): { dt: number; draws: number }[] {
  const out: { dt: number; draws: number }[] = [];
  for (let i = 1; i < frames.length; i++) {
    const f = frames[i]!;
    if (f.t > w.from && f.t <= w.to) out.push({ dt: f.t - frames[i - 1]!.t, draws: f.draws });
  }
  return out;
}

/** Frames drawn per second, the slowest frame and the number of slow frames over the given windows (the walking phases). */
export function walkStats(frames: readonly FrameSample[], windows: readonly Window[]): WalkStats {
  let seconds = 0, n = 0, drawn = 0, worst = 0, slow = 0;
  for (const w of windows) {
    seconds += (w.to - w.from) / 1000;
    for (const f of within(frames, w)) {
      n++;
      if (f.draws > 0) drawn++;
      if (f.dt > worst) worst = f.dt;
      if (f.dt > SLOW_FRAME_MS) slow++;
    }
  }
  return { seconds, frames: n, drawn, fps: seconds > 0 ? drawn / seconds : 0, worstMs: worst, slow };
}

/** Frames drawn per second in one window, starting `settleS` seconds in (the pause screen after it settles). */
export function drawRate(frames: readonly FrameSample[], w: Window, settleS = 0): number {
  const from = w.from + settleS * 1000;
  if (w.to <= from) return 0;
  const drawn = within(frames, { from, to: w.to }).filter((f) => f.draws > 0).length;
  return drawn / ((w.to - from) / 1000);
}

export function longTaskTotals(tasks: readonly LongTask[]): { count: number; totalMs: number; worstMs: number } {
  let total = 0, worst = 0;
  for (const t of tasks) { total += t.duration; if (t.duration > worst) worst = t.duration; }
  return { count: tasks.length, totalMs: total, worstMs: worst };
}

/** A resource-timing entry as the page reports it. */
export interface Resource { name: string; responseEnd: number; transferSize: number }

/** Requests for the world (tiles, manifest, heroes); everything else is the app itself. */
export const isWorld = (r: Resource): boolean => new URL(r.name).pathname.startsWith('/world/');

/** Bytes on the wire for everything whose response had finished when the first frame of the city was ready. */
export function bytesBefore(resources: readonly Resource[], readyAt: number, keep: (r: Resource) => boolean = () => true): { bytes: number; requests: number } {
  let bytes = 0, requests = 0;
  for (const r of resources) if (r.responseEnd <= readyAt && keep(r)) { bytes += r.transferSize; requests++; }
  return { bytes, requests };
}

export interface Result {
  label: string;
  gpu: string;
  viewport: string;
  /** The app's own files (page, scripts, styles, models, audio) and the world's (tiles) that had arrived by the first frame. */
  appBytesBeforeFirstFrame: number;
  appRequestsBeforeFirstFrame: number;
  worldBytesBeforeFirstFrame: number;
  worldRequestsBeforeFirstFrame: number;
  firstFrameS: number;
  walkFps: number;
  worstFrameMs: number;
  slowFrames: number;
  longTasks: number;
  longTaskMs: number;
  pauseFps: number;
  heapMb: number;
  heapAfterGcMb: number;
  bytesTotal: number;
  requestsTotal: number;
}

const mb = (n: number) => (n / 1048576).toFixed(0);
const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
const f1 = (n: number) => n.toFixed(1);

/** [metric, value] rows of one run. */
export function rows(r: Result): [string, string][] {
  return [
    ['bytes before the first frame, app', `${kb(r.appBytesBeforeFirstFrame)} (${r.appRequestsBeforeFirstFrame} requests)`],
    ['bytes before the first frame, world tiles', `${kb(r.worldBytesBeforeFirstFrame)} (${r.worldRequestsBeforeFirstFrame} requests)`],
    ['time to the first frame of the city', `${(r.firstFrameS).toFixed(2)} s`],
    ['fps while walking', f1(r.walkFps)],
    ['worst frame', `${r.worstFrameMs.toFixed(0)} ms`],
    ['frames over 33 ms', String(r.slowFrames)],
    ['long tasks', `${r.longTasks} (${r.longTaskMs.toFixed(0)} ms)`],
    ['fps on the pause screen, after it settles', f1(r.pauseFps)],
    ['JS heap at the end', `${mb(r.heapMb * 1048576)} MB (${mb(r.heapAfterGcMb * 1048576)} MB after a collection)`],
    ['bytes over the whole route', `${kb(r.bytesTotal)} (${r.requestsTotal} requests)`],
  ];
}

const line = (cells: string[]) => `| ${cells.join(' | ')} |`;

/** One run as a markdown table. */
export function table(r: Result): string {
  const body = rows(r);
  return [line(['metric', r.label]), line(['---', '---']), ...body.map(([k, v]) => line([k, v]))].join('\n');
}

/** Two runs side by side. */
export function compare(a: Result, b: Result): string {
  const ra = rows(a), rb = rows(b);
  return [line(['metric', a.label, b.label]), line(['---', '---', '---']), ...ra.map(([k, v], i) => line([k, v, rb[i]![1]]))].join('\n');
}

const middle = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2; };

/** The median of every figure over several runs of the same route (one run is noisy on a busy machine). */
export function median(runs: readonly Result[]): Result {
  if (runs.length === 0) throw new Error('no runs');
  const first = runs[0]!;
  const out: Record<string, string | number> = { ...first };
  for (const [k, v] of Object.entries(first)) if (typeof v === 'number') out[k] = middle(runs.map((r) => (r as unknown as Record<string, number>)[k]!));
  return out as unknown as Result;
}
