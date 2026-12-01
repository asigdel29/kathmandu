/**
 * Resolves on the next animation frame, or after 100 ms when the page is hidden and has none (and on a timer where there
 * is no animation frame at all, as in tests). Heavy work that must not stack into one long frame starts after this.
 */
export const nextFrame = (): Promise<void> => new Promise<void>((resolve) => {
  if (typeof requestAnimationFrame === 'undefined') { setTimeout(resolve, 0); return; }
  const t = setTimeout(resolve, 100);
  requestAnimationFrame(() => { clearTimeout(t); resolve(); });
});
