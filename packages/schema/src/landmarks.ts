import { z } from 'zod';
import { TileIdSchema } from './tile.ts';

/**
 * One entry of `world/heroes/heroes.json`, the catalogue of landmarks: where each stands, how it is named and the one
 * line the tour caption shows. `tour: false` keeps an entry on the map and for its hero card but out of the tour list.
 */
export const Landmark = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  /** Short Latin name (map label, caption, search). */
  name: z.string().min(1),
  /** The same name in Devanagari. */
  nameNe: z.string().min(1),
  tier: z.enum(['A', 'B', 'C']),
  lat: z.number(), lon: z.number(),
  tile: TileIdSchema,
  /** For the hero card that builds it later. */
  notes: z.string(),
  /** One line of fact for the tour caption. */
  fact: z.string().min(1),
  tour: z.boolean().optional(),
}).strict();
export type Landmark = z.infer<typeof Landmark>;

export const LandmarkCatalog = z.array(Landmark).superRefine((list, ctx) => {
  const seen = new Set<string>();
  list.forEach((l, i) => {
    if (seen.has(l.slug)) ctx.addIssue({ code: 'custom', path: [i, 'slug'], message: `duplicate slug ${l.slug}` });
    seen.add(l.slug);
  });
});
export type LandmarkCatalog = z.infer<typeof LandmarkCatalog>;
