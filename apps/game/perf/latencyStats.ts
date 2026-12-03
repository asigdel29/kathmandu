// The main-thread frame time and the input-to-state time of `bun run perf`, as flat numbers a table and a budget can hold. No browser in here.
import { percentile } from '../src/perf/latency.ts';

export type Quantile = 'P50' | 'P95' | 'P99' | 'Max';
export type MainWindow = 'Explore' | 'Walk' | 'Stream';
export type InputKind = 'Key' | 'Drag' | 'Wheel';
/** ms per frame on the main thread, from the start of the animation callback to its end, over the Explore route, the Walk route and the first seconds of streaming. */
export type MainFields = Record<`main${MainWindow}${Quantile}`, number>;
/** ms from the browser's stamp on an input event to the end of the handler that wrote its state. */
export type InputFields = Record<`input${InputKind}${Quantile}`, number>;
/** ms from the first line of the handler to its end (the handler alone, without the wait before it). */
export type HandlerFields = Record<`handler${InputKind}${Quantile}`, number>;

export const MAIN_WINDOWS: readonly MainWindow[] = ['Explore', 'Walk', 'Stream'];
export const INPUT_KINDS: readonly InputKind[] = ['Key', 'Drag', 'Wheel'];
export const QUANTILES: readonly Quantile[] = ['P50', 'P95', 'P99', 'Max'];

export interface Samples { t: readonly number[]; v: readonly number[] }
export interface Span { from: number; to: number }

export function quantiles(values: readonly number[]): Record<Quantile, number> {
  return { P50: percentile(values, 50), P95: percentile(values, 95), P99: percentile(values, 99), Max: values.length ? Math.max(...values) : 0 };
}

/** The values whose time lies in [from, to]. */
export function between(s: Samples, span: Span): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.t.length; i++) if (s.t[i]! >= span.from && s.t[i]! <= span.to) out.push(s.v[i]!);
  return out;
}

export function mainFields(frame: Samples, spans: Record<MainWindow, Span>): MainFields {
  const out = {} as Record<string, number>;
  for (const w of MAIN_WINDOWS) { const q = quantiles(between(frame, spans[w])); for (const k of QUANTILES) out[`main${w}${k}`] = q[k]; }
  return out as MainFields;
}

export function inputFields(inputs: Record<'key' | 'drag' | 'wheel' | 'keyRun' | 'dragRun' | 'wheelRun', Samples>, after: number): InputFields & HandlerFields {
  const out = {} as Record<string, number>;
  for (const k of INPUT_KINDS) {
    const key = k.toLowerCase() as 'key' | 'drag' | 'wheel';
    const total = quantiles(between(inputs[key], { from: after, to: Infinity })), run = quantiles(between(inputs[`${key}Run`], { from: after, to: Infinity }));
    for (const x of QUANTILES) { out[`input${k}${x}`] = total[x]; out[`handler${k}${x}`] = run[x]; }
  }
  return out as InputFields & HandlerFields;
}

/** The worst of a set of figures. */
export const worst = (xs: readonly number[]): number => Math.max(...xs);
