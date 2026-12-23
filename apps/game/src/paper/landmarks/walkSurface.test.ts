/**
 * The walk surface of the stepped bases: a pagoda or shikhara podium and a stupa plinth carry the walker on every level, and a
 * stair that ends on a podium top hands him on to it (he stood inside the podium before, on the paving under it).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { PaperRecipe } from '@ktm/schema';
import { KinematicWalker, WALKER, WalkWorld } from '../../physics/walker.ts';
import { heroWalls } from '../../world/HeroLoader.ts';
import { buildPaperHero, pagoda, shikhara, steppedSurfaceAt, stupa } from './index.ts';
import { podium } from './podium.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });
const T = 0.06;
const kit = () => ({ paper, seed: 11, accents: ['#E8902B', '#3F7DB3'] as [string, string], thickness: T });

describe('stepped surface', () => {
  const levels = [{ halfW: 6, halfD: 5, top: 1 }, { halfW: 4, halfD: 3, top: 2 }];
  it('is the top of the highest level under a point, and nothing off the base', () => {
    expect(steppedSurfaceAt(levels, 0, 0)).toBe(2);
    expect(steppedSurfaceAt(levels, 5, 0)).toBe(1);
    expect(steppedSurfaceAt(levels, 0, -4)).toBe(1);
    expect(steppedSurfaceAt(levels, 6.01, 0)).toBeNull();
    expect(steppedSurfaceAt([], 0, 0)).toBeNull();
  });
  it('counts the edge of a level as on it', () => {
    expect(steppedSurfaceAt(levels, 4, 3)).toBe(2);
    expect(steppedSurfaceAt(levels, -6, -5)).toBe(1);
  });
});

describe('podium', () => {
  it('carries the walker on every level: the top under the temple, each lower level on its own ledge', () => {
    const pd = podium(kit(), 6, 6, { levels: 3, rise: 1, grow: 1.5 });
    // levels from the foot: half widths 7.5, 6, 4.5; each lid lies a card thickness over its wall
    expect(pd.heightAt(0, 0)).toBeCloseTo(pd.top, 9);
    expect(pd.heightAt(4.4, 0)).toBeCloseTo(3 * (1 + T), 9);
    expect(pd.heightAt(5, 0)).toBeCloseTo(2 * (1 + T), 9);
    expect(pd.heightAt(7, 7)).toBeCloseTo(1 + T, 9);
    expect(pd.heightAt(7.6, 0)).toBeNull();
  });
});

describe('the pieces on a stepped base', () => {
  it('a pagoda with a podium has a walk surface, one without has none', () => {
    const lm = pagoda({ w: 6, d: 4 }, 2, { ...kit(), storeyHeight: 3, podium: { levels: 2, rise: 0.4, grow: 1 } });
    expect(lm.heightAt!(3.5, 0)).toBeCloseTo(2 * (0.4 + T), 9); // the top ledge beside the storey wall
    expect(lm.heightAt!(4.5, 0)).toBeCloseTo(0.4 + T, 9);
    expect(lm.heightAt!(0, 3.5)).toBeCloseTo(0.4 + T, 9); // the plan is 4 m deep: the top level ends at z = 3
    expect(lm.heightAt!(5.1, 0)).toBeNull();
    expect(pagoda({ w: 6, d: 4 }, 2, { ...kit(), storeyHeight: 3 }).heightAt).toBeUndefined();
  });
  it('a shikhara with a podium has a walk surface', () => {
    const lm = shikhara({ w: 8 }, 10, { ...kit(), podium: { levels: 3, rise: 0.4 } });
    expect(lm.heightAt!(5, 0)).toBeCloseTo(3 * (0.4 + T), 9);
    expect(lm.heightAt!(8, 0)).toBeCloseTo(0.4 + T, 9);
    expect(lm.heightAt!(8.3, 0)).toBeNull();
  });
  it('a stupa plinth has a walk surface on each of its squares', () => {
    const lm = stupa(6, { ...kit(), domeHeight: 5, harmika: 3, spireHeight: 5, plinth: { halfWidth: 10, levels: 2, rise: 1 } });
    expect(lm.heightAt!(9.5, 0)).toBeCloseTo(1 + T, 9);
    expect(lm.heightAt!(8, 8)).toBeCloseTo(2 * (1 + T), 9); // the second square is 0.83 of the first
    expect(lm.heightAt!(10.2, 0)).toBeNull();
    expect(stupa(6, { ...kit(), domeHeight: 5, harmika: 3, spireHeight: 5 }).heightAt).toBeUndefined();
  });
});

describe('a turned piece', () => {
  it('has its walk surface where its cards and its solid stand', () => {
    // a 6 x 4 m temple on a one-level podium (8 x 6 m), turned a quarter: the 8 m side of the podium now lies north-south
    const recipe = PaperRecipe.parse({ version: 1, kit: 'ensemble', seed: 5, params: { parts: [
      { kit: 'pagoda', at: [20, 0], yawDeg: 90, params: { width: 6, depth: 4, tiers: 1, storeyHeight: 3, podium: { levels: 1, rise: 0.4, grow: 1 } } },
    ] } });
    const hero = buildPaperHero(recipe, { paper });
    expect(hero.heightAt(20, 3.9)).toBeCloseTo(0.4 + T, 9);
    expect(hero.heightAt(20, -3.9)).toBeCloseTo(0.4 + T, 9);
    expect(hero.heightAt(23.9, 0)).toBeNull();
    const zs = hero.solids[0]!.ring.map((q) => q[1]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(6, 6);
    // a quarter turn the other way round is not the same place for a point off both axes
    const skew = PaperRecipe.parse({ version: 1, kit: 'ensemble', seed: 5, params: { parts: [
      { kit: 'plinth', at: [0, 0], yawDeg: 90, params: { steps: 4, width: 2, run: 1, rise: 0.17 } },
    ] } });
    const stair = buildPaperHero(skew, { paper });
    // yaw 90 turns the stair's climb from north (-z) to east (+x): `place` turns the cards so
    expect(stair.heightAt(3.5, 0)).toBeCloseTo(4 * 0.17, 9);
    expect(stair.heightAt(-3.5, 0)).toBeNull();
  });
});

/** A five-tier temple on a five-level podium with one flight up its front, turned 20 degrees: the figures of the Nyatapola recipe. */
const TEMPLE = {
  version: 1, kit: 'ensemble', seed: 7117, site: { kind: 'page' }, params: { parts: [
    { kit: 'pagoda', at: [4.29, -11.74], yawDeg: 20.07, params: { width: 5.2, tiers: 5, storeyHeight: 3.26, taper: 0.84, shrink: 0.92, overhang: 2.6, finial: 3.5, podium: { levels: 5, rise: 1.34, grow: 1.65 } } },
    { kit: 'plinth', at: [0, 0], params: { steps: 33, width: 5.5, run: 0.25, rise: 0.2121, headingDeg: 20.07 } },
  ] },
};
const STEP = 1 / 60;

describe('a stair up a podium', () => {
  const build = () => {
    const hero = buildPaperHero(PaperRecipe.parse(TEMPLE), { paper, footprint: [[-12, -26], [16, -26], [16, 4], [-12, 4]] });
    const world = new WalkWorld();
    world.set('hero', heroWalls(hero.group, hero.solids));
    const ground = (x: number, z: number) => Math.max(0, hero.heightAt(x, z) ?? -Infinity);
    return { hero, walker: new KinematicWalker(world, ground), ground };
  };
  const b = (20.07 * Math.PI) / 180, dx = Math.sin(b), dz = -Math.cos(b);

  it('joins the podium top where its last tread ends', () => {
    const { hero } = build();
    const top = 5 * (1.34 + T);
    expect(hero.heightAt(dx * 8.2, dz * 8.2)).toBeCloseTo(33 * 0.2121, 9); // the top tread
    expect(hero.heightAt(dx * 8.4, dz * 8.4)).toBeCloseTo(top, 9); // the podium lid behind it
    expect(Math.abs(top - 33 * 0.2121)).toBeLessThan(WALKER.step);
  });

  it('takes the walker from the foot of the stair onto the top of the podium: no drop, no point he sticks at', () => {
    const { walker, ground } = build();
    walker.set(-dx * 1.5, WALKER.centre, -dz * 1.5);
    let velY = 0, last = walker.y, stuck = 0, worstDrop = 0, worstStuck = 0;
    // 10.5 m along the stair's line: 1.5 m of paving, 8.25 m of stair, the rest on the podium lid in front of the door
    for (let i = 0; i < Math.round(10.5 / 2.2 / STEP); i++) {
      velY = walker.grounded && velY < 0 ? -0.5 : velY - 9.81 * STEP;
      const moved = walker.move(dx * 2.2 * STEP, velY * STEP, dz * 2.2 * STEP);
      worstDrop = Math.max(worstDrop, last - walker.y); last = walker.y;
      stuck = Math.hypot(moved.x, moved.z) < 1e-6 ? stuck + 1 : 0; worstStuck = Math.max(worstStuck, stuck);
    }
    const feet = walker.y - WALKER.centre;
    expect(worstDrop).toBeLessThan(0.1);
    expect(worstStuck).toBeLessThan(3);
    expect(feet).toBeCloseTo(5 * (1.34 + T), 6);
    expect(feet).toBeCloseTo(ground(walker.x, walker.z), 6);
    expect(Math.hypot(walker.x, walker.z)).toBeGreaterThan(8.9);
    expect(walker.grounded).toBe(true);
  });

  it('lets him down one level at a time when he walks off the side of the top', () => {
    const { walker } = build();
    // on the top lid beside the stair head, then east along the front edge and over the side
    const c = Math.cos(b), s = Math.sin(b);
    walker.set(dx * 8.6, 5 * (1.34 + T) + WALKER.centre, dz * 8.6);
    let velY = 0;
    const heights = new Set<number>();
    for (let i = 0; i < Math.round(9 / 2.2 / STEP); i++) {
      velY = walker.grounded && velY < 0 ? -0.5 : velY - 9.81 * STEP;
      walker.move(c * 2.2 * STEP, velY * STEP, s * 2.2 * STEP);
      if (walker.grounded) heights.add(Math.round((walker.y - WALKER.centre) * 100) / 100);
    }
    expect([...heights].sort((p, q) => q - p).slice(0, 3)).toEqual([7, 5.6, 4.2]);
  });
});
