/**
 * How every tile file is asked for. The world host can refuse a burst of requests, and a browser may then show only a
 * network error, with no status. So few requests are open at a time, and one that fails is asked for again.
 */

/** Requests open at one time. */
export const MAX_OPEN = 12;
/** Times a file is asked for before it is given up. */
export const TRIES = 6;
/** The wait before the second try, ms. Each later wait is twice as long. */
export const FIRST_WAIT_MS = 500;

/** Requests open now. */
let open = 0;
/** Callers that wait for a request to end. */
const waiting: (() => void)[] = [];

/** Resolves when the caller may send its request. A file that the loading screen waits for (`first`) goes ahead. */
function turn(first: boolean): Promise<void> {
  if (open < MAX_OPEN) { open++; return Promise.resolve(); }
  return new Promise((r) => { if (first) waiting.unshift(r); else waiting.push(r); });
}

/** A request has ended: its place goes to the next caller. */
function done(): void {
  const next = waiting.shift();
  if (next) next(); else open--;
}

/**
 * The body of a tile file, as `read` takes it from the answer. Undefined for a 404, which is an answer: the file is not
 * there. A network error, a cut body, 408, 429 and 5xx are tried again after a wait that grows, with some randomness.
 * Throws when the last try fails, at once for other statuses, and when `wanted` says that nobody needs the file now.
 */
export async function tileFile<T>(url: string, read: (r: Response) => Promise<T>, o: { init?: RequestInit; wanted?: () => boolean } = {}): Promise<T | undefined> {
  const name = url.slice(url.lastIndexOf('/') + 1);
  for (let n = 1; ; n++) {
    await turn(o.init?.priority === 'high');
    let status: number | undefined, cause: unknown;
    try {
      if (o.wanted && !o.wanted()) break;
      const r = await fetch(url, o.init);
      if (r.ok) return await read(r);
      status = r.status;
    } catch (e) { cause = e; } finally { done(); }
    if (status === 404) return undefined;
    const passing = status === undefined || status === 408 || status === 429 || status >= 500;
    if (!passing || n >= TRIES) throw new Error(`${name}: ${status ?? String(cause)}`);
    await new Promise((r) => setTimeout(r, FIRST_WAIT_MS * 2 ** (n - 1) * (0.5 + Math.random())));
  }
  throw new Error(`${name}: no longer wanted`);
}
