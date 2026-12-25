import type { SearchPlaceKind } from '@ktm/schema';
import { PlacesIndex } from '@ktm/schema';
import type { Stop } from './landmarks.ts';
import { tileFile } from '../world/tileFetch.ts';

export type EntryKind = SearchPlaceKind | 'landmark';

/** One searchable thing: a landmark of the tour list or an entry of `places.json`. World metres. */
export interface Entry { name: string; nameNe?: string; kind: EntryKind; x: number; z: number; slug?: string }

export const MAX_RESULTS = 8;
/** An index entry this close to a landmark of the same name is the landmark. */
const SAME_PLACE_M = 150;

const KIND_RANK: Record<EntryKind, number> = { landmark: 0, place: 1, historic: 2, tourism: 3, worship: 4, amenity: 5, food: 6, shop: 7 };

/** Case-folded for Latin; Devanagari is only normalised (its combining signs are part of the letters). */
export function fold(s: string): string {
  return s.normalize('NFC').toLocaleLowerCase('en').trim();
}

const words = (s: string): string[] => s.split(/[\s,()\-/.&]+/).filter(Boolean);

/** The entries a catalogue gives: every landmark, in the tour list or not. */
export function landmarkEntries(stops: readonly Stop[]): Entry[] {
  return stops.map((s) => ({ name: s.name, nameNe: s.nameNe, kind: 'landmark' as const, x: s.x, z: s.z, slug: s.slug }));
}

interface Row { e: Entry; names: string[]; starts: string[] }

/** Prefix search over Latin and Devanagari names: a name that starts with the query first, then a word that does. */
export class PlaceSearch {
  private rows: Row[] = [];

  constructor(entries: readonly Entry[]) {
    const landmarks = entries.filter((e) => e.kind === 'landmark');
    for (const e of entries) {
      // an index entry that repeats a landmark (same name, close by) is dropped: the landmark carries the Go
      if (e.kind !== 'landmark' && landmarks.some((l) => fold(l.name) === fold(e.name) && Math.hypot(l.x - e.x, l.z - e.z) < SAME_PLACE_M)) continue;
      const names = [fold(e.name), ...(e.nameNe ? [fold(e.nameNe)] : [])];
      this.rows.push({ e, names, starts: names.flatMap(words) });
    }
  }

  get size(): number { return this.rows.length; }

  query(q: string, limit = MAX_RESULTS): Entry[] {
    const f = fold(q);
    if (f === '') return [];
    const hits: { e: Entry; score: number }[] = [];
    for (const r of this.rows) {
      let score = -1;
      if (r.names.some((n) => n.startsWith(f))) score = 0;
      else if (r.starts.some((w) => w.startsWith(f))) score = 1;
      if (score >= 0) hits.push({ e: r.e, score });
    }
    hits.sort((a, b) => a.score - b.score || KIND_RANK[a.e.kind] - KIND_RANK[b.e.kind] || a.e.name.length - b.e.name.length || a.e.name.localeCompare(b.e.name, 'en'));
    return hits.slice(0, limit).map((h) => h.e);
  }
}

export type PlacesLoad = { ok: true; entries: Entry[] } | { ok: false; reason: string };

/** Fetches and checks `places.json`; a missing or malformed file is reported, never thrown. */
export async function loadPlaces(worldBase: string): Promise<PlacesLoad> {
  try {
    // parsed after the request: a malformed file is not asked for again
    const body = await tileFile(`${worldBase}places.json`, (r) => r.text());
    if (body === undefined) return { ok: false, reason: 'HTTP 404' };
    const parsed = PlacesIndex.safeParse(JSON.parse(body));
    if (!parsed.success) return { ok: false, reason: 'not a places index' };
    return { ok: true, entries: parsed.data.places.map((p) => ({ name: p.name, ...(p.nameNe ? { nameNe: p.nameNe } : {}), kind: p.kind, x: p.x, z: p.z })) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}
