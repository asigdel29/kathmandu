/**
 * How finely each card of the landmarks is printed, so that their textures stay within a memory budget: the near cards in
 * full, the farther ones at a half, a quarter or an eighth of the side. Pure: the loader prints and swaps what this says.
 */

/** The print densities of a card, as a share of the full side, finest first. */
export const DETAILS = [1, 0.5, 0.25, 0.125] as const;
/** The density every landmark is first built at. */
export const FLOOR_DETAIL = 0.125;
/** A card nearer than the n-th of these (m) wants the n-th of `DETAILS`; farther ones the floor. */
const WITHIN_M = [25, 60, 150] as const;
/** A card keeps its density until it is this much farther than where it got it: walking along a limit changes nothing. */
const KEEP = 1.3;
/** The share of the budget that is planned for all, and for one landmark: a swap holds the old sheets and the new at once. */
const ALL_SHARE = 0.7, ONE_SHARE = 0.3;

/** One card of a placed landmark: where it is, how far it reaches, and the bytes of its texture at full density. */
export interface DetailCard { x: number; z: number; r: number; full: number }

/** The density for each card of each landmark, seen from `from`, given what each has now (by the same order). */
export function planDetail(lands: ReadonlyMap<string, { cards: readonly DetailCard[]; detail: readonly number[] }>, from: { x: number; z: number }, budget: number): Map<string, number[]> {
  const plan = new Map<string, number[]>(), used = new Map<string, number>();
  const all: { slug: string; i: number; d: number; full: number; has: number }[] = [];
  let total = 0;
  for (const [slug, { cards, detail }] of lands) {
    plan.set(slug, cards.map(() => FLOOR_DETAIL));
    used.set(slug, 0);
    cards.forEach((c, i) => {
      const floor = c.full * FLOOR_DETAIL ** 2;
      total += floor; used.set(slug, used.get(slug)! + floor);
      all.push({ slug, i, d: Math.max(0, Math.hypot(c.x - from.x, c.z - from.z) - c.r), full: c.full, has: detail[i] ?? FLOOR_DETAIL });
    });
  }
  all.sort((a, b) => a.d - b.d); // the nearest take their share first, so the farthest are the ones that go without
  for (const c of all) {
    const wanted = DETAILS.find((k, n) => n < WITHIN_M.length && c.d < WITHIN_M[n]! * (c.has >= k ? KEEP : 1)) ?? FLOOR_DETAIL;
    for (const k of DETAILS) {
      if (k > wanted) continue;
      const more = c.full * (k ** 2 - FLOOR_DETAIL ** 2);
      if (total + more > budget * ALL_SHARE || used.get(c.slug)! + more > budget * ONE_SHARE) continue;
      total += more; used.set(c.slug, used.get(c.slug)! + more); plan.get(c.slug)![c.i] = k;
      break;
    }
  }
  return plan;
}

/** The bytes the cards of a landmark take at these densities. */
export const detailBytes = (cards: readonly DetailCard[], detail: readonly number[]): number => cards.reduce((n, c, i) => n + c.full * (detail[i] ?? FLOOR_DETAIL) ** 2, 0);
