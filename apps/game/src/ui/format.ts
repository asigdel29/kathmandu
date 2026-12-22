import type { ActivityView } from '../activities/types.ts';
import { distance, npr, num, t } from './strings.late.ts';

export { npr };
export const stars = (n: number): string => `${'★'.repeat(Math.max(0, Math.min(5, n)))}${'☆'.repeat(5 - Math.max(0, Math.min(5, n)))}`;
export const mmss = (s: number): string => { const t = Math.max(0, Math.ceil(s - 1e-9)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** How hot the momo are: the heat bar's state (its word is `heatText`). */
export function heatWord(heat: number): 'hot' | 'warm' | 'cooling' | 'cold' {
  return heat > 0.66 ? 'hot' : heat > 0.33 ? 'warm' : heat > 0 ? 'cooling' : 'cold';
}

/** The heat bar's word, in the player's language. */
export const heatText = (heat: number): string => t(`heat.${heatWord(heat)}`);

/** "Thamel · ठमेल" (Latin first, Devanagari after it when there is one). */
export function bilingual(name: string, nameNe?: string): string { return nameNe && nameNe !== name ? `${name} · ${nameNe}` : name; }

export interface StripStop { name: string; nameNe?: string; state: 'done' | 'next' | 'todo' }
export interface RouteStrip {
  title: string; titleNe?: string;
  /** A window of up to five stops around the next one. */
  stops: StripStop[];
  next: { name: string; nameNe?: string };
  nextLabel: string;
  /** 0..1 along the route. */
  progress: number;
  position: string;
}

/** What the bus HUD draws: the route, the next stop in Latin and Devanagari, and a window of stops around it. */
export function routeStrip(v: Extract<ActivityView, { kind: 'bus' }>): RouteStrip {
  const n = v.stops.length;
  const next = Math.min(Math.max(0, v.next), n - 1);
  const from = Math.max(0, Math.min(next - 1, n - 5));
  const stops: StripStop[] = v.stops.slice(from, from + 5).map((s, i) => ({ ...s, state: from + i < next ? 'done' : from + i === next ? (v.phase === 'done' ? 'done' : 'next') : 'todo' }));
  const title = `${v.route.ref ? `${t('ah.route', { ref: v.route.ref })} · ` : ''}${v.route.name}`;
  const label = t(v.phase === 'dwell' ? 'bus.at' : v.phase === 'done' ? 'bus.last' : 'bus.next');
  return {
    title, ...(v.route.nameNe ? { titleNe: v.route.nameNe } : {}), stops, next: v.stops[next]!, nextLabel: label,
    progress: n > 1 ? (v.phase === 'done' ? 1 : next / (n - 1)) : 1, position: `${num(Math.min(n, next + 1))} / ${num(n)}`,
  };
}

/** Distance text of a view target. */
export const farAway = (m: number): string => distance(m);
