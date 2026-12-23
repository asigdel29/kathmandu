/**
 * The figures of the release smoke check (`bun run smoke`, `smoke/release.spec.ts`): how a frame of the game reads
 * (the mean and the spread of its luma), whether it shows a picture, and the Markdown table of the results that
 * `docs/perf.md` carries. Plain functions, so a unit test holds them and every browser runs the same check.
 */

/** The luma of a frame, from 0 (black) to 1 (white): its mean and its standard deviation. */
export interface FrameStats { mean: number; spread: number }

/** The result of one page in one browser, as the spec writes it to `dist/smoke/<browser>-<page>.json`. */
export interface SmokeResult {
  browser: string;
  version: string;
  /** The short name of the page (`tile`, `night`). */
  page: string;
  /** The path and query the browser opened. */
  url: string;
  /** Seconds from the navigation to `window.__ktmReady`. */
  readyS: number;
  mean: number;
  spread: number;
  /** The game's clock (hours) when the frame was read. */
  clock: number;
  errors: string[];
  pass: boolean;
}

/** Below this spread a frame is one flat colour: the canvas drew nothing, or drew a blank. */
export const MIN_SPREAD = 0.01;
/** A mean luma under this is a black frame; over `1 - MIN_MEAN` a white one. */
export const MIN_MEAN = 0.01;

/** The mean and spread of the Rec. 709 luma of an RGBA buffer (alpha ignored). */
export function frameStats(rgba: ArrayLike<number>): FrameStats {
  const n = Math.floor(rgba.length / 4);
  if (n === 0) return { mean: 0, spread: 0 };
  let sum = 0, sum2 = 0;
  for (let i = 0; i < n; i++) {
    const y = (0.2126 * rgba[i * 4]! + 0.7152 * rgba[i * 4 + 1]! + 0.0722 * rgba[i * 4 + 2]!) / 255;
    sum += y; sum2 += y * y;
  }
  const mean = sum / n;
  const spread = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const round = (v: number): number => Math.round(v * 1e6) / 1e6;
  return { mean: round(mean), spread: round(spread) };
}

/** Why a frame does not show a picture, or '' when it does. */
export function frameVerdict(s: FrameStats): string {
  if (s.spread < MIN_SPREAD) return `flat frame (luma spread ${s.spread.toFixed(3)})`;
  if (s.mean < MIN_MEAN) return `black frame (luma mean ${s.mean.toFixed(3)})`;
  if (s.mean > 1 - MIN_MEAN) return `white frame (luma mean ${s.mean.toFixed(3)})`;
  return '';
}

/** Hours as hh:mm. */
const clockText = (h: number): string => {
  const m = Math.round(h * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** The results as a Markdown table, sorted by browser and then by URL. */
export function reportTable(results: readonly SmokeResult[]): string {
  const rows = [...results].sort((a, b) => a.browser.localeCompare(b.browser) || a.url.localeCompare(b.url)).map((r) => [
    `${r.browser} ${r.version}`, `\`${r.url}\``, r.readyS.toFixed(1), r.mean.toFixed(2), r.spread.toFixed(2), clockText(r.clock),
    String(r.errors.length), r.pass ? 'pass' : `fail: ${r.errors[0] ?? 'no picture'}`,
  ]);
  return [
    '| Browser | Page | Ready (s) | Luma mean | Luma spread | Clock | Page errors | Result |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map((c) => `| ${c.join(' | ')} |`),
  ].join('\n');
}
