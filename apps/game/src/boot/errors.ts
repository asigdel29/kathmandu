/**
 * What the game does when something goes wrong after the start: a lost drawing context shows a paper card (the game is
 * saved first, so a reload resumes at the same place), and an error or an unhandled rejection is kept in a small log and
 * sent as one short report (`functions/api/report.ts`) at most once a minute. A report holds the message, the stack, the
 * build id, the mode and the tile: no position history and no personal data. A failed send does nothing.
 */

/** Errors kept in the log (the newest; `window.__ktmErrors`). */
export const ERROR_LOG_SIZE = 20;
/** The stack is cut at this many UTF-8 bytes, the message at MESSAGE_MAX characters. */
export const STACK_MAX_BYTES = 4096;
export const MESSAGE_MAX = 500;
/** One report per page load in this time, ms. */
export const REPORT_EVERY_MS = 60_000;
export const REPORT_URL = '/api/report';

declare const __KTM_BUILD__: string | undefined;
/** The build id the bundler wrote in (empty in development). */
export const buildOf = (): string => (typeof __KTM_BUILD__ === 'string' ? __KTM_BUILD__ : '');

export type ErrorKind = 'error' | 'rejection' | 'late' | 'context';
export interface ErrorEntry { kind: ErrorKind; message: string; stack?: string; at?: number }
export interface ReportContext { build?: string; mode: string; tile?: string | null }
export interface Report { kind: ErrorKind; message: string; stack: string; build: string; mode: string; tile: string | null }

/** `s` cut to at most `max` UTF-8 bytes, never in the middle of a character. */
function cutBytes(s: string, max: number): string {
  const enc = new TextEncoder();
  if (enc.encode(s).length <= max) return s;
  let lo = 0; let hi = Math.min(s.length, max);
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (enc.encode(s.slice(0, mid)).length <= max) lo = mid; else hi = mid - 1; }
  // do not split a surrogate pair
  const c = s.charCodeAt(lo - 1);
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? lo - 1 : lo);
}

export function buildReport(e: ErrorEntry, ctx: ReportContext): Report {
  return { kind: e.kind, message: e.message.slice(0, MESSAGE_MAX), stack: cutBytes(e.stack ?? '', STACK_MAX_BYTES), build: ctx.build ?? '', mode: ctx.mode, tile: ctx.tile ?? null };
}

/** The message and the stack of whatever was thrown. */
export function describeError(reason: unknown): { message: string; stack: string } {
  if (reason instanceof Error) return { message: reason.message || reason.name, stack: reason.stack ?? '' };
  if (typeof reason === 'string') return { message: reason, stack: '' };
  return { message: String(reason), stack: '' };
}

/** The last ERROR_LOG_SIZE errors in a fixed buffer. */
export class ErrorLog {
  private buf: ErrorEntry[] = [];
  private next = 0;
  /** Errors seen in all. */
  total = 0;
  push(e: ErrorEntry): void {
    if (this.buf.length < ERROR_LOG_SIZE) this.buf.push(e); else this.buf[this.next] = e;
    this.next = (this.next + 1) % ERROR_LOG_SIZE;
    this.total++;
  }
  /** Oldest first. */
  list(): ErrorEntry[] { return this.buf.length < ERROR_LOG_SIZE ? [...this.buf] : [...this.buf.slice(this.next), ...this.buf.slice(0, this.next)]; }
}

/** Sends a report at most once per REPORT_EVERY_MS; a send that throws or rejects is ignored. */
export class Reporter {
  sent = 0;
  dropped = 0;
  private last = -Infinity;
  constructor(private post: (body: string) => unknown, private now: () => number = () => performance.now()) {}
  send(r: Report): boolean {
    const t = this.now();
    if (t - this.last < REPORT_EVERY_MS) { this.dropped++; return false; }
    this.last = t; this.sent++;
    try {
      const p = this.post(JSON.stringify(r));
      if (p && typeof (p as Promise<unknown>).catch === 'function') (p as Promise<unknown>).catch(() => undefined);
    } catch { /* a failed send does nothing */ }
    return true;
  }
}

/** The page's post: a small JSON body that outlives the page if it is closed. */
export const postReport = (body: string): Promise<unknown> => fetch(REPORT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });

export interface ErrorWatch {
  log: ErrorLog;
  reporter: Reporter;
  /** Log and report something the game caught itself (a late part that failed; `where` names it). */
  note(kind: ErrorKind, reason: unknown, where?: string): void;
  /** `note`, then throw it again in a task of its own, so the console and the tests see it, without a second entry. */
  rethrow(reason: unknown, where?: string): void;
}

/** Listens for `error` and `unhandledrejection` on the window; `context` gives the mode and the tile at the moment of the error. */
export function watchErrors(win: Window, context: () => ReportContext, post: (body: string) => unknown = postReport): ErrorWatch {
  const log = new ErrorLog();
  const reporter = new Reporter(post);
  const noted = new WeakSet<object>();
  const note = (kind: ErrorKind, reason: unknown, where?: string): void => {
    if (reason && typeof reason === 'object') { if (noted.has(reason)) return; noted.add(reason); }
    const d = describeError(reason);
    const entry: ErrorEntry = { kind, message: where ? `${where}: ${d.message}` : d.message, stack: d.stack, at: Date.now() };
    log.push(entry);
    let ctx: ReportContext;
    try { ctx = context(); } catch { ctx = { mode: 'unknown' }; }
    reporter.send(buildReport(entry, ctx));
  };
  win.addEventListener('error', (e) => {
    // a resource that failed to load (an image, a script tag) is an Event without an error; the module loader reports those itself
    if (!(e instanceof ErrorEvent)) return;
    note('error', e.error ?? e.message);
  });
  win.addEventListener('unhandledrejection', (e) => note('rejection', e.reason));
  const rethrow = (reason: unknown, where?: string): void => { note('error', reason, where); setTimeout(() => { throw reason; }, 0); };
  return { log, reporter, note, rethrow };
}

/**
 * Watches the canvas for a lost drawing context. `onLost` runs first (the game saves), then the card shows: "The picture
 * stopped. Reload to continue." A restored context keeps the card: the game's buffers are gone, and a reload is the safe way back.
 */
export function watchContext(canvas: HTMLCanvasElement, onLost: () => void, parent: HTMLElement = document.body): { readonly lost: boolean } {
  const state = { lost: false };
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (state.lost) return;
    state.lost = true;
    try { onLost(); } catch { /* the card shows anyway */ }
    showStoppedCard(parent);
  }, false);
  canvas.addEventListener('webglcontextrestored', () => { document.getElementById('picture-stopped')?.setAttribute('data-restored', 'true'); }, false);
  return state;
}

/** The paper card over a stopped picture, in the same sheets as the pause card (`ui/paperUi.css`). */
export function showStoppedCard(parent: HTMLElement): HTMLElement {
  const old = document.getElementById('picture-stopped');
  if (old) return old;
  const el = (tag: string, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const outer = el('div', 'center card'); outer.id = 'picture-stopped';
  outer.setAttribute('role', 'alertdialog'); outer.setAttribute('aria-label', 'The picture stopped');
  outer.dataset.open = 'true'; outer.dataset.hinge = 'top'; outer.dataset.motion = 'instant';
  outer.style.zIndex = '40'; // over every other card and the HUD: nothing behind it moves any more
  const stack = el('div', 'stack pause hinge');
  const front = el('div', 'sheet front');
  const h2 = el('h2'); const dev = el('span', 'dev', 'चित्र रोकियो'); dev.lang = 'ne'; h2.append(dev, el('span', 'latin', 'The picture stopped'));
  const line = el('p', 'line', 'The picture stopped. Reload to continue.');
  const reload = el('button', 'btn primary') as HTMLButtonElement; reload.type = 'button'; reload.append(el('span', '', 'Reload'));
  reload.addEventListener('click', () => location.reload());
  const menu = el('div', 'menu'); menu.append(reload);
  front.append(h2, line, menu);
  stack.append(el('div', 'sheet back2'), el('div', 'sheet back1'), front);
  outer.append(stack);
  parent.append(outer);
  reload.focus();
  return outer;
}
