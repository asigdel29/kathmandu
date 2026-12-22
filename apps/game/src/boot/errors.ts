/**
 * The error log.
 *
 * Each `error` and `unhandledrejection` of the page (and each late part that fails) goes into a fixed buffer of the
 * last 20 entries. The `?debug` card shows the buffer (ui/ErrorsCard.ts), and `window.__ktmErrors()` gives it for a
 * bug report. Each entry is offered to the error report (boot/reporter.ts), which loads with the first error and
 * sends at most one report in 60 s.
 *
 * This module is in the first frame's script: keep it small.
 */

export const ERROR_LIMIT = 20;

/** Where an entry came from: the window (`error`, `rejection`) or a late part that failed. */
export type ErrorKind = 'error' | 'rejection' | 'late';
export interface ErrorEntry { kind: ErrorKind; message: string; stack: string; at: number; part?: string }
/** What a report says about the game besides the error. */
export interface ReportContext { build: string; mode: string; tile: string }

export function entryOf(kind: ErrorKind, reason: unknown, at: number, part?: string): ErrorEntry {
  const err = reason instanceof Error ? reason : undefined;
  const e: ErrorEntry = { kind, message: err ? err.message : String(reason), stack: err?.stack ?? '', at };
  if (part) e.part = part;
  return e;
}

/** The last `ERROR_LIMIT` entries, oldest first. */
export class ErrorLog {
  private ring: ErrorEntry[] = [];
  /** Every entry seen, the dropped ones too. */
  total = 0;
  onChange?: () => void;
  push(e: ErrorEntry): void {
    this.ring.push(e);
    if (this.ring.length > ERROR_LIMIT) this.ring.shift();
    this.total++;
    this.onChange?.();
  }
  list(): ErrorEntry[] { return this.ring.slice(); }
}

export interface ErrorSink { log: ErrorLog; capture(kind: ErrorKind, reason: unknown, part?: string): void }
/** The part of an `error` or `unhandledrejection` event the log reads. */
export interface ErrorEventLike { error?: unknown; message?: string; reason?: unknown }
interface Target { addEventListener(type: string, fn: (e: ErrorEventLike) => void): void }
const NO_CONTEXT: ReportContext = { build: '', mode: '', tile: '' };

/** Listens on `target`, logs each error and hands it, with the context of the moment, to `report`. */
export function installErrorCapture(target: Target, o: { log: ErrorLog; report: (e: ErrorEntry, ctx: ReportContext) => void; context: () => ReportContext; now?: () => number }): ErrorSink {
  const now = o.now ?? (() => performance.now());
  const capture = (kind: ErrorKind, reason: unknown, part?: string): void => {
    const e = entryOf(kind, reason, now(), part);
    o.log.push(e);
    let ctx = NO_CONTEXT;
    try { ctx = o.context(); } catch { /* the game is not up yet */ }
    try { o.report(e, ctx); } catch { /* a report never throws back */ }
  };
  target.addEventListener('error', (ev) => { capture('error', ev.error ?? ev.message); });
  target.addEventListener('unhandledrejection', (ev) => { capture('rejection', ev.reason); });
  return { log: o.log, capture };
}

/** What the game fills in once it knows its mode and tile. */
export const reportContext: { get: () => ReportContext } = { get: () => NO_CONTEXT };

let sink: ErrorSink | undefined;
/** The page's one error sink, installed by the entry before the game's code runs. */
export function pageErrors(): ErrorSink {
  if (sink) return sink;
  let reporter: Promise<typeof import('./reporter.ts')> | undefined;
  const report = (e: ErrorEntry, ctx: ReportContext): void => {
    void (reporter ??= import('./reporter.ts')).then((m) => { m.pageReporter.offer(e, ctx, e.at); }, () => undefined);
  };
  sink = installErrorCapture(window as unknown as Target, { log: new ErrorLog(), report, context: () => reportContext.get() });
  (window as unknown as { __ktmErrors: () => ErrorEntry[] }).__ktmErrors = () => sink!.log.list();
  return sink;
}
