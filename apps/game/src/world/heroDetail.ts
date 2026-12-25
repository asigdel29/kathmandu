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
/** A sharp card goes before another that is nearer by less than this (m). */
const HOLD_M = 6;
/** The share of the budget that is planned for all, and for one landmark: a swap holds the old sheets and the new at once. */
const ALL_SHARE = 0.75, ONE_SHARE = 0.4;

/** A round patch of ground that a card stands on. */
export interface Spot { x: number; z: number; r: number }

/** One card of a placed landmark: the ground it stands on, and the bytes of its texture at full density. */
export interface DetailCard { spots: readonly Spot[]; full: number }

/** The side of the squares the ground of a card is noted in (m). */
const CELL_M = 8;

/** The ground under the triangles of some meshes: one picture can stand in many places far apart, and each counts. */
export function spotsOf(meshes: readonly { position: ArrayLike<number>; index?: ArrayLike<number>; matrix: ArrayLike<number> }[]): Spot[] {
  const cells = new Map<string, Spot>(), r = (CELL_M / 2) * Math.SQRT2;
  for (const { position: p, index, matrix: e } of meshes) {
    const count = index ? index.length : p.length / 3;
    for (let t = 0; t + 2 < count; t += 3) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let c = 0; c < 3; c++) {
        const v = (index ? index[t + c]! : t + c) * 3;
        const x = e[0]! * p[v]! + e[4]! * p[v + 1]! + e[8]! * p[v + 2]! + e[12]!;
        const z = e[2]! * p[v]! + e[6]! * p[v + 1]! + e[10]! * p[v + 2]! + e[14]!;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      for (let i = Math.floor(x0 / CELL_M); i <= Math.floor(x1 / CELL_M); i++)
        for (let j = Math.floor(z0 / CELL_M); j <= Math.floor(z1 / CELL_M); j++) cells.set(`${i},${j}`, { x: (i + 0.5) * CELL_M, z: (j + 0.5) * CELL_M, r });
    }
  }
  return [...cells.values()];
}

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
      all.push({ slug, i, d: c.spots.reduce((n, s) => Math.min(n, Math.max(0, Math.hypot(s.x - from.x, s.z - from.z) - s.r)), Infinity), full: c.full, has: detail[i] ?? FLOOR_DETAIL });
    });
  }
  // the nearest take their share first; a card that is sharp counts as nearer, so two cards do not take turns at each step
  const rank = (c: (typeof all)[number]) => c.d - (c.has === DETAILS[0] ? HOLD_M : c.has > FLOOR_DETAIL ? HOLD_M / 2 : 0);
  all.sort((a, b) => rank(a) - rank(b));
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

/** A change of fewer bytes than this, or than this share of what the landmark holds, waits, unless a card at the player is soft. */
const PRINT_BYTES = 2e6, PRINT_SHARE = 0.1;

/**
 * The landmark to print again now, if any: what must give memory back first, then what sharpens the most. Cards count one by
 * one, not by their sum: a player who walks along a landmark moves the sharp cards and leaves the total as it was.
 */
export function nextPrint(lands: ReadonlyMap<string, { cards: readonly DetailCard[]; detail: readonly number[] }>, plan: ReadonlyMap<string, number[]>, budget: number): { slug: string; detail: number[] } | undefined {
  let held = 0;
  for (const { cards, detail } of lands.values()) held += detailBytes(cards, detail);
  let best: { slug: string; detail: number[]; gain: number; less: number } | undefined;
  for (const [slug, { cards, detail: now }] of lands) {
    const detail = plan.get(slug)!;
    let gain = 0, loss = 0, soft = false;
    cards.forEach((c, i) => {
      const has = now[i] ?? FLOOR_DETAIL, more = c.full * (detail[i]! ** 2 - has ** 2);
      if (more > 0) gain += more; else loss -= more;
      if (detail[i] === DETAILS[0] && has < DETAILS[0]) soft = true;
    });
    if (!soft && gain + loss < Math.max(PRINT_BYTES, detailBytes(cards, now) * PRINT_SHARE)) continue;
    const less = Math.max(0, loss - gain);
    // the old sheets and the new are both there for a moment
    if (!less && held + detailBytes(cards, detail) > budget) continue;
    if (!best || less > best.less || (less === best.less && gain > best.gain)) best = { slug, detail, gain, less };
  }
  return best && { slug: best.slug, detail: best.detail };
}
