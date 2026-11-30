import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { tileOrigin } from '@ktm/geo';
import { PLACES_INDEX_CAP, SEARCH_PLACE_KINDS, type PlacesIndex, type SearchPlace, type SearchPlaceKind } from '@ktm/schema';

/** Two places of one name closer than this are one place, m. */
export const DEDUPE_M = 15;

/** Tag values that drown real places (drinking taps and boundary stones number in the hundreds). */
export const NOISE = {
  amenity: new Set(['drinking_water']),
  historic: new Set(['stone_tap', 'boundary_stone', 'wayside_cross', 'stone']),
} as const;

export type Tags = Readonly<Record<string, string | undefined>>;

const FOOD = new Set(['restaurant', 'fast_food', 'cafe']);
const LEISURE_SIGHTS = new Set(['stadium', 'sports_centre']);
const DEVANAGARI = /[ऀ-ॿ]/;
const first = (v: string | undefined): string | undefined => v?.split(';')[0]?.trim() || undefined;

/** The kind a tagged POI is searched under, or undefined when it is noise or none of the kinds. */
export function classifyPoi(t: Tags): SearchPlaceKind | undefined {
  if (t.place) return 'place';
  if (t.historic) return NOISE.historic.has(t.historic) ? undefined : 'historic';
  if (t.tourism || (t.leisure && LEISURE_SIGHTS.has(t.leisure))) return 'tourism';
  if (t.amenity === 'place_of_worship') return 'worship';
  if (t.amenity && NOISE.amenity.has(t.amenity)) return undefined;
  if (t.amenity && FOOD.has(t.amenity)) return 'food';
  if (t.shop) return 'shop';
  if (t.amenity || t.man_made || t.natural) return 'amenity';
  return undefined;
}

/** Latin spelling (`name:en`, else `name`) and Devanagari spelling (`name:ne`, else `name` when it is in Devanagari). */
export function namePair(t: Tags): { name?: string; nameNe?: string } {
  const en = first(t['name:en']), base = first(t.name), ne = first(t['name:ne']);
  const name = en ?? base;
  const nameNe = ne ?? (base && DEVANAGARI.test(base) ? base : undefined);
  return { ...(name ? { name } : {}), ...(nameNe ? { nameNe } : {}) };
}

/** A named POI line of `data/features/<tile>.geojsonl`, tile-local metres. */
export interface FeaturePoi { tile: string; id: string; tags: Tags; x: number; z: number }
/** A line of `data/places/<tile>.json` (activity places, when that input exists), tile-local metres. */
export interface TilePlace { tile: string; id: string; name: string; nameNe?: string; kind: 'place' | 'momo' | 'restaurant' | 'landmark'; x: number; z: number }

export interface SearchSources { features: readonly FeaturePoi[]; tilePlaces?: readonly TilePlace[]; cap?: number }

interface Candidate { id: string; place: SearchPlace }

const round1 = (v: number) => Math.round(v * 10) / 10;
const rank = (k: SearchPlaceKind) => SEARCH_PLACE_KINDS.indexOf(k);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The search index: features win over tile places on one id; same name within DEDUPE_M is one; over the cap the lowest kinds go first. */
export function buildSearchIndex(src: SearchSources): PlacesIndex {
  const cap = src.cap ?? PLACES_INDEX_CAP;
  const found: Candidate[] = [];
  const ids = new Set<string>();
  for (const f of src.features) {
    const kind = classifyPoi(f.tags), { name, nameNe } = namePair(f.tags);
    if (!kind || !name || ids.has(f.id)) continue;
    const o = tileOrigin(f.tile);
    ids.add(f.id);
    found.push({ id: f.id, place: { name, ...(nameNe ? { nameNe } : {}), kind, x: round1(o.x + f.x), z: round1(o.z + f.z) } });
  }
  for (const p of src.tilePlaces ?? []) {
    if (ids.has(p.id) || !p.name) continue;
    const o = tileOrigin(p.tile);
    ids.add(p.id);
    const kind: SearchPlaceKind = p.kind === 'place' ? 'place' : p.kind === 'landmark' ? 'amenity' : 'food';
    found.push({ id: p.id, place: { name: p.name, ...(p.nameNe ? { nameNe: p.nameNe } : {}), kind, x: round1(o.x + p.x), z: round1(o.z + p.z) } });
  }
  found.sort((a, b) => rank(a.place.kind) - rank(b.place.kind) || cmp(a.id, b.id));
  const kept: Candidate[] = [];
  const byName = new Map<string, SearchPlace[]>();
  for (const c of found) {
    const key = c.place.name.toLowerCase();
    const same = byName.get(key) ?? [];
    if (same.some((q) => Math.hypot(q.x - c.place.x, q.z - c.place.z) < DEDUPE_M)) continue;
    same.push(c.place); byName.set(key, same); kept.push(c);
    if (kept.length >= cap) break;
  }
  kept.sort((a, b) => rank(a.place.kind) - rank(b.place.kind) || a.place.name.localeCompare(b.place.name, 'en') || cmp(a.id, b.id));
  return { version: 1, places: kept.map((c) => c.place) };
}

const TILE_PLACE_KINDS = new Set(['place', 'momo', 'restaurant', 'landmark']);

/** The entries of a `data/places/<tile>.json`, or the first thing wrong with it. */
function parseTilePlaces(v: unknown): { places: Omit<TilePlace, 'tile'>[] } | string {
  const list = (v as { places?: unknown } | null)?.places;
  if (!Array.isArray(list)) return 'expected { places: [...] }';
  for (const p of list as Record<string, unknown>[]) {
    if (typeof p.id !== 'string' || typeof p.name !== 'string' || typeof p.x !== 'number' || typeof p.z !== 'number'
      || !TILE_PLACE_KINDS.has(p.kind as string) || (p.nameNe !== undefined && typeof p.nameNe !== 'string')) return `bad place entry ${JSON.stringify(p).slice(0, 80)}`;
  }
  return { places: list as Omit<TilePlace, 'tile'>[] };
}

/** Reads both sources from disk; `places` (the activity places directory) may be missing. */
export function readSources(dirs: { features: string; places: string }): { features: FeaturePoi[]; tilePlaces: TilePlace[] } {
  if (!existsSync(dirs.features)) throw new Error(`no ${dirs.features}; link or fetch the pipeline inputs first (docs/contracts.md section 10)`);
  const features: FeaturePoi[] = [];
  for (const file of readdirSync(dirs.features).filter((f) => f.endsWith('.geojsonl')).sort()) {
    const tile = file.slice(0, -'.geojsonl'.length);
    for (const line of readFileSync(`${dirs.features}/${file}`, 'utf8').split('\n')) {
      if (!line.includes('"kind":"poi"')) continue;
      const o = JSON.parse(line) as { id: string; kind: string; geometry: { type: string; coordinates: number[] }; properties: Tags };
      if (o.kind !== 'poi' || o.geometry.type !== 'Point') continue;
      features.push({ tile, id: o.id, tags: o.properties, x: o.geometry.coordinates[0]!, z: o.geometry.coordinates[1]! });
    }
  }
  const tilePlaces: TilePlace[] = [];
  if (existsSync(dirs.places)) {
    for (const file of readdirSync(dirs.places).filter((f) => f.endsWith('.json')).sort()) {
      const tile = file.slice(0, -'.json'.length);
      const parsed = parseTilePlaces(JSON.parse(readFileSync(`${dirs.places}/${file}`, 'utf8')));
      if (typeof parsed === 'string') throw new Error(`${dirs.places}/${file}: ${parsed}`);
      for (const p of parsed.places) tilePlaces.push({ tile, ...p });
    }
  }
  return { features, tilePlaces };
}
