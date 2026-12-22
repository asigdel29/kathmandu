/**
 * The look gate's frame comparison: each frame of a pull request against the same frame of `main` (the baseline).
 *
 * The hosted runners draw in software (SwiftShader), and two runs of one commit do not give the same bytes: the
 * dithering, the anti-aliasing and the prop sway move single pixels. The comparison is therefore perceptual, not exact:
 * both frames are blurred with a 3x3 box first (single-pixel noise fades, a moved shadow does not), and a pixel counts
 * as changed when one channel moves by more than `threshold` steps (of 255). A frame fails when the share of changed
 * pixels or the mean absolute difference passes its limit. The measured noise is in docs/runbooks/look.md.
 *
 *   bun tools/look/diff.ts <frames dir> <baseline dir> [--accept]    compare every PNG of the baseline; exit 1 on a FAIL
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng, encodePng, type Rgba } from './png.ts';

export type Img = Rgba;
export interface DiffOptions {
  /** A channel step above this (0-255) marks a pixel changed. */
  threshold?: number;
  /** Box blur radius applied to both frames first, px (0: exact pixels). */
  blur?: number;
}
export interface DiffResult {
  width: number; height: number;
  /** Mean absolute difference over the RGB channels of every pixel, in steps of 255 (blurred frames). */
  mad: number;
  /** Changed pixels, and their share of the frame in percent. */
  over: number; overPct: number;
  /** The baseline in faint grey, the changed pixels in red (stronger for a bigger change). */
  image: Img;
}
export interface Limit { mad: number; overPct: number }

export const DEFAULT_THRESHOLD = 24;
export const DEFAULT_BLUR = 1;
/** Past either figure a frame has changed (docs/runbooks/look.md, "Comparing with main", has the noise these sit above). */
export const DEFAULT_LIMIT: Limit = { mad: 1.5, overPct: 0.5 };

/** Separable box blur of the RGB channels, radius r, edges clamped. */
function blurRgb(img: Img, r: number): Float32Array {
  const { width: w, height: h, data } = img;
  const tmp = new Float32Array(w * h * 3); const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0; for (let k = -r; k <= r; k++) s += data[(y * w + Math.min(w - 1, Math.max(0, x + k))) * 4 + c]!;
    tmp[(y * w + x) * 3 + c] = s / (2 * r + 1);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0; for (let k = -r; k <= r; k++) s += tmp[(Math.min(h - 1, Math.max(0, y + k)) * w + x) * 3 + c]!;
    out[(y * w + x) * 3 + c] = s / (2 * r + 1);
  }
  return out;
}

export function diffImages(a: Img, b: Img, opts: DiffOptions = {}): DiffResult {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`diff: frame size ${b.width}x${b.height} is not the baseline's ${a.width}x${a.height}`);
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD; const r = opts.blur ?? DEFAULT_BLUR;
  const n = a.width * a.height;
  const pa = r > 0 ? blurRgb(a, r) : undefined; const pb = r > 0 ? blurRgb(b, r) : undefined;
  const ch = (img: Img, p: Float32Array | undefined, i: number, c: number) => (p ? p[i * 3 + c]! : img.data[i * 4 + c]!);
  const image = new Uint8Array(n * 4);
  let sum = 0; let over = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let c = 0; c < 3; c++) { const d = Math.abs(ch(a, pa, i, c) - ch(b, pb, i, c)); sum += d; if (d > m) m = d; }
    const j = i * 4;
    if (m > threshold) {
      over++;
      const k = Math.min(1, m / 128);
      image[j] = 255; image[j + 1] = image[j + 2] = Math.round(120 * (1 - k));
    } else {
      const luma = 0.299 * a.data[j]! + 0.587 * a.data[j + 1]! + 0.114 * a.data[j + 2]!;
      image[j] = image[j + 1] = image[j + 2] = Math.round(200 + luma * 0.2);
    }
    image[j + 3] = 255;
  }
  return { width: a.width, height: a.height, mad: sum / (n * 3), over, overPct: (over / n) * 100, image: { width: a.width, height: a.height, data: image } };
}

export type DiffStatus = 'same' | 'FAIL' | 'accepted' | 'no baseline';

/** A frame past its limit fails, unless the pull request has the `paper` label: then the reviewer accepts the new frame. */
export function judge(d: { mad: number; overPct: number }, limit: Limit, accept: boolean): Exclude<DiffStatus, 'no baseline'> {
  if (d.mad <= limit.mad && d.overPct <= limit.overPct) return 'same';
  return accept ? 'accepted' : 'FAIL';
}

export interface DiffRow { name: string; status: DiffStatus; mad?: number; overPct?: number; limit: Limit; note?: string }
export interface Comparison { baseline: boolean; rows: DiffRow[]; result: 'PASS' | 'WARN' | 'FAIL' }

/**
 * Each named frame in `framesDir` against the same file in `baselineDir`; writes `<name>.diff.png` beside the frame.
 * `baseline: false` when the baseline holds no frame at all (the caller warns: "no baseline"). A frame missing from one
 * side is reported, not failed: the measure gate already fails a frame that was not captured.
 */
export function compareFrames(framesDir: string, baselineDir: string, names: string[], opts: { accept: boolean; limits?: Record<string, Limit> }): Comparison {
  const have = existsSync(baselineDir) ? readdirSync(baselineDir).filter((f) => f.endsWith('.png') && !f.endsWith('.diff.png')) : [];
  if (have.length === 0) return { baseline: false, rows: [], result: 'WARN' };
  const rows: DiffRow[] = names.map((name) => {
    const limit = opts.limits?.[name] ?? DEFAULT_LIMIT;
    const base = join(baselineDir, `${name}.png`); const cur = join(framesDir, `${name}.png`);
    if (!existsSync(base)) return { name, status: 'no baseline', limit, note: 'not in the baseline' };
    if (!existsSync(cur)) return { name, status: 'no baseline', limit, note: 'no frame this run' };
    try {
      const d = diffImages(decodePng(readFileSync(base)), decodePng(readFileSync(cur)));
      writeFileSync(join(framesDir, `${name}.diff.png`), encodePng(d.image));
      return { name, status: judge(d, limit, opts.accept), mad: d.mad, overPct: d.overPct, limit };
    } catch (e) {
      return { name, status: opts.accept ? 'accepted' : 'FAIL', limit, note: (e as Error).message };
    }
  });
  const result = rows.some((r) => r.status === 'FAIL') ? 'FAIL' : rows.some((r) => r.status !== 'same') ? 'WARN' : 'PASS';
  return { baseline: true, rows, result };
}

/** The markdown table for the report and the PR comment. */
export function diffTable(c: Comparison): string {
  if (!c.baseline) return '**no baseline**: no frames of `main` to compare with (the `look-baseline` artifact is made by the look job on each push to `main`). This run is not compared.';
  const f = (n: number | undefined, d: number) => (n === undefined ? '-' : n.toFixed(d));
  const head = ['| frame | vs main | mean abs diff | changed px | limit | note |', '|---|---|---|---|---|---|'];
  const body = c.rows.map((r) => `| ${r.name} | ${r.status} | ${f(r.mad, 2)} | ${r.overPct === undefined ? '-' : `${f(r.overPct, 3)} %`} | ${r.limit.mad} / ${r.limit.overPct} % | ${r.note ?? (r.status === 'same' ? '-' : `see ${r.name}.diff.png`)} |`);
  return [...head, ...body].join('\n');
}

if (import.meta.main) {
  const [frames, base] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!frames || !base) { console.error('usage: bun tools/look/diff.ts <frames dir> <baseline dir> [--accept]'); process.exit(2); }
  const names = readdirSync(base).filter((f) => f.endsWith('.png') && !f.endsWith('.diff.png')).map((f) => f.slice(0, -4)).sort();
  const c = compareFrames(frames, base, names, { accept: process.argv.includes('--accept') });
  console.log(diffTable(c));
  process.exit(c.result === 'FAIL' ? 1 : 0);
}
