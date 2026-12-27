/**
 * The page's side of the cache of immutable files (`public/sw.js`): the worker is registered when a player's visit starts, and, once the start
 * set is in, told which files the page fetched before the worker took charge, so the next visit finds all of them in the cache.
 */

/** The files that never change under their name (the same rule as the worker's): the game's code, the tiles, the paper heroes. */
export const IMMUTABLE = /\/(?:assets\/[^/]+-[\w-]{6,}\.(?:js|css)|tiles\/x\d+_y\d+\/[0-9a-f]{64}\/.+|heroes\/[^/]+\/[0-9a-f]{64}\/.+|overview\/[0-9a-f]{16}\/.+)$/;

export const isImmutable = (url: string): boolean => {
  try { return IMMUTABLE.test(new URL(url, 'http://x/').pathname); } catch { return false; }
};

/** The URLs among resource timing entries that the worker keeps. */
export const keepable = (entries: readonly { name: string }[]): string[] => [...new Set(entries.map((e) => e.name).filter(isImmutable))];

/** Register the worker (a browser without service workers, or a page that is not secure, does without the cache). */
export function registerCache(base = '/'): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register(`${base}sw.js`).catch(() => undefined);
}

/** Tell the worker the files this page has fetched, so it keeps them. */
export function keepFetched(): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ type?: string }>) => { if (e.data?.type === 'kept') performance.mark('ktm:kept'); });
  const urls = keepable(performance.getEntriesByType('resource') as PerformanceResourceTiming[]);
  void navigator.serviceWorker.ready.then((reg) => { reg.active?.postMessage({ type: 'keep', urls }); }).catch(() => undefined);
}
