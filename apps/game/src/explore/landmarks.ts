import { lonLatToLocal, tileId, tileIndexAt } from '@ktm/geo';
import { LandmarkCatalog, type ManifestHero } from '@ktm/schema';

/** A landmark is visited when the player stands this close to its anchor (or on its plinth), m. */
export const VISIT_RADIUS_M = 60;
/** The tour starts from this landmark's neighbourhood and walks the valley by nearest neighbour. */
export const TOUR_ROOT_SLUG = 'ktm-durbar-square';

/** A catalogue landmark placed in the world (metres, docs/contracts.md section 1). */
export interface Stop {
  slug: string; name: string; nameNe: string; fact: string; tier: 'A' | 'B' | 'C';
  x: number; z: number; tile: string; tour: boolean;
}

/** Parses the catalogue (`world/heroes/heroes.json`) and places every entry; throws on a malformed file. */
export function parseLandmarks(raw: unknown): Stop[] {
  return LandmarkCatalog.parse(raw).map((l) => {
    const p = lonLatToLocal(l.lon, l.lat);
    return { slug: l.slug, name: l.name, nameNe: l.nameNe, fact: l.fact, tier: l.tier, x: p.x, z: p.z, tile: l.tile, tour: l.tour !== false };
  });
}

/** The landmarks the tour visits and the HUD counts. */
export const tourStops = (all: readonly Stop[]): Stop[] => all.filter((s) => s.tour);

/** The tile a stop's anchor falls in (what the streamer must have loaded before the camera dwells there). */
export function stopTile(s: Pick<Stop, 'x' | 'z'>): string {
  const { i, j } = tileIndexAt(s.x, s.z);
  return tileId(i, j);
}

/** A walking order for the tour: greedy nearest neighbour from the root, so a swoop never doubles back across the valley. */
export function tourOrder(stops: readonly Stop[], rootSlug: string = TOUR_ROOT_SLUG): Stop[] {
  const left = [...stops];
  if (left.length === 0) return [];
  const rootAt = Math.max(0, left.findIndex((s) => s.slug === rootSlug));
  const out = [left.splice(rootAt, 1)[0]!];
  while (left.length > 0) {
    const at = out[out.length - 1]!;
    let best = 0, bestD = Infinity;
    left.forEach((s, i) => { const d = Math.hypot(s.x - at.x, s.z - at.z); if (d < bestD) { bestD = d; best = i; } });
    out.push(left.splice(best, 1)[0]!);
  }
  return out;
}

/** True when the world point (x, z) is inside a hero's footprint (its plinth): the footprint is in the hero's own frame. */
export function onPlinth(hero: Pick<ManifestHero, 'lat' | 'lon' | 'rotationDeg' | 'footprint'>, x: number, z: number): boolean {
  const ring = hero.footprint;
  if (!ring || ring.length < 3) return false;
  const a = lonLatToLocal(hero.lon, hero.lat), t = (-hero.rotationDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const dx = x - a.x, dz = z - a.z;
  // world -> hero frame: the inverse of rotation.y = t (as HeroLoader.surfaceAt)
  const px = dx * c - dz * s, pz = dx * s + dz * c;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Which landmarks the player has visited: ticks on proximity or plinth, remembers across sessions. */
export class VisitTracker {
  private seen: Set<string>;
  private tourSlugs: Set<string>;

  constructor(private stops: readonly Stop[], visited: Iterable<string> = [], private radius = VISIT_RADIUS_M) {
    this.tourSlugs = new Set(stops.filter((s) => s.tour).map((s) => s.slug));
    this.seen = new Set([...visited].filter((s) => this.tourSlugs.has(s)));
  }

  get count(): number { return this.seen.size; }
  get total(): number { return this.tourSlugs.size; }
  has(slug: string): boolean { return this.seen.has(slug); }
  /** Slugs visited so far, in catalogue order (what the save stores). */
  list(): string[] { return this.stops.filter((s) => this.seen.has(s.slug)).map((s) => s.slug); }

  /** Visit a landmark by name (the tour arrived there); returns it when it is new. */
  mark(slug: string): Stop | undefined {
    const s = this.stops.find((x) => x.slug === slug);
    if (!s || !s.tour || this.seen.has(slug)) return undefined;
    this.seen.add(slug);
    return s;
  }

  /** Visit every landmark within the radius of (x, z), or whose plinth holds the point; returns the ones that are new. */
  update(x: number, z: number, onPlinthFn?: (slug: string, x: number, z: number) => boolean): Stop[] {
    const fresh: Stop[] = [];
    for (const s of this.stops) {
      if (!s.tour || this.seen.has(s.slug)) continue;
      if (Math.hypot(s.x - x, s.z - z) <= this.radius || onPlinthFn?.(s.slug, x, z)) { this.seen.add(s.slug); fresh.push(s); }
    }
    return fresh;
  }

  /** "3/42" */
  label(): string { return `${this.count}/${this.total}`; }
}
