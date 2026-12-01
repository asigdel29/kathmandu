/** The builds the print worker runs with every print recorded (see replay.ts): the same functions the main thread calls. */
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { FACADE_STYLES, paintFacade, paintRoof, ROOF_KINDS, VARIANTS } from '../buildings/prints.ts';
import { buildPaperHero } from '../landmarks/recipe.ts';
import { kindOf, variantSeed } from '../props/kinds.ts';
import { vehicleTemplate } from '../../vehicles/paperVehicle.ts';
import { buildTerminalPieces } from '../../air/terminals.ts';
import { buildPuppetTemplate } from '../puppet.ts';
import { TIA } from '../../air/tia.ts';
import type { PrintJob } from './jobs.ts';

/** The hero's ground is flat here: a stair fitted to the terrain differs, and prints itself on the main thread. */
export function runJob(j: PrintJob, paper: PaperTextures): void {
  switch (j.kind) {
    case 'vehicle': vehicleTemplate(j.type, j.variant, paper, j.tuning); return;
    case 'hero': buildPaperHero(j.recipe, { paper, footprint: j.footprint, heightAt: () => 0 }); return;
    case 'prop': { const k = kindOf(j.type); k?.build({ paper, seed: variantSeed(j.type, j.index), variant: j.index }); return; }
    case 'facades': { const name = FACADE_STYLES[j.style]; if (name) for (let v = 0; v < VARIANTS; v++) paintFacade(name, v); return; }
    case 'roofs': { const name = ROOF_KINDS[j.roof]; if (name) for (let v = 0; v < VARIANTS; v++) paintRoof(name, v); return; }
    case 'terminals': buildTerminalPieces(TIA, paper, j.from); return;
    case 'puppet': buildPuppetTemplate(j.puppet, paper, j.bust); return;
  }
}
