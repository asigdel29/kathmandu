/** What the print worker can build, by name (see replay.ts). The builds themselves are in run.ts, which only the worker loads. */
import type { PaperRecipe, VehicleTuning, VehicleType } from '@ktm/schema';
import type { VariantIndex } from '../../vehicles/vehicleSpec.ts';
import type { PuppetKind } from '../puppet.ts';
import type { TileHeights } from '../../world/heroFrame.ts';

export type CreatureName = 'dog' | 'dogLying' | 'cow';

/** One worker's share of a build whose prints several workers draw: sheet n (a card with its back, or a canvas) is drawn where `n % of` is `part`. */
export interface Share { part: number; of: number }

export type PrintJob =
  | { kind: 'vehicle'; type: VehicleType; variant: VariantIndex; tuning: VehicleTuning }
  /** `frame` and `tiles`: where the hero stands and the terrain around it, so its stairs and terraces are printed on the ground they will stand on (flat without them). */
  | { kind: 'hero'; slug: string; recipe: PaperRecipe; footprint?: [number, number][]; frame?: { lat: number; lon: number; rotationDeg: number }; tiles?: TileHeights[]; /** The density of the prints (`setPrintDetail`); absent: full. */ detail?: number | number[] }
  | { kind: 'prop'; type: string; index: number }
  | { kind: 'facades'; style: number }
  | { kind: 'roofs'; roof: number }
  /** The street's creatures (the dog standing and lying, the cow), each built with the seed the street gives it. */
  | { kind: 'creature'; name: CreatureName }
  /** The pigeons' and kites' cards (the street builds them with the seeds `buildStreetFlyers` uses). */
  | { kind: 'streetFlyers' }
  /** The pigeon's cards (one template, cloned for every bird). */
  | { kind: 'pigeon' }
  /** A puppet kind's template (the cards of a person, full length or the bust of a driver). */
  | { kind: 'puppet'; puppet: PuppetKind; bust: boolean }
  /** The airfield's terminals and tower, risen nearest `from` first (the order sets their print seeds). */
  | { kind: 'terminals'; from: { x: number; z: number } };

export function jobKey(j: PrintJob): string {
  switch (j.kind) {
    case 'vehicle': return `vehicle:${j.type}:${j.variant}`;
    case 'hero': return `hero:${j.slug}:${j.detail ?? 1}`;
    case 'prop': return `prop:${j.type}:${j.index}`;
    case 'facades': return `facades:${j.style}`;
    case 'roofs': return `roofs:${j.roof}`;
    case 'terminals': return 'terminals';
    case 'puppet': return `puppet:${j.puppet}:${j.bust}`;
    case 'creature': return `creature:${j.name}`;
    case 'pigeon': return 'pigeon';
    case 'streetFlyers': return 'streetFlyers';
  }
}
