import { z } from 'zod';

/**
 * `world/heroes/<slug>/paper.json`: a landmark built from paper (docs/paper-spec.md) instead of a model file.
 * The recipe names a kit from `apps/game/src/paper/landmarks/`, its parameters, the seed of its prints and its two
 * accents. Outlines (the terrace, the plinth, the printed page) come from the hero's own `hero.json` footprint.
 * Lengths are metres, angles degrees, in the hero's frame: origin at the anchor, +x east, +z south, before the
 * hero's `rotationDeg` is applied.
 */
const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a #rrggbb colour');
const Metres = z.number().positive().max(400);
/** A position or offset on the ground in the hero's frame: [x east, z south]. */
const XZ = z.tuple([z.number().min(-1000).max(1000), z.number().min(-1000).max(1000)]);

/** The stepped stair a hero walks up: `steps` thin treads on stepped stringers, rise <= 1/8 of the 1.7 m hero. */
export const PlinthParams = z.object({
  steps: z.number().int().min(1).max(40),
  width: Metres,
  /** Tread depth, m. */
  run: z.number().min(0.25).max(3).default(0.9),
  /** Rise per step, m (at most 0.2125 = 1.7 / 8). */
  rise: z.number().min(0.04).max(0.2125).default(0.17),
  /** Direction the stair climbs toward, degrees clockwise from north (0 = north, 90 = east). */
  headingDeg: z.number().default(0),
  /** Stone side walls (a parapet along both flanks), m high above the top tread; 0 = open flanks. */
  parapet: z.number().min(0).max(3).default(0),
  /** `ground`: `at` is the landing where the top tread meets the site, and the stair is as long as the ground below needs (the foot lands on the terrain); `none`: `at` is the foot and `steps` is exact. */
  fit: z.enum(['none', 'ground']).default('none'),
}).strict();
export type PlinthParams = z.infer<typeof PlinthParams>;

export const StupaParams = z.object({
  /** Dome radius, m (the kit scales the whole tower by the recipe's `scale`). */
  radius: Metres,
  /** Dome height over its drum, m. */
  domeHeight: Metres,
  /** Harmika (the gilded box with the eyes), m square. */
  harmika: Metres,
  /** Spire: steps in the stepped stack (thirteen for the great stupas) and its total height, m. */
  spireSteps: z.number().int().min(3).max(13).default(13),
  spireHeight: Metres,
  /** Drum under the dome: sides (an even polygon) and height, m. */
  drumHeight: z.number().min(0).max(30).default(1.5),
  /** The tower sits on a plinth of `levels` square steps, half width `halfWidth` at the foot (m), each `rise` high. */
  plinth: z.object({ halfWidth: Metres, levels: z.number().int().min(1).max(5), rise: z.number().min(0.3).max(6) }).strict().optional(),
  /** Lotus petals at the dome's crown (Swayambhu) and the colour of the eyes' brow band. */
  lotus: z.boolean().default(false),
  /** Prayer flags strung from the spire to the terrace edge (count of lines). */
  flags: z.number().int().min(0).max(24).default(8),
}).strict();
export type StupaParams = z.infer<typeof StupaParams>;

export const PagodaParams = z.object({
  /** Plan of the lowest storey: a square of `width` m (the kit also turns a polygon plan into prisms). */
  width: Metres,
  /** Depth of the plan, m (defaults to the width). */
  depth: Metres.optional(),
  /** Roof tiers; each is one storey prism and one roof flat. */
  tiers: z.number().int().min(1).max(5),
  /** Storey wall height of the lowest tier, m; upper tiers step down by `shrink`. */
  storeyHeight: Metres,
  /** Each tier's plan is `taper` x the one below (0.55-0.95), each storey `shrink` x as high. */
  taper: z.number().min(0.5).max(0.98).default(0.8),
  shrink: z.number().min(0.5).max(1).default(0.9),
  /** Roof overhang past the storey wall, m. */
  overhang: z.number().min(0.2).max(6).default(1.6),
  /** Gilt roofs (matte printed gold) or kraft tile roofs. */
  gilt: z.boolean().default(false),
  /** Walls of Newari brick, or dark carved timber (Pashupatinath). */
  body: z.enum(['brick', 'timber']).default('brick'),
  /** The finial's height, m (the gajur: a lotus base, tiers and a pinnacle in printed gold). */
  finial: z.number().min(0.5).max(12).default(3),
  /** A stepped stone podium under the temple (`levels` steps `rise` m high, each `grow` m wider per side than the one above). */
  podium: z.object({ levels: z.number().int().min(1).max(5), rise: z.number().min(0.2).max(4), grow: z.number().min(0.4).max(4).default(1.4) }).strict().optional(),
}).strict();
export type PagodaParams = z.infer<typeof PagodaParams>;

export const ShikharaParams = z.object({
  /** Square plan, m. */
  width: Metres,
  /** Total height, m. */
  height: Metres,
  /** Die-cut layers in the stepped stack (curved profile). */
  layers: z.number().int().min(4).max(24).default(14),
  /** Small corner towers around the main one. */
  cornerTowers: z.number().int().min(0).max(4).default(4),
  /** Gilt amalaka and kalasha on top. */
  gilt: z.boolean().default(true),
  /** A stepped square podium under the temple (`levels` steps `rise` m high, each `grow` m wider per side than the one above). */
  podium: z.object({ levels: z.number().int().min(1).max(5), rise: z.number().min(0.2).max(4), grow: z.number().min(0.4).max(4).default(1.4) }).strict().optional(),
  /** Arcaded storeys between the podium and the tower. */
  storeys: z.object({ count: z.number().int().min(1).max(3), height: Metres }).strict().optional(),
}).strict();
export type ShikharaParams = z.infer<typeof ShikharaParams>;

/**
 * A palace front: one long wall of `bays` equal bays, `storeys` high, under ONE roofline (a cornice in one piece), with an
 * optional portico that stands forward of the middle bays and optional pavilions at both ends. The front faces +z at yaw 0
 * and the piece's origin is the middle of the wall's plan.
 */
export const FacadeParams = z.object({
  /** Length of the wall along its front, m. */
  length: Metres,
  /** Depth of the wall block behind the front, m. */
  depth: Metres.default(8),
  /** Bays along the front: each is one opening between two pilasters. */
  bays: z.number().int().min(3).max(41),
  storeys: z.number().int().min(1).max(4),
  /** Height of one storey, m. */
  storeyHeight: Metres,
  /** The wall's colour: lime-white or pink plaster (the Rana palaces), or Newari brick. */
  plaster: z.enum(['white', 'pink', 'brick']).default('white'),
  /** The ground storey is an arcade (round-headed openings); the upper storeys always have tall windows. */
  arcade: z.boolean().default(true),
  /** A portico over the middle `bays` bays (the wall's bays less these must be an even number): columns the full height, `projection` m forward of the wall, `rise` m over the roofline, with or without a pediment. */
  portico: z.object({ bays: z.number().int().min(1).max(9), projection: z.number().min(0.5).max(12).default(3), rise: z.number().min(0).max(8).default(1.5), pediment: z.boolean().default(true) }).strict().optional(),
  /** A pavilion over the last `bays` bays at each end: `projection` m forward of the wall and out past its end, `rise` m over the roofline. */
  pavilions: z.object({ bays: z.number().int().min(1).max(4), projection: z.number().min(0.3).max(8).default(1.5), rise: z.number().min(0).max(6).default(1) }).strict().optional(),
}).strict();
export type FacadeParams = z.infer<typeof FacadeParams>;

/**
 * How an ensemble part meets the ground. Absent or `anchor`: the part stands at the anchor height (the terrace lid on a
 * terrace site), as every part did before. `fit`: the kit samples the ground under the part's own plan (the terrain, or
 * the terrace lid where the plan is on it) and stands the part on the level `fitTo` picks: `low`, the lowest point (it
 * floats nowhere and sinks into the rising side), `mid`, half way, or `high`, the highest point (it sinks nowhere). Where
 * the part stands over the ground, a stone skirt on its plan reaches down into the ground at the lowest point, so no
 * gap shows under it.
 */
export const PartGround = z.enum(['anchor', 'fit']);
export const PartFitTo = z.enum(['low', 'mid', 'high']);

/** What stands on a square or terrace: the pieces of an ensemble, each placed in the hero's frame. */
const Placed = <K extends string, P extends z.ZodTypeAny>(kit: K, params: P) =>
  z.object({
    kit: z.literal(kit), at: XZ, yawDeg: z.number().default(0), scale: z.number().positive().default(1), seedOffset: z.number().int().default(0),
    /** `anchor` when absent (see `PartGround`). */
    ground: PartGround.optional(),
    /** With `ground: "fit"`: the ground level the part stands on; `low` when absent. */
    fitTo: PartFitTo.optional(),
    /** Metres added to the height the part stands at (over the anchor, or over the fitted ground): a part set into or raised over its ground on purpose. */
    baseY: z.number().min(-20).max(20).optional(),
    params,
  }).strict();

export const EnsemblePart = z.discriminatedUnion('kit', [
  Placed('pagoda', PagodaParams),
  Placed('shikhara', ShikharaParams),
  Placed('stupa', StupaParams),
  Placed('facade', FacadeParams),
  Placed('plinth', PlinthParams),
  Placed('lion', z.object({ height: z.number().min(0.4).max(6).default(1.6) }).strict()),
  Placed('column', z.object({ height: z.number().min(2).max(20).default(8), gilt: z.boolean().default(true) }).strict()),
]);
export type EnsemblePart = z.infer<typeof EnsemblePart>;

/** The parts of an ensemble; a facade's portico and pavilions must fit its bays (checked here: a part is a plain object in the union). */
export const EnsembleParams = z.object({ parts: z.array(EnsemblePart).max(24) }).strict().superRefine((v, ctx) => {
  v.parts.forEach((part, i) => {
    if (part.fitTo !== undefined && part.ground !== 'fit') ctx.addIssue({ code: 'custom', path: ['parts', i, 'fitTo'], message: 'fitTo needs ground: "fit"' });
    if (part.kit === 'plinth' && part.params.fit === 'ground') {
      // the stair is already fitted: its landing is `at` and its foot is on the terrain
      if (part.ground === 'fit') ctx.addIssue({ code: 'custom', path: ['parts', i, 'ground'], message: 'a stair with params.fit "ground" is already fitted to the ground' });
      if (part.baseY !== undefined) ctx.addIssue({ code: 'custom', path: ['parts', i, 'baseY'], message: 'a stair with params.fit "ground" ends on its landing: no baseY' });
    }
    if (part.kit !== 'facade') return;
    const p = part.params, mid = p.portico?.bays ?? 0, ends = 2 * (p.pavilions?.bays ?? 0);
    if (mid && (p.bays - mid) % 2 !== 0) ctx.addIssue({ code: 'custom', path: ['parts', i, 'params', 'portico', 'bays'], message: `a portico of ${mid} bays cannot stand on the middle of ${p.bays} bays` });
    if (mid + ends > p.bays - (mid && ends ? 2 : 0)) ctx.addIssue({ code: 'custom', path: ['parts', i, 'params', 'bays'], message: `the portico and the pavilions take ${mid + ends} bays of ${p.bays}` });
  });
});
export type EnsembleParams = z.infer<typeof EnsembleParams>;

/**
 * Standing water on a hero site (a lake, a pond, a tank). The kit draws one flat sheet of water at `elevation` on `ring`
 * with a shore band round its edge, and the game cuts the terrain under the ring down to just under the sheet (and
 * prints no contour card on it), so the water lies level whatever the ground model under it does. The water is
 * surveyed: `scale` does not shrink it.
 */
export const SiteWater = z.object({
  /** The water surface in metres above sea level, as the world's terrain gives heights (`streamer.heightAt`). */
  elevation: z.number().min(1000).max(3000),
  /** The water's outline in the hero's frame (metres, x east, z south); the hero.json footprint when absent. */
  ring: z.array(XZ).min(3).max(64).optional(),
  /** Islands standing `height` m out of the water: a stone rim and a planted top on `ring` (hero frame; keep it convex). */
  islands: z.array(z.object({ ring: z.array(XZ).min(3).max(32), height: z.number().min(0.1).max(5) }).strict()).min(1).max(8).optional(),
}).strict();
export type SiteWater = z.infer<typeof SiteWater>;

/** The ground the landmark stands on, printed from the hero's footprint ring. */
export const SiteParams = z.object({
  /** `terrace`: stone plinth walls on the footprint (a flat lid `height` m over the anchor, walls reaching `below` m under it);
   *  `page`: only a printed region (paving, ghats) on the ground; `none`. */
  kind: z.enum(['terrace', 'page', 'none']).default('none'),
  height: z.number().min(0).max(8).default(1),
  below: z.number().min(0).max(30).default(6),
  /** Paving ink of the printed region (a #rrggbb); the kit picks a stone value from the palette when absent. */
  paving: Hex.optional(),
  /** Ghats and water: a polyline (in the hero's frame) drawn as a stepped stone edge with a wash of river beside it. */
  river: z.array(XZ).min(2).max(12).optional(),
  riverHalfWidth: z.number().min(2).max(40).default(9),
  /** A lake or a tank: a level sheet of water on `ring` (the footprint when absent). Absent: no water. */
  water: SiteWater.optional(),
}).strict();
export type SiteParams = z.infer<typeof SiteParams>;

const common = {
  version: z.literal(1),
  /** Seed of every print and of every variant choice. */
  seed: z.number().int().min(0).max(2 ** 31 - 1),
  /** Toy scale of the landmark: 1 = surveyed size. The stupas are built nearer and chunkier so their top stays in frame. */
  scale: z.number().min(0.2).max(2).default(1),
  /** Turns the landmark about the anchor, degrees clockwise from above (the temple's own axis against north). */
  yawDeg: z.number().default(0),
  /** The two accents the landmark carries against its base (palette hexes: marigold and prayer-flag blue by default). */
  accents: z.tuple([Hex, Hex]).default(['#E8902B', '#3F7DB3']),
  site: SiteParams.default({ kind: 'none', height: 1, below: 6, riverHalfWidth: 9 }),
};

export const PaperRecipe = z.discriminatedUnion('kit', [
  z.object({ ...common, kit: z.literal('stupa'), params: StupaParams, plinth: PlinthParams.optional(), plinthAt: XZ.optional() }).strict(),
  z.object({ ...common, kit: z.literal('pagoda'), params: PagodaParams, plinth: PlinthParams.optional(), plinthAt: XZ.optional() }).strict(),
  z.object({ ...common, kit: z.literal('shikhara'), params: ShikharaParams, plinth: PlinthParams.optional(), plinthAt: XZ.optional() }).strict(),
  z.object({ ...common, kit: z.literal('ensemble'), params: EnsembleParams }).strict().superRefine((r, ctx) => {
    // a lake can be the whole landmark; anything else stands at least one part
    if (r.params.parts.length === 0 && !r.site.water) ctx.addIssue({ code: 'custom', path: ['params', 'parts'], message: 'an ensemble needs a part (or site water)' });
  }),
]);
export type PaperRecipe = z.infer<typeof PaperRecipe>;
export type PaperKit = PaperRecipe['kit'];
