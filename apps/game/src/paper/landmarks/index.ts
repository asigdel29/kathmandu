/**
 * The landmark kit: Newari pagodas, stupas, shikharas, stairs and the ensembles of a temple court, built from printed paper cards.
 * `buildPaperHero(recipe, ctx)` turns a `world/heroes/<slug>/paper.json` into a hero.
 */
export { pagoda, finialOutline, type PagodaOptions, type PagodaPlan } from './pagoda.ts';
export { stupa, domeSliceOutline, type StupaOptions } from './stupa.ts';
export { shikhara, shikharaWidths, type ShikharaOptions } from './shikhara.ts';
export { plinth, MAX_RISE_M, type PlinthOptions } from './plinth.ts';
export { facade, facadeRuns, FACADE_RUN_M, type FacadeOptions, type PorticoSpec, type PavilionSpec } from './facade.ts';
export { plasterInk, type Plaster } from './prints.ts';
export { lion, column } from './ensemble.ts';
export { site, terrace, printedPage, riverBandAt, type SiteOptions } from './site.ts';
export { waterSheet, WATER_SHORE_M } from './water.ts';
export { buildPaperHero, type BuildContext, type PaperHero } from './recipe.ts';
export { baseRing, planSamples, fitGround, skirt, SKIRT_EMBED_M, MAX_SAMPLES, type FitTo, type GroundFit } from './ground.ts';
export * from './geometry.ts';
export type { KitContext, Landmark } from './types.ts';
