/**
 * The landmarks, the tour, search and Photo mode, the minimap and the full map, and the missions as one chunk, with the landmark
 * catalogue they all read: loaded after the first frame (a link that names a place, or a `?mission=` run, loads it first). Their
 * chunks are small, and the browser runs only so many requests at a time: as one file they are one request, not five behind the
 * rest. `main.ts` holds it as `explore`, `maps` and `missions`. The gamepad and the touch controls (`controlsKit.ts`) come in it too.
 * The credits screen comes with it and adds itself to the pause menu: nothing of the first frame asks for it.
 */
export * from './exploreKit.ts';
export * from './mapKit.ts';
export * from './controlsKit.ts';
export * from '../missions/runtime.ts';
export { default as heroesJson } from '../../../../world/heroes/heroes.json';
// the card of a lost drawing context and what a restore does, and the `?debug` error card: nothing of the first frame asks for them
export { contextLost, contextRestored } from '../render/contextLoss.ts';
export { mountErrorsCard } from '../ui/ErrorsCard.ts';
// last, so the modules above keep their order in the build and the chunks of the first frame stay byte for byte the same
import { mountCredits } from '../ui/CreditsCard.ts';

mountCredits();
