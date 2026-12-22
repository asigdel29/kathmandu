/**
 * Listens for a lost drawing context and for its return (render/contextLoss.ts has what the game does on a return).
 * This part is in the first frame's script: keep it small.
 */
interface Canvas {
  addEventListener(type: string, fn: (e: Event) => void): void;
  removeEventListener(type: string, fn: (e: Event) => void): void;
}

/**
 * Calls `lost` once per loss and `restored` when the context is back; returns a stop function. A lost context is
 * kept (`preventDefault`), so the browser may give it back.
 */
export function watchContext(canvas: Canvas, h: { lost(): void; restored(): void }): () => void {
  let isLost = false;
  const onLost = (e: Event): void => { e.preventDefault(); if (isLost) return; isLost = true; h.lost(); };
  const onRestored = (): void => { isLost = false; h.restored(); };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  return () => { canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored); };
}
