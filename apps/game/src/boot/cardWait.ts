/** How long the loading screen waits for the paper once the game could be played: a slow device gets its game, and the rest arrives in play. */

/** The longest the card stays up after the first frame for what is still being printed, ms. */
export const CARD_MS = 12_000;

/**
 * The limit of the loading card. It is reached `CARD_MS` after `readyAt` (page ms), and never before `needed` is in
 * (the code of the parts that come after the first frame: the controls are among them).
 */
export function cardLimit(readyAt: number, needed: Promise<unknown>): { reached: Promise<void>; over: () => boolean } {
  let over = false;
  const time = new Promise<void>((r) => setTimeout(r, Math.max(0, readyAt + CARD_MS - performance.now())));
  const reached = Promise.all([time, needed]).then(() => { over = true; });
  return { reached, over: () => over };
}
