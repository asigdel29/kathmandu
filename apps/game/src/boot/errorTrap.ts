/**
 * The error trap of index.html (an inline script, so it catches errors from the first moment, the loading of the game's
 * own scripts too, and costs the first frame's scripts nothing): `error` and `unhandledrejection` are queued (at most 20)
 * until the reporting code (`boot/errors.ts`, a late part, which also watches for a lost drawing context) attaches.
 * `main.ts` reads it as `window.__ktmTrap`; a page without it (a test page) uses one that does nothing.
 */
export type Note = (kind: string, reason: unknown, where?: string) => void;
export interface Trap {
  /** Log and report one error (a late part that failed, a frame that threw: `where` names it). Noted once per error object. */
  note: Note;
  /** The reporting code takes over: what was queued goes to it first. */
  attach(to: Note): void;
}
