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
/** A request that gets no answer, or no more data, for this long is cut and counts as a failure, ms. A slow one that still gets data is not cut. */
export const STALL_MS = 30_000;
/** The longest wait that the host's `Retry-After` can ask for, ms. */
const MAX_AFTER_MS = 60_000;
/** Tiles that did not come are asked for again after this long, plus up to as much again (the streamer, the far field), ms. */
export const RETRY_LATER_MS = 30_000;

/** Requests open now. */
let open = 0;
/** Callers that wait for a request to end: files that the loading screen waits for, then the rest, each in the order they came. */
const urgent: (() => void)[] = [], normal: (() => void)[] = [];

/** Resolves when the caller may send its request. A file that the loading screen waits for (`first`) goes ahead of the rest. */
function turn(first: boolean): Promise<void> {
  if (open < MAX_OPEN) { open++; return Promise.resolve(); }
  return new Promise((r) => { (first ? urgent : normal).push(r); });
}

/** A request has ended: its place goes to the next caller. */
function done(): void {
  const next = urgent.shift() ?? normal.shift();
  if (next) next(); else open--;
}

/** The shortest wait that the answer's `Retry-After` header asks for (seconds or a date), ms; 0 when it cannot be read. */
function retryAfter(r: Response): number {
  const v = r.headers.get('retry-after');
  if (!v) return 0;
  const ms = /^\d+$/.test(v) ? Number(v) * 1000 : Date.parse(v) - Date.now();
  return ms > 0 ? Math.min(ms, MAX_AFTER_MS) : 0;
}

/** One request and the read of its body. It is cut when nothing arrives for STALL_MS. */
async function once<T>(url: string, read: (r: Response) => Promise<T>, init?: RequestInit): Promise<{ status: number; body?: T; after: number }> {
  const cut = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => cut.abort(), STALL_MS); };
  try {
    alive();
    const r = await fetch(url, { ...init, signal: cut.signal });
    alive();
    if (!r.ok) return { status: r.status, after: retryAfter(r) };
    const watched = r.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, to) { alive(); to.enqueue(chunk); } }));
    return { status: r.status, body: await read(watched ? new Response(watched, r) : r), after: 0 };
  } finally { clearTimeout(timer); }
}

/**
 * The body of a tile file, as `read` takes it from the answer. Undefined for a 404, which is an answer: the file is not
 * there. A network error, a cut body, a stalled request, 408, 429 and 5xx are tried again after a wait that grows, with some
 * randomness, and is not shorter than a `Retry-After` that can be read.
 * Throws when the last try fails, at once for other statuses, and when `wanted` says that nobody needs the file now.
 */
export async function tileFile<T>(url: string, read: (r: Response) => Promise<T>, o: { init?: RequestInit; wanted?: () => boolean } = {}): Promise<T | undefined> {
  const name = url.slice(url.lastIndexOf('/') + 1);
  for (let n = 1; ; n++) {
    await turn(o.init?.priority === 'high');
    let status: number | undefined, cause: unknown, after = 0;
    try {
      if (o.wanted && !o.wanted()) break;
      const a = await once(url, read, o.init);
      if (a.body !== undefined) return a.body;
      status = a.status; after = a.after;
    } catch (e) { cause = e; } finally { done(); }
    if (status === 404) return undefined;
    const passing = status === undefined || status === 408 || status === 429 || status >= 500;
    if (!passing || n >= TRIES) throw new Error(`${name}: ${status ?? String(cause)}`);
    await new Promise((r) => setTimeout(r, Math.max(after, FIRST_WAIT_MS * 2 ** (n - 1) * (0.5 + Math.random()))));
  }
  throw new Error(`${name}: no longer wanted`);
}
