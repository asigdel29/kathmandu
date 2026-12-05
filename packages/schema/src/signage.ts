import { z } from 'zod';
import { BOARD_COLOURS } from './boardColours.ts';

/**
 * Printed words in the paper world: shop boards, bus stops, place tags and road names. Every name is the public map
 * data's own text (OpenStreetMap `name` and `name:ne`); no logos, no artwork. Tile-local coordinates, Y absolute.
 */

/** How many board colours exist (the renderer instances one pool per colour). */
export { BOARD_COLOURS };
/** The kinds of shop a board can announce (the colour pick leans on it). */
export const SHOP_KINDS = ['food', 'pharmacy', 'bank', 'craft', 'general'] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];

/** A shop board hung on a ground-floor facade: local +Z points out of the wall, the board's centre is at `y + 3.04 + h/2`. */
export const ShopBoard = z.object({
  id: z.string(),
  x: z.number(), y: z.number(), z: z.number(),
  /** Heading of the outward normal, like a prop's `rotY`. */
  rotY: z.number(),
  /** Board width and height, metres. */
  w: z.number().positive(), h: z.number().positive(),
  colour: z.number().int().min(0).max(BOARD_COLOURS - 1),
  kind: z.enum(SHOP_KINDS),
  /** Latin-script name (`name` or `name:en`). At least one of `name` and `nameNe` is present. */
  name: z.string().min(1).optional(),
  /** Devanagari name (`name:ne`, or `name` when it is written in Devanagari). */
  nameNe: z.string().min(1).optional(),
}).refine((b) => b.name !== undefined || b.nameNe !== undefined, { message: 'a board needs a name' });
export type ShopBoard = z.infer<typeof ShopBoard>;
export const ShopsFile = z.object({ boards: z.array(ShopBoard) });
export type ShopsFile = z.infer<typeof ShopsFile>;

/** A bus stop: a pole with a printed route-number disc. `refs` are the route numbers that call here (may be empty). */
export const BusStop = z.object({
  id: z.string(),
  x: z.number(), y: z.number(), z: z.number(),
  /** The disc's normal points along this heading (the road's direction). */
  rotY: z.number(),
  name: z.string().min(1).optional(),
  nameNe: z.string().min(1).optional(),
  refs: z.array(z.string().min(1).max(6)).max(12),
});
export type BusStop = z.infer<typeof BusStop>;
export const StopsFile = z.object({ stops: z.array(BusStop) });
export type StopsFile = z.infer<typeof StopsFile>;

/** Place ranks, biggest first: the tag's size and how high the camera must be to show it. */
export const PLACE_RANKS = ['city', 'town', 'suburb', 'tole', 'hamlet'] as const;
export type PlaceRank = (typeof PLACE_RANKS)[number];

/** A neighbourhood (tole) name, printed on a tag lying on the page at `x`, `z`. */
export const PlaceLabel = z.object({
  id: z.string(),
  x: z.number(), z: z.number(),
  rank: z.enum(PLACE_RANKS),
  name: z.string().min(1).optional(),
  nameNe: z.string().min(1).optional(),
}).refine((p) => p.name !== undefined || p.nameNe !== undefined, { message: 'a place needs a name' });
export type PlaceLabel = z.infer<typeof PlaceLabel>;

/** A named trunk, primary or secondary road piece: its centreline, for the HUD's road names. */
export const ROAD_LABEL_CLASSES = ['trunk', 'primary', 'secondary'] as const;
export const RoadLabel = z.object({
  id: z.string(),
  cls: z.enum(ROAD_LABEL_CLASSES),
  name: z.string().min(1).optional(),
  nameNe: z.string().min(1).optional(),
  pts: z.array(z.tuple([z.number(), z.number()])).min(2),
}).refine((r) => r.name !== undefined || r.nameNe !== undefined, { message: 'a road needs a name' });
export type RoadLabel = z.infer<typeof RoadLabel>;

export const LabelsFile = z.object({ places: z.array(PlaceLabel), roads: z.array(RoadLabel) });
export type LabelsFile = z.infer<typeof LabelsFile>;

/**
 * The per-tile pipeline input `data/signage/<id>.json`, cut from the OpenStreetMap extract by `bun run pipeline signage`:
 * raw candidates before they meet the tile's facades and roads.
 */
export const SignageInput = z.object({
  shops: z.array(z.object({
    id: z.string(), x: z.number(), z: z.number(), kind: z.enum(SHOP_KINDS),
    name: z.string().optional(), nameNe: z.string().optional(),
  })),
  stops: z.array(z.object({
    id: z.string(), x: z.number(), z: z.number(),
    name: z.string().optional(), nameNe: z.string().optional(), refs: z.array(z.string()),
  })),
  places: z.array(PlaceLabel),
});
export type SignageInput = z.infer<typeof SignageInput>;
