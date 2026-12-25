// A part of the game that is fetched or made once, and asked for again after a failure.

/** Calls `load` once and keeps the result. A failed load is not kept: the next call asks again (a chunk that did not download must not stay failed). */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | undefined;
  return () => (kept ??= load().catch((e: unknown) => { kept = undefined; throw e; }));
}
