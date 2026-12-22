import { describe, expect, it } from 'vitest';
import type { ActivityView } from '../activities/types.ts';
import { bilingual, heatText, heatWord, mmss, npr, routeStrip, stars } from './format.ts';

type Bus = Extract<ActivityView, { kind: 'bus' }>;
const bus = (next: number, phase: Bus['phase'] = 'drive', n = 8): Bus => ({ kind: 'bus', phase, route: { id: 'r1', ref: '5', name: 'Ratna Park - Budhanilkantha', nameNe: 'रत्नपार्क' }, stops: Array.from({ length: n }, (_, i) => ({ name: `Stop ${i}`, nameNe: `स्टप ${i}` })), next, onboard: 3, distanceM: 420 });

describe('display text', () => {
  it('writes rupees, stars, minutes and the heat of the momo', () => {
    expect(npr(1234.4)).toBe('NPR 1,234'); expect(npr(0)).toBe('NPR 0');
    expect(stars(4)).toBe('★★★★☆'); expect(stars(9)).toBe('★★★★★'); expect(stars(0)).toBe('☆☆☆☆☆');
    expect(mmss(360)).toBe('6:00'); expect(mmss(59.2)).toBe('1:00'); expect(mmss(-4)).toBe('0:00');
    expect([1, 0.7, 0.5, 0.2, 0].map(heatWord)).toEqual(['hot', 'hot', 'warm', 'cooling', 'cold']);
    expect([1, 0.5, 0.2, 0].map(heatText)).toEqual(['Hot', 'Warm', 'Cooling', 'Cold']);
  });
  it('writes names in Latin then Devanagari', () => {
    expect(bilingual('Thamel', 'ठमेल')).toBe('Thamel · ठमेल');
    expect(bilingual('Thamel')).toBe('Thamel');
    expect(bilingual('ठमेल', 'ठमेल')).toBe('ठमेल');
  });
});

describe('the route strip', () => {
  it('names the route and the next stop in both scripts, and marks the stops done, next and to come', () => {
    const s = routeStrip(bus(3));
    expect(s.title).toBe('Route 5 · Ratna Park - Budhanilkantha'); expect(s.titleNe).toBe('रत्नपार्क');
    expect(s.next).toEqual({ name: 'Stop 3', nameNe: 'स्टप 3' });
    expect(s.nextLabel).toBe('Next');
    expect(s.stops.map((x) => x.state)).toEqual(['done', 'next', 'todo', 'todo', 'todo']);
    expect(s.stops[1]!.name).toBe('Stop 3');
    expect(s.position).toBe('4 / 8');
    expect(s.progress).toBeCloseTo(3 / 7, 6);
  });
  it('shows a window of five stops, at the start, the end and when done', () => {
    expect(routeStrip(bus(0)).stops.map((x) => x.name)).toEqual(['Stop 0', 'Stop 1', 'Stop 2', 'Stop 3', 'Stop 4']);
    expect(routeStrip(bus(0)).stops.map((x) => x.state)).toEqual(['next', 'todo', 'todo', 'todo', 'todo']);
    expect(routeStrip(bus(7)).stops.map((x) => x.name)).toEqual(['Stop 3', 'Stop 4', 'Stop 5', 'Stop 6', 'Stop 7']);
    const done = routeStrip(bus(7, 'done'));
    expect(done.nextLabel).toBe('Last stop'); expect(done.progress).toBe(1); expect(done.stops.at(-1)!.state).toBe('done');
    expect(routeStrip(bus(2, 'dwell')).nextLabel).toBe('At');
    expect(routeStrip(bus(1, 'drive', 3)).stops).toHaveLength(3);
  });
});
