/**
 * How every file of the world host is asked for: the tiles, the manifest, the search list, the far range and the landmark
 * models. The host can refuse a burst of requests, and a browser may then show only a network error, with no status. So
 * few requests are open at a time, and one that fails is asked for again.
 */

/** Requests open at one time. */
export const MAX_OPEN = 12;
/** Times a file is asked for before it is given up. */
export const TRIES = 6;
/** The wait before the second try, ms. Each later wait is twice as long. */
export const FIRST_WAIT_MS = 500;
/**
 * The longest silence, ms. A request that has an answer is cut, and counts as a failure, when it gets no data for this long.
 * One that has no answer yet may wait in the browser's own queue, so it is cut only when no tile request at all got anything
 * for this long.
 */
export const STALL_MS = 30_000;
/** The longest wait that the host's `Retry-After` can ask for, ms. */
const MAX_AFTER_MS = 60_000;
/** Tiles that did not come are asked for again after this long, plus up to as much again (the streamer, the far field), ms. */
export const RETRY_LATER_MS = 30_000;

/** When a tile request last got an answer or data (`Date.now()`). */
let lastByte = 0;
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

/** A request that left before the game's code ran (index.html asks for the manifest so), with the handle that cuts it. */
export type Sent = { p: Promise<Response>; cut: AbortController };

/** One request and the read of its body. It is cut after a silence of STALL_MS (see there for whose silence). */
async function once<T>(url: string, read: (r: Response) => Promise<T>, init?: RequestInit, sent?: Sent, limitMs?: number): Promise<{ status: number; body?: T; after: number }> {
  const cut = sent?.cut ?? new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cutAfter = (ms: number, fire = () => cut.abort()) => { clearTimeout(timer); timer = setTimeout(fire, ms); };
  const alive = () => { lastByte = Date.now(); cutAfter(STALL_MS); };
  // no answer yet: while other requests get data, the line works and this one waits for its place on it
  const unanswered = () => {
    // a time in the future means that the clock was set back: it says nothing about the line
    const now = Date.now(), left = lastByte <= now ? lastByte + STALL_MS - now : 0;
    if (left > 0) cutAfter(left, unanswered); else cut.abort();
  };
  const limit = limitMs ? setTimeout(() => cut.abort(new DOMException('over its time limit', 'TimeoutError')), limitMs) : undefined;
  try {
    cutAfter(STALL_MS, unanswered);
    const r = await (sent?.p ?? fetch(url, { ...init, signal: cut.signal }));
    alive();
    if (!r.ok) return { status: r.status, after: retryAfter(r) };
    const watched = r.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, to) { alive(); to.enqueue(chunk); } }));
    return { status: r.status, body: await read(watched ? new Response(watched, r) : r), after: 0 };
  } finally { clearTimeout(timer); clearTimeout(limit); }
}

/**
 * The body of a world file, as `read` takes it from the answer. Undefined for a 404, which is an answer: the file is not
 * there. A network error, a cut body, a stalled request, 408, 429 and 5xx are tried again after a wait that grows, with some
 * randomness, and is not shorter than a `Retry-After` that can be read.
 * Throws when the last try fails, at once for other statuses, and when `wanted` says that nobody needs the file now.
 * A request that already left (`sent`) is the first try.
 * A try that is not complete in `limitMs` is cut and the file is given up: a host that does not answer must not hold a slot.
 */
export async function tileFile<T>(url: string, read: (r: Response) => Promise<T>, o: { init?: RequestInit; wanted?: () => boolean; sent?: Sent; limitMs?: number } = {}): Promise<T | undefined> {
  const name = url.slice(url.lastIndexOf('/') + 1);
  for (let n = 1; ; n++) {
    await turn(o.init?.priority === 'high');
    let status: number | undefined, cause: unknown, after = 0;
    try {
      if (o.wanted && !o.wanted()) break;
      const a = await once(url, read, o.init, n === 1 ? o.sent : undefined, o.limitMs);
      if (a.body !== undefined) return a.body;
      status = a.status; after = a.after;
    } catch (e) { cause = e; } finally { done(); }
    if (status === 404) return undefined;
    if (o.limitMs && (cause as Error | undefined)?.name === 'TimeoutError') throw new Error(`${name}: ${String(cause)}`);
    const passing = status === undefined || status === 408 || status === 429 || status >= 500;
    if (!passing || n >= TRIES) throw new Error(`${name}: ${status ?? String(cause)}`);
    await new Promise((r) => setTimeout(r, Math.max(after, FIRST_WAIT_MS * 2 ** (n - 1) * (0.5 + Math.random()))));
  }
  throw new Error(`${name}: no longer wanted`);
}
