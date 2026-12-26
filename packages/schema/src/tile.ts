import { z } from 'zod';
import { PaperRecipe } from './paper.ts';

export const TileIdSchema = z.string().regex(/^x\d{2}_y\d{2}$/, 'tile id like x14_y17');
export const TileKind = z.enum(['content', 'terrain']);
export const ZoneId = z.enum(['old-core', 'patan-core', 'bhaktapur-core', 'kirtipur-core', 'commercial', 'suburb', 'hills', 'industrial', 'airport']);
export const StyleId = z.enum(['newari_brick', 'rcc_plaster_white', 'rcc_plaster_pastel', 'rcc_unfinished', 'commercial_glass', 'tin_shed', 'temple_brick', 'institutional']);
export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * Provenance grade of a building footprint. The array index is the byte stored per vertex in the
 * `_GRADE` attribute of `buildings.glb`; never reorder, only append.
 *  - osm: OpenStreetMap footprint with no measured height, outside the historic cores
 *  - real: height or storey count known (OpenStreetMap or the second footprint set)
 *  - core: inside a historic-core zone circle, height unknown
 *  - tall: measured height over 20 m
 *  - detected: building outline found in satellite imagery (the third footprint set), height guessed
 *  - infill: second footprint set only (no OpenStreetMap building there), height unknown
 */
export const BUILDING_GRADES = ['osm', 'real', 'core', 'tall', 'detected', 'infill'] as const;
export const BuildingGrade = z.enum(BUILDING_GRADES);
export type BuildingGrade = z.infer<typeof BuildingGrade>;
export const gradeIndex = (g: BuildingGrade): number => BUILDING_GRADES.indexOf(g);

export const TileMeta = z.object({
  id: TileIdSchema,
  version: z.literal(1),
  kind: TileKind,
  origin: z.object({ x: z.number(), z: z.number() }),
  baseY: z.number(),
  zone: ZoneId,
  counts: z.object({
    buildings: z.number().int().nonnegative(),
    roadSegments: z.number().int().nonnegative(),
    props: z.number().int().nonnegative(),
    navNodes: z.number().int().nonnegative(),
    /** Shop boards and bus stops with printed words (absent when the tile has none). */
    boards: z.number().int().nonnegative().optional(),
    stops: z.number().int().nonnegative().optional(),
    /** Buildings per grade; absent in tiles built before grades existed. */
    buildingsByGrade: z.partialRecord(BuildingGrade, z.number().int().nonnegative()).optional(),
  }),
  triangles: z.object({ terrain: z.number().int(), buildings: z.number().int(), roads: z.number().int(), water: z.number().int() }),
  bytes: z.record(z.string(), z.number().int()),
  inputsHash: Sha256,
  builtAt: z.iso.datetime(),
});
export type TileMeta = z.infer<typeof TileMeta>;

/** `lod1/lod1.json` beside a built tile: what the LOD-1 variant was made from (`inputsHash` is the full tile's, `hash` the variant's own path key). */
export const Lod1Meta = z.object({
  version: z.number().int().positive(),
  hash: Sha256,
  inputsHash: Sha256,
  buildings: z.number().int().nonnegative(),
  /** Buildings of the full tile left out as too small to read at this level of detail. */
  dropped: z.number().int().nonnegative(),
  triangles: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  builtAt: z.iso.datetime(),
});
export type Lod1Meta = z.infer<typeof Lod1Meta>;

export const Manifest = z.object({
  version: z.literal(1),
  generatedAt: z.iso.datetime(),
  tileSize: z.literal(800),
  baseUrl: z.url(),
  grid: z.object({ cols: z.number().int(), rows: z.number().int(), xMin: z.number(), zMax: z.number() }),
  /**
   * The road mask (`@ktm/geo` roadFlat.ts): the files `roadflat/<hash>/<block>.bin`, `blocks` naming each one that
   * exists, spaces between. No key: no card is left out for a road.
   */
  roadFlat: z.object({ hash: Sha256, blocks: z.string() }).optional(),
  tiles: z.record(TileIdSchema, z.object({
    hash: Sha256, kind: TileKind, zone: ZoneId, buildings: z.number().int(),
    /** Hash of the tile's LOD-1 variant (`tiles/<id>/<lod1>/lod1/buildings.glb`, docs/contracts.md section 10); absent until the variant is published. */
    lod1: Sha256.optional(),
  })),
  heroes: z.record(z.string(), z.object({
    tile: TileIdSchema,
    /** The published model of a legacy hero (url and sha256 go together; a paper hero has neither). */
    url: z.url().optional(), sha256: Sha256.optional(),
    lat: z.number(), lon: z.number(), rotationDeg: z.number().default(0), scale: z.number().positive().default(1),
    /** True for a hero still shipped as a model file (rebuilt as paper by its hero card). */
    legacy: z.boolean().default(false),
    /** The paper recipe (world/heroes/<slug>/paper.json) of a hero built from paper. */
    paper: PaperRecipe.optional(),
    /** The hero.json footprint ring in the hero's frame, metres [x east, z south] about the anchor (paper heroes only). */
    footprint: z.array(z.tuple([z.number(), z.number()])).min(3).optional(),
    /** `smooth`: no contour card is printed on or about the footprint. Absent: the cards stay there, also under roads. */
    ground: z.literal('smooth').optional(),
  }).refine((h) => !!h.paper || (!!h.url && !!h.sha256), { message: 'a hero needs a paper recipe or a published model (url and sha256)' })),
});
export type Manifest = z.infer<typeof Manifest>;
export type ManifestHero = Manifest['heroes'][string];
