/** How long the loading screen waits once the game could be played: a slow device gets its game with the first view whole, and the rest arrives in play. */

/** The longest the card stays up after the first frame for what is still being printed, ms. */
export const CARD_MS = 12_000;

/**
 * The limit of the loading card. It is reached `CARD_MS` after `readyAt` (page ms), and never before `needed` is in
 * (the first view, and the code of the parts that come after the first frame: the controls are among them).
 */
export function cardLimit(readyAt: number, needed: Promise<unknown>): { reached: Promise<void>; over: () => boolean } {
  let over = false;
  const time = new Promise<void>((r) => setTimeout(r, Math.max(0, readyAt + CARD_MS - performance.now())));
  const reached = Promise.all([time, needed]).then(() => { over = true; });
  return { reached, over: () => over };
}

/**
 * The longest the card is held for the first view, ms: its tiles, and the landmarks too. With fewer tiles a slow device opens
 * on bare ground and an empty map.
 */
export const VIEW_MS = 180_000;
/** The longest the card is held for the landmarks at the start once their ground is in, ms. */
export const LANDMARKS_MS = 90_000;

/** A wait that gives up after `ms`, and says what it gave up on. */
export type Within = (wait: Promise<unknown>, ms: number, what: string) => Promise<unknown>;

/**
 * What the first view must have before the card's limit may open it. Each part has its own limit, which the card's does not cut.
 * The landmarks are asked for once their ground is in, and their limit counts from then.
 */
export function firstView(tiles: Promise<unknown>, landmarks: () => Promise<unknown>, within: Within): { tiles: Promise<unknown>; landmarks: Promise<unknown> } {
  const ground = within(tiles, VIEW_MS, 'the tiles of the first view');
  const built = ground.then(() => within(landmarks(), LANDMARKS_MS, 'the landmarks'));
  return { tiles: ground, landmarks: within(built, VIEW_MS, 'the first view') };
}
