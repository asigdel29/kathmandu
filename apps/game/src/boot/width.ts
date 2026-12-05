/** True while the loading screen is up: no frame is being played, so the workers may take every core but one (a game in play leaves them to its frames). */
export const behindTheScreen = { on: false };

/** How many workers a pool takes: `inPlay` while a game is being played, up to `wide` behind the loading screen, never every core. */
export function poolSize(inPlay: number, wide: number): number {
  const cores = Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
  return Math.max(1, Math.min(behindTheScreen.on ? wide : inPlay, cores));
}
