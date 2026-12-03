import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** What the place names need of a landmark: where it stands and what it is called. The catalogue's long texts stay with the explore chunk. */
export interface HeroPlace { slug: string; name: string; nameNe?: string; lat: number; lon: number; /** Present (false) only for a landmark the tour and the HUD's counter leave out. */ tour?: false }

export function heroPlacesOf(catalogue: readonly (Omit<HeroPlace, 'tour'> & { tour?: boolean } & Record<string, unknown>)[]): HeroPlace[] {
  return catalogue.map(({ slug, name, nameNe, lat, lon, tour }) => ({ slug, name, ...(nameNe === undefined ? {} : { nameNe }), lat, lon, ...(tour === false ? { tour: false as const } : {}) }));
}

const ID = 'virtual:hero-places';
const FILE = new URL('../../../world/heroes/heroes.json', import.meta.url);

/**
 * `import places from 'virtual:hero-places'`: the landmark catalogue cut down to what the HUD's place names read. The catalogue
 * (world/heroes/heroes.json) is 14 KB with its notes and facts, a seventh of the first frame's code for a label; the whole of it
 * loads with the explore chunk, after the first frame.
 */
export function heroPlaces(): Plugin {
  return {
    name: 'ktm-hero-places',
    resolveId(source) { return source === ID ? `\0${ID}` : undefined; },
    load(id) {
      if (id !== `\0${ID}`) return undefined;
      this.addWatchFile(FILE.pathname);
      return `export default ${JSON.stringify(heroPlacesOf(JSON.parse(readFileSync(FILE, 'utf8'))))};`;
    },
  };
}
