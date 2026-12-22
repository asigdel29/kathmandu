// The figures of one view of `bun run perf` from the page's frame log: what the frames of a window drew, uploaded and allocated. No browser in here.
import { percentile } from '../src/perf/latency.ts';
import type { FrameSample, Window } from './summary.ts';

export interface ViewFigures {
  /** Draw calls and triangles of a frame that drew, the median over the window. */
  draws: number;
  tris: number;
  /** Main-thread ms a frame spent in GPU uploads (textures and buffers), p95 and the worst over the window. */
  uploadP95Ms: number;
  uploadMaxMs: number;
  /** JS heap a frame allocated, KB: the growth from one frame to the next, averaged over the frames in which no collection ran. */
  allocKbPerFrame: number;
}

const median = (xs: number[]): number => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };

/** The figures of the frames whose callback lies in (from, to]. */
export function viewFigures(frames: readonly FrameSample[], w: Window): ViewFigures {
  const inside = frames.filter((f) => f.t > w.from && f.t <= w.to);
  const drew = inside.filter((f) => f.draws > 0);
  const up = inside.map((f) => f.upMs ?? 0);
  let grown = 0, steps = 0;
  for (let i = 1; i < inside.length; i++) {
    const a = inside[i - 1]!.heap, b = inside[i]!.heap;
    if (a === undefined || b === undefined) continue;
    if (b < a) continue; // a collection ran: what that frame allocated is not known, so it is left out
    steps++; grown += b - a;
  }
  return {
    draws: median(drew.map((f) => f.draws)),
    tris: median(drew.map((f) => f.tris ?? 0)),
    uploadP95Ms: percentile(up, 95),
    uploadMaxMs: up.length ? Math.max(...up) : 0,
    allocKbPerFrame: steps ? grown / steps / 1024 : 0,
  };
}
