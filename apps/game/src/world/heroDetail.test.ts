/** Checks the densities planned for the landmarks' cards: near before far, within the budget, and no flicker at a limit. */
import { describe, expect, it } from 'vitest';
import { detailBytes, FLOOR_DETAIL, planDetail, type DetailCard } from './heroDetail.ts';

const card = (x: number, full = 1e6): DetailCard => ({ x, z: 0, r: 0, full });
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
    expect(bytes[0]! + bytes[1]!).toBeLessThanOrEqual(70e6);
    for (const b of bytes) expect(b).toBeLessThanOrEqual(30e6);
    expect(plan.get('a')![0]).toBe(1);
    expect(plan.get('b')![19]).toBeLessThan(1);
  });

  it('keeps a card as it is until it is well past the limit', () => {
    const at = (x: number, has: number) => planDetail(lands([card(x)], [has]), from, 1e9).get('one')![0];
    expect([at(30, 1), at(30, 0.5), at(35, 1), at(24, 0.5)]).toEqual([1, 0.5, 0.5, 1]);
  });
});
