/**
 * The command line of `bun run trailer` (`render.ts`), and the ffmpeg command that joins its frames. Plain
 * functions, so a unit test holds them.
 */
import { TRAILER_SECONDS } from './path.ts';

export interface TrailerArgs {
  /** The game to film: a dev server, a preview of a build, or the deployed app. */
  base: string;
  fps: number;
  width: number;
  height: number;
  /** The folder for `frames/` and `trailer.mp4`. */
  out: string;
  /** Film only the seconds from `from` to `to` of the path (a preview of one part). */
  from: number;
  to: number;
  /** Keep every n-th frame only (a fast preview; the video then plays faster). */
  every: number;
  /** Join the frames to `trailer.mp4` with ffmpeg when it is installed. */
  video: boolean;
  /** Visit the path once before filming, so the tiles of every frame are in the browser's cache. */
  prewarm: boolean;
  /** Show the browser window. */
  headed: boolean;
}

export const USAGE = 'usage: bun run trailer [--base <url>] [--fps 30] [--size 1920x1080] [--out dist/trailer] [--from 0] [--to 60] [--every 1] [--no-video] [--no-prewarm] [--headed]';

/** Read the command line; throws the usage on an option it does not know or a value it cannot use. */
export function parseArgs(argv: readonly string[]): TrailerArgs {
  const a: TrailerArgs = { base: 'http://localhost:5186', fps: 30, width: 1920, height: 1080, out: 'dist/trailer', from: 0, to: TRAILER_SECONDS, every: 1, video: true, prewarm: true, headed: false };
  const num = (v: string | undefined, min: number, max: number): number => {
    const n = Number(v);
    if (v === undefined || !Number.isFinite(n) || n < min || n > max) throw new Error(USAGE);
    return n;
  };
  for (let k = 0; k < argv.length; k++) {
    const o = argv[k]!;
    if (o === '--base' && argv[k + 1]) a.base = argv[++k]!.replace(/\/+$/, '');
    else if (o === '--fps') a.fps = num(argv[++k], 1, 120);
    else if (o === '--size') {
      const m = /^(\d+)x(\d+)$/.exec(argv[++k] ?? '');
      if (!m || Number(m[1]) % 2 || Number(m[2]) % 2) throw new Error(USAGE); // H.264 in yuv420p needs even sides
      a.width = Number(m[1]); a.height = Number(m[2]);
    } else if (o === '--out' && argv[k + 1]) a.out = argv[++k]!;
    else if (o === '--from') a.from = num(argv[++k], 0, TRAILER_SECONDS);
    else if (o === '--to') a.to = num(argv[++k], 0, TRAILER_SECONDS);
    else if (o === '--every') a.every = Math.floor(num(argv[++k], 1, 1000));
    else if (o === '--no-video') a.video = false;
    else if (o === '--no-prewarm') a.prewarm = false;
    else if (o === '--headed') a.headed = true;
    else throw new Error(USAGE);
  }
  if (a.to <= a.from) throw new Error(USAGE);
  return a;
}

/** The times (seconds on the path) of the frames to film, in order. */
export function frameTimes(a: Pick<TrailerArgs, 'fps' | 'from' | 'to' | 'every'>): number[] {
  const first = Math.ceil(a.from * a.fps - 1e-9) || 0, last = Math.floor(a.to * a.fps + 1e-9);
  const out: number[] = [];
  for (let i = first; i <= last; i += a.every) out.push(i / a.fps);
  return out;
}

/** The ffmpeg arguments that join `frames/%05d.png` into an MP4 every platform plays (H.264, yuv420p, faststart). */
export function ffmpegArgs(framesDir: string, fps: number, video: string): string[] {
  return ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${framesDir}/%05d.png`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video];
}
