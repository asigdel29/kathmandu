/**
 * Resolves on the next animation frame, or after 100 ms when the page is hidden and has none (and on a timer where there
 * is no animation frame at all, as in tests). Heavy work that must not stack into one long frame starts after this.
 */
export const nextFrame = (): Promise<void> => new Promise<void>((resolve) => {
  if (typeof requestAnimationFrame === 'undefined') { setTimeout(resolve, 0); return; }
  const t = setTimeout(resolve, 100);
  requestAnimationFrame(() => { clearTimeout(t); resolve(); });
});

/**
 * A pace for a long run of small steps: await it after each step. It gives up a frame only when the steps since the last
 * one have used `minMs`, or an eighth of what a frame took here if that is more: a machine that draws slowly (no GPU) would
 * else spend one of its long frames on each of hundreds of steps, and finish after minutes.
 */
export const paceByFrame = (minMs: number): (() => Promise<void>) => {
  let t0 = performance.now(), slice = minMs;
  return async () => {
    if (performance.now() - t0 < slice) return;
    const asked = performance.now();
    await nextFrame();
    t0 = performance.now();
    slice = Math.max(minMs, (t0 - asked) / 8);
  };
};
