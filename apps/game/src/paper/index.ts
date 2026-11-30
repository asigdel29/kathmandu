/**
 * The paper look's public surface: what the rest of the game imports. The kit itself (./lib, vendored unchanged,
 * MIT, see docs/credits.md) is plumbing; everything the camera sees is designed in this folder against
 * docs/paper-spec.md.
 */
export { LOOK_MODE, PaperLook, UNIT, type LookMode } from './look.ts';
export { keyDirection, LENS_DAY, MOODS, moodAt, parseMood, type Mood, type MoodName } from './moods.ts';
export { PALETTE, PRACTICALS, STOCK } from './palette.ts';
export { glowingPaper, PANE_GLOW, PaperMaterials } from './materials.ts';
export { buildPage, type PageInput, type PageStats, type TilePage } from './page/tilePage.ts';
export { PAGE_LIGHT, PAGE_TIME } from './page/pageMaterial.ts';
export { countCards, type PaperHook, type WalkResult } from './hook.ts';
export { runTestCard } from './testScene.ts';
export { cloneMaterial } from './lib/paperkit-3d.js';
export { createPuppet, puppetClips, type Puppet, type PuppetKind } from './puppet.ts';
export { updateGlow } from './glow.ts';
export { armFold, armRise, BuildingPaper, type BuiltTile } from './buildings/index.ts';
