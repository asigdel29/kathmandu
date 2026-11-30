import { z } from 'zod';

/**
 * Per-tile activity data (docs/contracts.md section 14). Both files are optional artifacts of a built tile: a tile
 * published before they existed simply has none, and the game treats a 404 as "empty".
 */

/** What a named place is good for: a taxi destination (all kinds), a momo order (`momo`), a delivery drop (`place`, `landmark`). */
export const PlaceKind = z.enum(['place', 'momo', 'restaurant', 'landmark']);
export type PlaceKind = z.infer<typeof PlaceKind>;

export const Place = z.object({
  /** OpenStreetMap element id, `n123` / `w456` / `r789`. */
  id: z.string().regex(/^[nwr]\d+$/),
  /** Latin-script name as mapped (`name:en`, else `name`; a name only in Devanagari is kept in `nameNe` and mirrored here). */
  name: z.string().min(1),
  /** Devanagari name (`name:ne`, or `name` when it is written in Devanagari). */
  nameNe: z.string().min(1).optional(),
  kind: PlaceKind,
  /** Tile-local metres, like every other tile artifact. */
  x: z.number(),
  z: z.number(),
});
export type Place = z.infer<typeof Place>;

/** `places.json`: the named places whose point (or centroid) lies in the tile. */
export const Places = z.object({ places: z.array(Place) });
export type Places = z.infer<typeof Places>;

export const TransitStop = z.object({
  /** OpenStreetMap node id, `n123`. */
  id: z.string().regex(/^n\d+$/),
  name: z.string().min(1),
  nameNe: z.string().min(1).optional(),
  lon: z.number(),
  lat: z.number(),
});
export type TransitStop = z.infer<typeof TransitStop>;

export const TransitRoute = z.object({
  /** OpenStreetMap relation id, `r123`. The same id in every tile the route touches. */
  id: z.string().regex(/^r\d+$/),
  /** Route number as mapped (`ref`), when there is one. */
  ref: z.string().min(1).optional(),
  name: z.string().min(1),
  nameNe: z.string().min(1).optional(),
  operator: z.string().min(1).optional(),
  /** `sajha` when the operator or name says Sajha Yatayat, else `local`. */
  kind: z.enum(['sajha', 'local']),
  /**
   * The WHOLE route's stops in driving order, in longitude and latitude, repeated in every tile the route touches, so
   * one tile is enough to start a run and the next stop's name is known before its tile has loaded.
   */
  stops: z.array(TransitStop).min(2),
  /** The route's line inside THIS tile: pieces in driving order, each a polyline of tile-local metres [x, z]. */
  pieces: z.array(z.array(z.tuple([z.number(), z.number()])).min(2)),
});
export type TransitRoute = z.infer<typeof TransitRoute>;

/** `transit.json`: every bus route whose line passes through the tile. */
export const Transit = z.object({ routes: z.array(TransitRoute) });
export type Transit = z.infer<typeof Transit>;

/** The taxi meter's tariff and the taxi activity's radii (`apps/game/src/activities/taxi.json`; extra keys such as its sources are allowed). */
export const Tariff = z.object({
  currency: z.string(),
  flagFall: z.number().nonnegative(),
  stepM: z.number().positive(),
  perStep: z.number().nonnegative(),
  waitingPerMin: z.number().nonnegative(),
  waitingBelowKmh: z.number().nonnegative(),
  night: z.object({ fromH: z.number().min(0).max(24), toH: z.number().min(0).max(24), surchargePct: z.number().nonnegative() }),
  haggle: z.object({ fixedMultiplier: z.number().positive(), detourFactor: z.number().positive(), refuseChance: z.number().min(0).max(1) }),
  passengerRadiusM: z.number().positive(),
  pickupRadiusM: z.number().positive(),
  dropoffRadiusM: z.number().positive(),
}).passthrough();
export type Tariff = z.infer<typeof Tariff>;

/** The momo delivery's numbers (`apps/game/src/activities/momo.json`). */
export const MomoConfig = z.object({
  /** Seconds of simulated time for the heat bar to go from hot to cold. */
  heatDrainS: z.number().positive(),
  baseFee: z.number().nonnegative(),
  maxTip: z.number().nonnegative(),
  /** Share of the base fee cut when the momo arrive cold. */
  coldFeePct: z.number().min(0).max(100),
  pickupRadiusM: z.number().positive(),
  dropoffRadiusM: z.number().positive(),
  /** How far the delivery address is from the pasal, m. */
  orderDistanceM: z.object({ min: z.number().positive(), max: z.number().positive() }),
  /** How far from the driver the pasal that hands out the order may be, m. */
  pasalRangeM: z.number().positive(),
  /** Seconds the "Momo aayo!" banner stays before the next order. */
  doneS: z.number().nonnegative(),
}).passthrough();
export type MomoConfig = z.infer<typeof MomoConfig>;
