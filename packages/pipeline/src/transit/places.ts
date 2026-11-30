import { lonLatToLocal } from '@ktm/geo';
import type { Place, PlaceKind } from '@ktm/schema';
import type { OplData, Tags } from './opl.ts';
import { namePair } from './routes.ts';

/** Two places of one name closer than this are one place, m. */
const DEDUPE_M = 15;
const PLACE_TAGS = new Set(['city', 'town', 'suburb', 'neighbourhood', 'quarter', 'village', 'hamlet']);
const EATERIES = new Set(['restaurant', 'fast_food', 'cafe']);
const LANDMARK_AMENITIES = new Set(['place_of_worship', 'hospital', 'school', 'college', 'university', 'bank', 'marketplace', 'bus_station', 'cinema', 'theatre']);
const LANDMARK_TOURISM = new Set(['attraction', 'museum', 'viewpoint', 'hotel']);

/** What a tagged thing is as a place, or undefined when it is none of them. */
export function placeKind(t: Tags): PlaceKind | undefined {
  if (t.place && PLACE_TAGS.has(t.place)) return 'place';
  if (t.amenity && EATERIES.has(t.amenity)) {
    const cuisine = (t.cuisine ?? '').toLowerCase().split(';').some((c) => c.trim().includes('momo'));
    return cuisine || /momo/i.test(`${t.name ?? ''} ${t['name:en'] ?? ''}`) ? 'momo' : t.amenity === 'cafe' ? undefined : 'restaurant';
  }
  if (t.amenity && LANDMARK_AMENITIES.has(t.amenity)) return 'landmark';
  if (t.tourism && LANDMARK_TOURISM.has(t.tourism)) return 'landmark';
  if (t.historic) return 'landmark';
  return undefined;
}

export interface WorldPlaceOut extends Omit<Place, 'x' | 'z'> { x: number; z: number }

/** Named places of an extract, in world metres: points, and the centroids of ways. Unnamed things are skipped. */
export function buildPlaces(data: OplData): WorldPlaceOut[] {
  const found: WorldPlaceOut[] = [];
  const add = (prefix: 'n' | 'w', id: number, tags: Tags, lon: number, lat: number) => {
    const kind = placeKind(tags);
    const { name, nameNe } = namePair(tags);
    if (!kind || !name) return;
    const p = lonLatToLocal(lon, lat);
    found.push({ id: `${prefix}${id}`, name, ...(nameNe ? { nameNe } : {}), kind, x: p.x, z: p.z });
  };
  for (const n of data.nodes.values()) if (Object.keys(n.tags).length > 0) add('n', n.id, n.tags, n.lon, n.lat);
  for (const w of data.ways.values()) {
    const pts = w.nodes.map((id) => data.nodes.get(id)).filter((n): n is NonNullable<typeof n> => !!n);
    if (pts.length === 0 || Object.keys(w.tags).length === 0) continue;
    add('w', w.id, w.tags, pts.reduce((s, n) => s + n.lon, 0) / pts.length, pts.reduce((s, n) => s + n.lat, 0) / pts.length);
  }
  // A restaurant mapped as a point and as its building is one place: the first found within DEDUPE_M of the same name stays.
  const out: WorldPlaceOut[] = [];
  const seen = new Map<string, WorldPlaceOut[]>();
  for (const p of found.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const key = p.name.toLowerCase();
    const same = seen.get(key) ?? [];
    if (same.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < DEDUPE_M)) continue;
    same.push(p); seen.set(key, same); out.push(p);
  }
  return out;
}
