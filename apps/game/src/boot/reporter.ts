/**
 * The error report (boot/errors.ts keeps the log; this sends). It loads with the first error, so the first frame's
 * script does not carry it.
 *
 * A report holds the kind, the message, the stack (cut at 4 kB), the build, the mode, the tile and the late part that
 * failed. It holds no position history and no personal data. A page load sends at most one report in 60 s, to
 * `/api/report` (functions/api/report.ts). A send that fails does nothing.
 */
import type { ErrorEntry, ErrorKind, ReportContext } from './errors.ts';

export const STACK_LIMIT = 4096;
export const MESSAGE_LIMIT = 500;
export const REPORT_EVERY_MS = 60_000;

export interface Report extends ReportContext { kind: ErrorKind; message: string; stack: string; part?: string }

export function buildReport(e: ErrorEntry, ctx: ReportContext): Report {
  const r: Report = { kind: e.kind, message: e.message.slice(0, MESSAGE_LIMIT), stack: e.stack.slice(0, STACK_LIMIT), build: ctx.build, mode: ctx.mode, tile: ctx.tile };
  if (e.part) r.part = e.part;
  return r;
}

/** Sends one report, then none until `REPORT_EVERY_MS` has passed. */
export class Reporter {
  private last = -Infinity;
  constructor(private send: (body: string) => void, private everyMs = REPORT_EVERY_MS) {}
  offer(e: ErrorEntry, ctx: ReportContext, now: number): boolean {
    if (now - this.last < this.everyMs) return false;
    this.last = now;
    try { this.send(JSON.stringify(buildReport(e, ctx))); } catch { /* a failed send does nothing */ }
    return true;
  }
}

/** A POST that outlives the page; its failure is dropped. */
export const postTo = (url: string) => (body: string): void => {
  void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
};

/** The page's reporter. */
export const pageReporter = new Reporter(postTo(`${import.meta.env.BASE_URL}api/report`));
