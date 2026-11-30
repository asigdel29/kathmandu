import type { ActivityView } from '../activities/types.ts';
import { formatDistance } from '../map/waypoint.ts';

export const npr = (n: number): string => `NPR ${Math.round(n).toLocaleString('en-US')}`;
export const stars = (n: number): string => `${'★'.repeat(Math.max(0, Math.min(5, n)))}${'☆'.repeat(5 - Math.max(0, Math.min(5, n)))}`;
export const mmss = (s: number): string => { const t = Math.max(0, Math.ceil(s - 1e-9)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/** How hot the momo are, in the words of the heat bar. */
export function heatWord(heat: number): 'Hot' | 'Warm' | 'Cooling' | 'Cold' {
  return heat > 0.66 ? 'Hot' : heat > 0.33 ? 'Warm' : heat > 0 ? 'Cooling' : 'Cold';
}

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
  const title = `${v.route.ref ? `Route ${v.route.ref} · ` : ''}${v.route.name}`;
  const label = v.phase === 'dwell' ? 'At' : v.phase === 'done' ? 'Last stop' : 'Next';
  return {
    title, ...(v.route.nameNe ? { titleNe: v.route.nameNe } : {}), stops, next: v.stops[next]!, nextLabel: label,
    progress: n > 1 ? (v.phase === 'done' ? 1 : next / (n - 1)) : 1, position: `${Math.min(n, next + 1)} / ${n}`,
  };
}

/** Distance text of a view target. */
export const farAway = (m: number): string => formatDistance(m);
