import { z } from 'zod';

/** What a searchable place is, most important first: the order also decides what survives the cap. */
export const SEARCH_PLACE_KINDS = ['place', 'historic', 'tourism', 'worship', 'amenity', 'food', 'shop'] as const;
export const SearchPlaceKind = z.enum(SEARCH_PLACE_KINDS);
export type SearchPlaceKind = z.infer<typeof SearchPlaceKind>;

/** The most entries `places.json` may hold. */
export const PLACES_INDEX_CAP = 8000;

/** One entry of the search index: world metres (docs/contracts.md section 1), Latin and Devanagari names. */
export const SearchPlace = z.object({
  name: z.string().min(1),
  nameNe: z.string().min(1).optional(),
  kind: SearchPlaceKind,
  x: z.number(),
  z: z.number(),
}).strict();
export type SearchPlace = z.infer<typeof SearchPlace>;

/** `places.json` at the world base: `{ version: 1, places: [...] }`, at most PLACES_INDEX_CAP entries. */
export const PlacesIndex = z.object({
  version: z.literal(1),
  places: z.array(SearchPlace).max(PLACES_INDEX_CAP),
}).strict();
export type PlacesIndex = z.infer<typeof PlacesIndex>;
