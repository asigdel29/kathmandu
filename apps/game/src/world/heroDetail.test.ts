/** Checks the densities planned for the landmarks' cards: near before far, within the budget, and no flicker at a limit. */
import { describe, expect, it } from 'vitest';
import { detailBytes, FAR_DETAIL, FLOOR_DETAIL, nextPrint, spotsOf, planDetail, type DetailCard } from './heroDetail.ts';

const card = (x: number, full = 1e6): DetailCard => ({ spots: [{ x, z: 0, r: 0 }], full });
const lands = (cards: DetailCard[], detail: number[] = []) => new Map([['one', { cards, detail }]]);
const from = { x: 0, z: 0 };

describe('planDetail', () => {
  it('gives each card the density of its distance when there is room', () => {
    expect(planDetail(lands([card(10), card(40), card(100), card(400)]), from, 1e9).get('one')).toEqual([1, 0.5, 0.25, FLOOR_DETAIL]);
  });

  it('stays within the budget for all, the farthest going without', () => {
    const cards = Array.from({ length: 40 }, (_, i) => card(i / 2, 8e6));
    const two = new Map([['a', { cards: cards.slice(0, 20), detail: [] }], ['b', { cards: cards.slice(20), detail: [] }]]);
    const plan = planDetail(two, from, 100e6);
    const bytes = [...two].map(([slug, l]) => detailBytes(l.cards, plan.get(slug)!));
    expect(bytes[0]! + bytes[1]!).toBeLessThanOrEqual(75e6);
    for (const b of bytes) expect(b).toBeLessThanOrEqual(40e6);
    expect(plan.get('a')![0]).toBe(0.5); // all of 'a' is at the player: readable first, and its share goes on that
    expect(plan.get('b')![19]).toBeLessThan(1);
  });

  it('judges a card that stands in several places by the nearest of them', () => {
    const wide: DetailCard = { spots: [{ x: 500, z: 0, r: 0 }, { x: 5, z: 0, r: 0 }], full: 1e6 };
    expect(planDetail(lands([wide]), from, 1e9).get('one')).toEqual([1]);
  });

  it('gives the cards at the player a readable print before the far ones get more than the smallest', () => {
    const near = Array.from({ length: 60 }, (_, i) => card(i < 30 ? 5 : 20, 1e6)), farther = Array.from({ length: 400 }, () => card(100, 1e6));
    const lands = new Map([['near', { cards: near, detail: [] as number[] }], ['farther', { cards: farther, detail: [] as number[] }], ['far', { cards: [card(400)], detail: [] as number[] }]]);
    const plan = planDetail(lands, from, 40e6, FAR_DETAIL);
    expect(Math.min(...plan.get('near')!.slice(0, 30))).toBeGreaterThanOrEqual(0.5);
    expect(Math.min(...plan.get('near')!.slice(30))).toBeGreaterThanOrEqual(0.25);
    expect(plan.get('far')).toEqual([FAR_DETAIL]);
  });

  it('makes all of one large building readable at the player before the nearest of it get sharp', () => {
    // one landmark may take 0.4 of the budget: a half for every near card would be more than that
    const cards = Array.from({ length: 100 }, (_, i) => card(i < 50 ? 5 : 20, 4e6));
    for (const far of [FLOOR_DETAIL, FAR_DETAIL]) {
      const plan = planDetail(lands(cards), from, 90e6, far).get('one')!;
      expect(Math.min(...plan)).toBeGreaterThanOrEqual(0.25);
      expect(detailBytes(cards, plan)).toBeLessThanOrEqual(36e6);
    }
  });

  it('keeps a card as it is until it is well past the limit', () => {
    const at = (x: number, has: number) => planDetail(lands([card(x)], [has]), from, 1e9).get('one')![0];
    expect([at(30, 1), at(30, 0.5), at(35, 1), at(24, 0.5)]).toEqual([1, 0.5, 0.5, 1]);
  });
});

describe('spotsOf', () => {
  it('covers where the triangles are, not the ground between them', () => {
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const two = [0, 0, 0, 2, 0, 0, 0, 3, 0, 200, 0, 0, 202, 0, 0, 200, 3, 0];
    const spots = spotsOf([{ position: two, matrix: identity }]);
    expect(spots.map((s) => s.x).sort((a, b) => a - b)).toEqual([4, 204]);
    expect(spots[0]!.r).toBeCloseTo(4 * Math.SQRT2);
  });
});

describe('nextPrint', () => {
  // one landmark, 40 cards at each of two ends 200 m apart
  const cards = Array.from({ length: 80 }, (_, i) => card(i < 40 ? (i % 8) / 2 : 200 + (i % 8) / 2, 4e6));
  const walk = (budget: number, detail: number[], x: number) => {
    const state = lands(cards, detail);
    return nextPrint(state, planDetail(state, { x, z: 0 }, budget), budget);
  };

  for (const budget of [150e6, 600e6]) it(`prints the other end when the player walks there, though the bytes stay the same (${budget / 1e6} MB)`, () => {
    const west = walk(budget, [], 0)!.detail;
    const east = walk(budget, west, 200)!.detail;
    expect(Math.abs(detailBytes(cards, east) - detailBytes(cards, west))).toBeLessThan(2e6);
    expect(east.slice(40).filter((k) => k === 1).length).toBeGreaterThan(2);
    expect(walk(budget, east, 200)).toBeUndefined();
  });

  it('does not print again for a player who steps to and fro', () => {
    let detail = walk(150e6, [], 1)!.detail, prints = 0;
    for (let i = 0; i < 20; i++) { const next = walk(150e6, detail, i % 2 ? 1 : 3); if (next) { detail = next.detail; prints++; } }
    expect(prints).toBe(0);
  });

  it('never holds more than the budget while the old sheets and the new are both there', () => {
    const two = new Map([['a', { cards: cards.slice(0, 40), detail: cards.slice(0, 40).map(() => 1) }], ['b', { cards: cards.slice(40), detail: [] as number[] }]]);
    const budget = 200e6, plan = planDetail(two, { x: 200, z: 0 }, budget);
    const next = nextPrint(two, plan, budget)!;
    expect(next.slug).toBe('a'); // what must give memory back goes first
  });
});
