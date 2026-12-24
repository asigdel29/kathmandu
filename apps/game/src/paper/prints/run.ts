/** The builds the print worker runs with every print recorded (see replay.ts): the same functions the main thread calls. */
import type { PaperTextures } from '../lib/paperkit-3d.js';
import { FACADE_STYLES, paintFacade, paintRoof, ROOF_KINDS, VARIANTS } from '../buildings/prints.ts';
import { buildPaperHero } from '../landmarks/recipe.ts';
import { kindOf, variantSeed } from '../props/kinds.ts';
import { vehicleTemplate } from '../../vehicles/paperVehicle.ts';
import { buildTerminalPieces } from '../../air/terminals.ts';
import { setPrintDetail } from '../lib/paperkit-2d.js';
import { anchorHeight, frameHeightAt, heightFnOf } from '../../world/heroFrame.ts';
import { buildPuppetTemplate } from '../puppet.ts';
import { buildCreature, buildStreetFlyers } from '../props/animals.ts';
import { pigeonTemplateOf } from '../../fly/paperFlyers.ts';
import { TIA } from '../../air/tia.ts';
import type { PrintJob } from './jobs.ts';

/** A hero is printed on the ground the job names (its terrain tiles), flat without one: a stair fitted to other ground would be printed again on the main thread. */
export function runJob(j: PrintJob, paper: PaperTextures): void {
  switch (j.kind) {
    case 'vehicle': vehicleTemplate(j.type, j.variant, paper, j.tuning); return;
    case 'hero': {
      const ground = j.frame && j.tiles ? heightFnOf(j.tiles) : undefined;
      setPrintDetail(j.detail ?? null);
      try { buildPaperHero(j.recipe, { paper, footprint: j.footprint, heightAt: j.frame && ground ? frameHeightAt(j.frame, ground) : () => 0, anchorHeight: j.frame && ground ? anchorHeight(j.frame, ground) : undefined }); } finally { setPrintDetail(null); }
      return;
    }
    case 'prop': { const k = kindOf(j.type); k?.build({ paper, seed: variantSeed(j.type, j.index), variant: j.index }); return; }
    case 'facades': { const name = FACADE_STYLES[j.style]; if (name) for (let v = 0; v < VARIANTS; v++) paintFacade(name, v); return; }
    case 'roofs': { const name = ROOF_KINDS[j.roof]; if (name) for (let v = 0; v < VARIANTS; v++) paintRoof(name, v); return; }
    case 'terminals': buildTerminalPieces(TIA, paper, j.from); return;
    case 'puppet': buildPuppetTemplate(j.puppet, paper, j.bust); return;
    case 'creature': buildCreature(j.name, paper); return;
    case 'pigeon': pigeonTemplateOf(paper); return;
    case 'streetFlyers': buildStreetFlyers(paper); return;
  }
}
