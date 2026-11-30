import type { PlaceRank, ShopKind } from '@ktm/schema';

export type Tags = Record<string, string>;

const FOOD_SHOPS = new Set(['bakery', 'confectionery', 'butcher', 'greengrocer', 'deli', 'tea', 'coffee', 'seafood', 'dairy', 'pastry', 'spices', 'alcohol', 'beverages', 'farm', 'cheese', 'chocolate', 'frozen_food', 'ice_cream', 'water']);
const PHARMACY_SHOPS = new Set(['chemist', 'medical_supply', 'herbalist', 'nutrition_supplements']);
const FOOD_AMENITIES = new Set(['cafe', 'restaurant']);
const AMENITIES = new Set(['cafe', 'restaurant', 'pharmacy', 'bank']);

/** A shop, a cafe or restaurant, a pharmacy, a bank or a craft workshop: what gets a board. */
export function isShopTags(t: Tags): boolean {
  if (t.shop && t.shop !== 'no') return true;
  if (t.amenity && AMENITIES.has(t.amenity)) return true;
  return !!t.craft && t.craft !== 'no';
}

export function shopKind(t: Tags): ShopKind {
  if (t.amenity === 'pharmacy' || (t.shop && PHARMACY_SHOPS.has(t.shop))) return 'pharmacy';
  if (t.amenity === 'bank') return 'bank';
  if ((t.amenity && FOOD_AMENITIES.has(t.amenity)) || (t.shop && FOOD_SHOPS.has(t.shop))) return 'food';
  if (t.craft && t.craft !== 'no' && (!t.shop || t.shop === 'yes' || t.shop === 'craft' || t.shop === 'handicraft')) return 'craft';
  return 'general';
}

/** Rank of a `place=*` value for the tags on the page; undefined for values that are not neighbourhood names. */
export function placeRank(place: string | undefined): PlaceRank | undefined {
  switch (place) {
    case 'city': return 'city';
    case 'town': return 'town';
    case 'suburb': return 'suburb';
    case 'neighbourhood': case 'quarter': case 'locality': case 'square': return 'tole';
    case 'village': case 'hamlet': return 'hamlet';
    default: return undefined;
  }
}

type Pt = [number, number];

/** The mean of a polygon's outer ring vertices (a way or relation shop is announced at its middle). */
export function ringCentre(ring: Pt[]): Pt {
  const n = ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1] ? ring.length - 1 : ring.length;
  let x = 0, z = 0;
  for (let i = 0; i < n; i++) { x += ring[i]![0]; z += ring[i]![1]; }
  return [x / n, z / n];
}

/**
 * Where a feature is announced: a point is itself; a way or a (multi)polygon is the middle of its outer ring.
 * Undefined for geometry without coordinates.
 */
export function anchorOf(g: { type: string; coordinates: unknown }): Pt | undefined {
  switch (g.type) {
    case 'Point': return g.coordinates as Pt;
    case 'LineString': { const c = g.coordinates as Pt[]; return c.length ? ringCentre(c) : undefined; }
    case 'Polygon': { const c = (g.coordinates as Pt[][])[0]; return c?.length ? ringCentre(c) : undefined; }
    case 'MultiPolygon': { const c = (g.coordinates as Pt[][][])[0]?.[0]; return c?.length ? ringCentre(c) : undefined; }
    default: return undefined;
  }
}
