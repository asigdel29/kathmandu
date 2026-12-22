/**
 * Pass / warn / fail for a measured frame.
 *
 * measure.py reports PASS or WARN per metric against its profile's ranges. A WARN on a density or detail metric
 * (print detail, bare area, paper tooth, corner luma, tilt-shift) is a note: the game's props are still being
 * replaced by paper models and the frames say so. A WARN on a HARD metric is a FAIL: those are the look's floor
 * (exposure, clipping, saturation, shadow and highlight colour) and a frame outside them is broken, not unfinished.
 *
 * Two escape hatches, both written down in known.json and both shown in the report:
 *  - a KNOWN gap: a hard WARN that exists on main today and is tolerated only inside a stated limit, so it can
 *    not get worse unnoticed; delete the entry when the card that fixes it lands.
 *  - a DIAGNOSTIC frame (the key-light-alone shot): it exists to show shadow shapes, its shadows are black by
 *    construction, so its hard metrics are notes.
 */
export interface Check { metric: string; value: number | string | null; status: string; note?: string }

export type Result = 'PASS' | 'WARN' | 'FAIL';

/** Metrics where a measure.py WARN fails the gate (the profile's own range decides the limits). */
export const HARD_METRICS = [
  'lumaP5', 'lumaP50', 'lumaP95', // overall exposure: too dark, washed out, or blown
  'clipPct', // blown pixels
  'satMean', 'greenPct', // plastic saturation, video-game grass
  'shadowWarmth', 'highlightWarmth', // grey or black shadows, blue-white paper
] as const;

/** A tolerated hard WARN: fine while the value stays inside [min, max]. */
export interface Known { min?: number; max?: number; why: string }
export type KnownGaps = Record<string, Known>;

export interface Verdict {
  result: Result;
  pass: number;
  warn: string[];
  fail: string[];
  known: string[];
}

export interface Options { known?: KnownGaps; diagnostic?: boolean }

const isHard = (m: string) => (HARD_METRICS as readonly string[]).includes(m);

function tolerated(c: Check, known: KnownGaps | undefined): boolean {
  const k = known?.[c.metric];
  if (!k || typeof c.value !== 'number') return false;
  return (k.min === undefined || c.value >= k.min) && (k.max === undefined || c.value <= k.max);
}

export function verdict(checks: Check[], opts: Options = {}): Verdict {
  const gated = checks.filter((c) => c.status === 'PASS' || c.status === 'WARN');
  const bad = gated.filter((c) => c.status === 'WARN');
  const hard = bad.filter((c) => isHard(c.metric));
  const known = opts.diagnostic ? [] : hard.filter((c) => tolerated(c, opts.known)).map((c) => c.metric);
  const fail = opts.diagnostic ? [] : hard.filter((c) => !known.includes(c.metric)).map((c) => c.metric);
  const warn = bad.filter((c) => !fail.includes(c.metric) && !known.includes(c.metric)).map((c) => c.metric);
  return { result: fail.length ? 'FAIL' : warn.length || known.length ? 'WARN' : 'PASS', pass: gated.length - bad.length, warn, fail, known };
}

/** A frame that never got measured (capture failed, file missing or blank) fails on its own. */
export function missing(why: string): Verdict {
  return { result: 'FAIL', pass: 0, warn: [], fail: [why], known: [] };
}

export interface Row { name: string; profile: string; what: string; verdict: Verdict; values?: Record<string, number | string | null>; diff?: DiffCell }

/** The frame against its stored reference (tools/look/diff.ts); no numbers when there is no reference. */
export interface DiffCell { result: Result; note: string; changedPct?: number; mad?: number }

const KEY_METRICS = ['lumaP50', 'lumaP95', 'clipPct', 'satMean', 'shadowWarmth'];

/** The markdown table of the report: one row per frame, failures first in the notes column. */
export function summaryTable(rows: Row[]): string {
  const head = ['| frame | profile | result | pass | notes |', '|---|---|---|---|---|'];
  const body = rows.map((r) => {
    const v = r.verdict;
    const notes = [
      v.fail.length ? `FAIL: ${v.fail.join(', ')}` : '',
      v.known.length ? `known: ${v.known.join(', ')}` : '',
      v.warn.length ? `warn: ${v.warn.join(', ')}` : '',
    ].filter(Boolean).join('; ') || '-';
    return `| ${r.name} | ${r.profile} | ${v.result} | ${v.pass} | ${notes} |`;
  });
  return [...head, ...body].join('\n');
}

/** Key numbers per frame, for a quick before/after read. */
export function valuesTable(rows: Row[]): string {
  const head = [`| frame | ${KEY_METRICS.join(' | ')} |`, `|---|${KEY_METRICS.map(() => '---').join('|')}|`];
  const body = rows.filter((r) => r.values).map((r) => `| ${r.name} | ${KEY_METRICS.map((k) => String(r.values?.[k] ?? '-')).join(' | ')} |`);
  return [...head, ...body].join('\n');
}

/** The diff of every frame against the reference of `platform`. */
export function diffTable(rows: Row[], platform: string): string {
  const head = [`references: \`tools/look/reference/${platform}/\``, '', '| frame | diff | changed | mean luma | notes |', '|---|---|---|---|---|'];
  const body = rows.map((r) => {
    const d = r.diff;
    if (!d) return `| ${r.name} | - | - | - | not compared |`;
    const num = (v: number | undefined, f: (v: number) => string) => (v === undefined ? '-' : f(v));
    return `| ${r.name} | ${d.result} | ${num(d.changedPct, (v) => `${v.toFixed(2)} %`)} | ${num(d.mad, (v) => v.toFixed(4))} | ${d.note} |`;
  });
  return [...head, ...body].join('\n');
}

/** The run's overall result: FAIL if any frame or its diff fails. */
export function overall(rows: Row[]): Result {
  const results = rows.flatMap((r) => [r.verdict.result, ...(r.diff ? [r.diff.result] : [])]);
  return results.includes('FAIL') ? 'FAIL' : results.includes('WARN') ? 'WARN' : 'PASS';
}
