// bun apps/game/perf/cpuTop.ts <cpuprofile.json> [self|total] [rows]: where a `--cpuprofile` run spent the main thread, by function.
// `total` counts a function's time with everything it called (each function once per stack), `self` only its own lines.
// The same module answers `bun run perf -- --cpuprofile` with what each long task was made of (`longTaskBreakdown`).
import { readFileSync } from 'node:fs';

interface Node { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }
export interface CpuProfile { nodes: Node[]; samples: number[]; timeDeltas: number[]; startTime?: number }

const keyOf = (n: Node) => `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('/').pop() ?? ''}:${n.callFrame.lineNumber}`;

function index(p: CpuProfile) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  // the time of every sample, in microseconds on the profiler's clock
  const at: number[] = []; let t = p.startTime ?? 0;
  for (const d of p.timeDeltas) { t += d; at.push(t); }
  return { byId, parent, at };
}

/** Time (us, profiler clock) at which the function `name` first ran, or undefined. */
export function firstSampleOf(p: CpuProfile, name: string): number | undefined {
  const { byId, at } = index(p);
  for (let i = 0; i < p.samples.length; i++) if (byId.get(p.samples[i]!)?.callFrame.functionName === name) return at[i];
  return undefined;
}

/** For each window [from, to) in ms of the page's clock: the functions that took the most of it, each with everything it called. */
export function longTaskBreakdown(p: CpuProfile, offsetUs: number, windows: { from: number; to: number; label: string }[], rows = 7): string[] {
  const { byId, parent, at } = index(p);
  return windows.map((w) => {
    const a = w.from * 1000 + offsetUs, b = w.to * 1000 + offsetUs;
    const total = new Map<string, number>(), self = new Map<string, number>();
    let busy = 0;
    for (let i = 0; i < p.samples.length; i++) {
      if (at[i]! < a || at[i]! >= b) continue;
      const dt = p.timeDeltas[i + 1] ?? p.timeDeltas[i]!;
      const leaf = byId.get(p.samples[i]!);
      if (!leaf || leaf.callFrame.functionName === '(idle)') continue;
      busy += dt;
      self.set(keyOf(leaf), (self.get(keyOf(leaf)) ?? 0) + dt);
      const seen = new Set<string>();
      for (let id: number | undefined = p.samples[i]; id !== undefined; id = parent.get(id)) {
        const k = keyOf(byId.get(id)!);
        if (seen.has(k) || k.startsWith('(root)') || k.startsWith('(program)')) continue;
        seen.add(k);
        total.set(k, (total.get(k) ?? 0) + dt);
      }
    }
    const fmt = (m: Map<string, number>, n: number) => [...m].sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, us]) => `${(us / 1000).toFixed(0)}ms ${k.replace(/ index-[^:]*/, '')}`).join(' | ');
    return `  ${w.label}: ${(busy / 1000).toFixed(0)} ms busy: ${fmt(total, rows)}
      self: ${fmt(self, 5)}`;
  });
}

/** The same, summed over every window: what a set of slow frames was made of, all together (by self time and with callees). */
export function summedBreakdown(p: CpuProfile, offsetUs: number, windows: { from: number; to: number }[], rows = 14): string {
  const { byId, parent, at } = index(p);
  const total = new Map<string, number>(), self = new Map<string, number>();
  let busy = 0, w = 0;
  for (let i = 0; i < p.samples.length; i++) {
    const t = at[i]!;
    while (w < windows.length && windows[w]!.to * 1000 + offsetUs <= t) w++;
    if (w >= windows.length) break;
    if (t < windows[w]!.from * 1000 + offsetUs) continue;
    const dt = p.timeDeltas[i + 1] ?? p.timeDeltas[i]!;
    const leaf = byId.get(p.samples[i]!);
    if (!leaf || leaf.callFrame.functionName === '(idle)') continue;
    busy += dt;
    self.set(keyOf(leaf), (self.get(keyOf(leaf)) ?? 0) + dt);
    const seen = new Set<string>();
    for (let id: number | undefined = p.samples[i]; id !== undefined; id = parent.get(id)) {
      const k = keyOf(byId.get(id)!);
      if (seen.has(k) || k.startsWith('(root)') || k.startsWith('(program)')) continue;
      seen.add(k);
      total.set(k, (total.get(k) ?? 0) + dt);
    }
  }
  const fmt = (m: Map<string, number>) => [...m].sort((x, y) => y[1] - x[1]).slice(0, rows).map(([k, us]) => `${(us / 1000).toFixed(0).padStart(6)} ms ${k.replace(/ index-[^:]*/, '')}`).join('\n');
  return `${windows.length} frames, ${(busy / 1000).toFixed(0)} ms of work\nby self time:\n${fmt(self)}\nwith callees:\n${fmt(total)}`;
}

/**
 * The largest costs of one frame over a span of the route: for each function, the main-thread time per frame of the span, by its own
 * lines (`self`) and with everything it called (`total`), idle time left out. `frames` is the number of frames the span drew.
 */
export function perFrameCosts(p: CpuProfile, offsetUs: number, span: { from: number; to: number }, frames: number, rows = 15): { self: [string, number][]; total: [string, number][]; busyMsPerFrame: number } {
  const { byId, parent, at } = index(p);
  const a = span.from * 1000 + offsetUs, b = span.to * 1000 + offsetUs;
  const total = new Map<string, number>(), self = new Map<string, number>();
  let busy = 0;
  for (let i = 0; i < p.samples.length; i++) {
    if (at[i]! < a || at[i]! >= b) continue;
    const dt = p.timeDeltas[i + 1] ?? p.timeDeltas[i]!;
    const leaf = byId.get(p.samples[i]!);
    if (!leaf || leaf.callFrame.functionName === '(idle)') continue;
    busy += dt;
    self.set(keyOf(leaf), (self.get(keyOf(leaf)) ?? 0) + dt);
    const seen = new Set<string>();
    for (let id: number | undefined = p.samples[i]; id !== undefined; id = parent.get(id)) {
      const k = keyOf(byId.get(id)!);
      if (seen.has(k) || k.startsWith('(root)')) continue;
      seen.add(k);
      total.set(k, (total.get(k) ?? 0) + dt);
    }
  }
  const per = (m: Map<string, number>): [string, number][] => [...m].sort((x, y) => y[1] - x[1]).slice(0, rows).map(([k, us]) => [k.replace(/ index-[^:]*/, ''), us / 1000 / Math.max(1, frames)]);
  return { self: per(self), total: per(total), busyMsPerFrame: busy / 1000 / Math.max(1, frames) };
}

if (import.meta.main) {
  const [file, mode = 'total', rows = '60'] = process.argv.slice(2);
  if (!file) throw new Error('usage: bun apps/game/perf/cpuTop.ts <cpuprofile.json> [self|total] [rows]');
  const p = JSON.parse(readFileSync(file, 'utf8')) as CpuProfile;
  const { byId, parent } = index(p);
  const total = new Map<string, number>(), self = new Map<string, number>();
  p.samples.forEach((id, i) => {
    const dt = p.timeDeltas[i] ?? 0;
    const leaf = byId.get(id);
    if (!leaf) return;
    self.set(keyOf(leaf), (self.get(keyOf(leaf)) ?? 0) + dt);
    const seen = new Set<string>();
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const k = keyOf(byId.get(at)!);
      if (seen.has(k)) continue;
      seen.add(k);
      total.set(k, (total.get(k) ?? 0) + dt);
    }
  });
  const m = mode === 'self' ? self : total;
  for (const [k, us] of [...m].sort((a, b) => b[1] - a[1]).slice(0, Number(rows))) console.log(`${(us / 1000).toFixed(0).padStart(7)} ms  ${k}`);
}
