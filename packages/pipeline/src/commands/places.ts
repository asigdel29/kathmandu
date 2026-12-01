import { mkdirSync, writeFileSync } from 'node:fs';
import { PlacesIndex } from '@ktm/schema';
import { PATHS } from '../paths.ts';
import { buildSearchIndex, readSources } from '../places/index.ts';

/** `bun run pipeline places`: dist/places.json from data/features, data/places and the shop boards of data/signage (those that exist). */
export async function run(_args: string[]): Promise<void> {
  const src = readSources({ features: PATHS.features, places: PATHS.places, signage: PATHS.signage });
  const index = PlacesIndex.parse(buildSearchIndex(src));
  mkdirSync(PATHS.dist, { recursive: true });
  const text = JSON.stringify(index);
  writeFileSync(`${PATHS.dist}/places.json`, text);
  const kinds: Record<string, number> = {};
  for (const p of index.places) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
  console.log(`places: ${index.places.length} entries, ${text.length} bytes (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')})`);
  console.log(`output: ${PATHS.dist}/places.json`);
}
