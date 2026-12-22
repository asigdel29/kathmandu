/**
 * The attributions the credits screen prints: every open data source, live feed, asset and library the game uses,
 * with its licence. Plain data, so the test can hold it to the README and `docs/credits.md`, which carry the same list.
 */

/** One attribution: what the game takes, from whom, and under which licence or terms (when the source names one). */
export interface Credit { what: string; who: string; licence?: string; url?: string }

/** A group of attributions under one heading of the credits screen. */
export interface CreditSection { title: string; credits: readonly Credit[]; /** A sentence printed under the group. */ note?: string }

export const CREDITS: readonly CreditSection[] = [
  {
    title: 'The valley',
    credits: [
      { what: 'Map data', who: '© OpenStreetMap contributors', licence: 'ODbL 1.0', url: 'https://www.openstreetmap.org/copyright' },
      { what: 'Buildings', who: 'Overture Maps Foundation', licence: 'ODbL and CDLA-Permissive-2.0', url: 'https://docs.overturemaps.org/attribution/' },
      { what: 'Buildings', who: 'Google Open Buildings v3', licence: 'CC BY 4.0', url: 'https://sites.research.google/gr/open-buildings/' },
      { what: 'Terrain', who: 'Mapzen/AWS Terrain Tiles', url: 'https://registry.opendata.aws/terrain-tiles/' },
    ],
    note: 'Roads, water, land use, names, bus routes and peaks are map data from OpenStreetMap.',
  },
  {
    title: 'Live data',
    credits: [
      { what: 'Weather and air quality', who: 'Open-Meteo.com', licence: 'CC BY 4.0', url: 'https://open-meteo.com/' },
      { what: 'Aircraft', who: 'adsb.lol', licence: 'ODbL 1.0', url: 'https://api.adsb.lol' },
      { what: 'Aircraft', who: 'adsb.fi open data', url: 'https://opendata.adsb.fi' },
      { what: 'Aircraft', who: 'The OpenSky Network', url: 'https://opensky-network.org' },
      { what: 'Flight routes', who: 'adsbdb', url: 'https://api.adsbdb.com' },
    ],
  },
  {
    title: 'Assets',
    credits: [
      { what: 'Car horn (Freesound)', who: 'DeVern', licence: 'CC0 1.0', url: 'https://freesound.org/people/DeVern/sounds/349922/' },
    ],
    note: 'The game makes every other sound in code. The game draws every prop, vehicle and person in code. '
      + 'New assets come only from CC0 sources (Poly Haven, Kenney, Quaternius, ambientCG) or from CC BY assets credited here.',
  },
  {
    title: 'Code',
    credits: [
      { what: 'Paper kit', who: 'Shikhar', licence: 'MIT' },
      { what: '3D library', who: 'three.js', licence: 'MIT', url: 'https://threejs.org/' },
      { what: 'Vehicle physics', who: 'Rapier', licence: 'Apache-2.0', url: 'https://rapier.rs' },
      { what: 'Data checks', who: 'Zod', licence: 'MIT', url: 'https://zod.dev/' },
    ],
  },
  {
    title: 'Type',
    credits: [
      { what: 'Latin type', who: 'Georgia' },
      { what: 'Devanagari type', who: 'Noto Sans Devanagari, Kohinoor Devanagari, Devanagari Sangam MN, Nirmala UI, Mukta or Lohit Devanagari' },
    ],
    note: 'The game uses the fonts of your system. No font file ships with the game.',
  },
];

/** A credit as one line of text: "what: who (licence)". */
export function creditLine(c: Credit): string {
  return `${c.what}: ${c.who}${c.licence ? ` (${c.licence})` : ''}`;
}
