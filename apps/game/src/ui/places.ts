import { lonLatToLocal } from '@ktm/geo';

/** A place name for the HUD tag: Devanagari first, Latin under it. */
export interface Place { dev: string; latin: string }
export interface PlaceHero { slug: string; name: string; nameNe?: string; lat: number; lon: number }
export interface PlaceCircle { id: string; lon: number; lat: number; radiusM: number }

/** Landmark names in both scripts, keyed by the hero slug in world/heroes/heroes.json; `r` is how close (m) counts as "at". */
const LANDMARKS: Record<string, { dev: string; latin: string; r?: number }> = {
  swayambhunath: { dev: 'स्वयम्भूनाथ', latin: 'Swayambhunath', r: 350 },
  boudhanath: { dev: 'बौद्धनाथ', latin: 'Boudhanath', r: 300 },
  pashupatinath: { dev: 'पशुपतिनाथ', latin: 'Pashupatinath', r: 400 },
  'ktm-durbar-square': { dev: 'बसन्तपुर दरबार क्षेत्र', latin: 'Basantapur Durbar Square', r: 280 },
  'patan-durbar-square': { dev: 'पाटन दरबार क्षेत्र', latin: 'Patan Durbar Square', r: 280 },
  'bhaktapur-durbar-square': { dev: 'भक्तपुर दरबार क्षेत्र', latin: 'Bhaktapur Durbar Square', r: 280 },
  nyatapola: { dev: 'न्यातपोल', latin: 'Nyatapola' },
  dharahara: { dev: 'धरहरा', latin: 'Dharahara' },
  narayanhiti: { dev: 'नारायणहिटी', latin: 'Narayanhiti', r: 260 },
  'garden-of-dreams': { dev: 'स्वप्न बगैँचा', latin: 'Garden of Dreams', r: 160 },
  'rani-pokhari': { dev: 'रानीपोखरी', latin: 'Rani Pokhari', r: 180 },
  'singha-durbar': { dev: 'सिंहदरबार', latin: 'Singha Durbar', r: 300 },
  'tribhuvan-airport': { dev: 'त्रिभुवन विमानस्थल', latin: 'Tribhuvan Airport', r: 800 },
  'dashrath-rangasala': { dev: 'दशरथ रंगशाला', latin: 'Dasharath Stadium', r: 250 },
  'asan-chowk': { dev: 'असन', latin: 'Asan', r: 160 },
  'indra-chowk': { dev: 'इन्द्र चोक', latin: 'Indra Chowk', r: 160 },
  'kirtipur-bagh-bhairav': { dev: 'बाघ भैरव', latin: 'Bagh Bhairav' },
  budhanilkantha: { dev: 'बुढानीलकण्ठ', latin: 'Budhanilkantha', r: 260 },
  kopan: { dev: 'कोपन', latin: 'Kopan', r: 300 },
  'changu-narayan': { dev: 'चाँगुनारायण', latin: 'Changu Narayan', r: 260 },
  'golden-temple': { dev: 'हिरण्यवर्ण महाविहार', latin: 'Golden Temple', r: 160 },
  mahabouddha: { dev: 'महाबौद्ध', latin: 'Mahabouddha', r: 160 },
  kumbheshwar: { dev: 'कुम्भेश्वर', latin: 'Kumbheshwar', r: 180 },
  'chobhar-gorge': { dev: 'चोभार', latin: 'Chobhar', r: 300 },
  taudaha: { dev: 'तौदह', latin: 'Taudaha', r: 400 },
  'gokarna-mahadev': { dev: 'गोकर्णेश्वर', latin: 'Gokarneshwar', r: 260 },
  bajrayogini: { dev: 'वज्रयोगिनी', latin: 'Bajrayogini', r: 260 },
  dattatreya: { dev: 'दत्तात्रेय', latin: 'Dattatreya', r: 160 },
  'kaiser-mahal': { dev: 'कैसर महल', latin: 'Kaiser Mahal', r: 200 },
  'gongabu-bus-park': { dev: 'गोंगबु बस पार्क', latin: 'Gongabu Bus Park', r: 260 },
};
const LANDMARK_R = 220;

/** The historic-core circles of world/style/zones.json. */
const DISTRICTS: Record<string, Place> = {
  'old-core': { dev: 'पुरानो काठमाडौं', latin: 'Old Kathmandu' },
  'patan-core': { dev: 'पाटन', latin: 'Patan' },
  'bhaktapur-core': { dev: 'भक्तपुर', latin: 'Bhaktapur' },
  'kirtipur-core': { dev: 'कीर्तिपुर', latin: 'Kirtipur' },
  airport: { dev: 'विमानस्थल क्षेत्र', latin: 'Airport district' },
};

/** What a tile's zone says when no landmark or circle does. */
const ZONES: Record<string, Place> = {
  hills: { dev: 'उपत्यकाको डाँडा', latin: 'Valley rim' },
  suburb: { dev: 'काठमाडौं उपत्यका', latin: 'Kathmandu Valley' },
  commercial: { dev: 'व्यापारिक क्षेत्र', latin: 'Commercial district' },
};
export const VALLEY: Place = ZONES.suburb!;

/** A landmark's two-script name for the HUD and the maps, by hero slug (undefined for a slug without one). */
export function landmarkName(slug: string): Place | undefined {
  const n = LANDMARKS[slug];
  return n && { dev: n.dev, latin: n.latin };
}

interface Anchor { place: Place; x: number; z: number; r: number }

export interface PlaceIndex { resolve(x: number, z: number, zone?: string): Place }

/**
 * Names the ground under the player: the nearest landmark within its reach, else the historic-core circle that holds
 * the point (smallest first), else the tile's zone, else the valley. Pure: positions are projected once here.
 */
export function buildPlaceIndex(heroes: readonly PlaceHero[], circles: readonly PlaceCircle[]): PlaceIndex {
  const landmarks: Anchor[] = [];
  for (const h of heroes) {
    // the HUD's own table first (its names and reach were tuned by hand), then the catalogue's two-script name
    const n = LANDMARKS[h.slug] ?? (h.nameNe ? { dev: h.nameNe, latin: h.name } : undefined);
    if (!n) continue;
    const p = lonLatToLocal(h.lon, h.lat);
    landmarks.push({ place: { dev: n.dev, latin: n.latin }, x: p.x, z: p.z, r: (n as { r?: number }).r ?? LANDMARK_R });
  }
  const districts: Anchor[] = [];
  for (const c of circles) {
    const place = DISTRICTS[c.id];
    if (!place) continue;
    const p = lonLatToLocal(c.lon, c.lat);
    districts.push({ place, x: p.x, z: p.z, r: c.radiusM });
  }
  districts.sort((a, b) => a.r - b.r);
  return {
    resolve(x, z, zone) {
      let best: Anchor | undefined; let bestD = Infinity;
      for (const l of landmarks) {
        const d = Math.hypot(x - l.x, z - l.z);
        if (d <= l.r && d < bestD) { best = l; bestD = d; }
      }
      if (best) return best.place;
      for (const c of districts) if (Math.hypot(x - c.x, z - c.z) <= c.r) return c.place;
      return (zone && ZONES[zone]) || VALLEY;
    },
  };
}
