import { expect, it } from 'vitest';
import { PAD_X_M, PAD_Y_M, EM_MIN_M, MIN_STEM_FRACTION, layoutBoardText, linesOf, stemFraction, truncateToFit, type Measure } from './boardText.ts';
import { TAG_FADE_M, TAG_HIDE_ABOVE_M, TAG_SHOW_FROM_M, discYaw, placeAlong, tagOpacity, type ScreenPt } from './behaviour.ts';
import { fitAtlas, packRows, type Rect } from './shelf.ts';

// ---- the atlas packer --------------------------------------------------------------------------------------------

const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

it('packs every rectangle inside the atlas, none touching another, with the gutter kept between neighbours', () => {
  const sizes = Array.from({ length: 120 }, (_, i) => ({ w: 40 + ((i * 37) % 160), h: 18 + ((i * 11) % 50) }));
  const p = fitAtlas(sizes, { gutter: 2 })!;
  expect(p).toBeDefined();
  expect(p.rects).toHaveLength(sizes.length);
  p.rects.forEach((r, i) => {
    expect([r.w, r.h]).toEqual([sizes[i]!.w, sizes[i]!.h]); // same order, same sizes
    expect(r.x).toBeGreaterThanOrEqual(2);
    expect(r.y).toBeGreaterThanOrEqual(2);
    expect(r.x + r.w + 2).toBeLessThanOrEqual(p.width);
    expect(r.y + r.h + 2).toBeLessThanOrEqual(p.height);
  });
  for (let i = 0; i < p.rects.length; i++) {
    for (let j = i + 1; j < p.rects.length; j++) {
      const a = p.rects[i]!, b = p.rects[j]!;
      // grown by the gutter, still apart: mip levels never mix two boards' letters
      expect(overlap({ x: a.x - 2, y: a.y - 2, w: a.w + 4, h: a.h + 4 }, b)).toBe(false);
    }
  }
});

it('picks power-of-two sides, packs the same input the same way, and says so when nothing fits', () => {
  const sizes = Array.from({ length: 30 }, (_, i) => ({ w: 100 + i, h: 30 }));
  const a = fitAtlas(sizes)!, b = fitAtlas(sizes)!;
  expect(a).toEqual(b);
  for (const side of [a.width, a.height]) expect(side & (side - 1)).toBe(0);
  expect(fitAtlas([{ w: 5000, h: 10 }], { maxSide: 4096 })).toBeUndefined();
  expect(fitAtlas([{ w: 600, h: 600 }, { w: 600, h: 600 }], { maxSide: 512 })).toBeUndefined(); // too much for the side: the caller lowers its density
  expect(fitAtlas([])!.rects).toEqual([]);
  expect(packRows([{ w: 90, h: 10 }], 64, 2)).toBeUndefined(); // wider than the row
});

// ---- the printed words -------------------------------------------------------------------------------------------

// A fixed-pitch stand-in for the canvas: 0.6 em per character.
const measure: Measure = (text, emM) => [...text].length * 0.6 * emM;

it('prints the Devanagari name above the Latin one and keeps every line inside the board', () => {
  const lines = linesOf({ name: 'Himalayan Java Coffee', nameNe: 'हिमालयन जाभा कफी' });
  expect(lines.map((l) => l.script)).toEqual(['dev', 'latin']);
  const board = { w: 4.2, h: 1.0 };
  const placed = layoutBoardText(board, lines, measure);
  expect(placed).toHaveLength(2);
  for (const l of placed) {
    expect(measure(l.text, l.emM, l.script)).toBeLessThanOrEqual(board.w - 2 * PAD_X_M + 1e-9);
    expect(l.cy).toBeGreaterThan(PAD_Y_M);
    expect(l.cy).toBeLessThan(board.h - PAD_Y_M);
  }
  expect(placed[0]!.cy).toBeLessThan(placed[1]!.cy);
});

it('never prints a letter thinner than the spec minimum: long names are cut with an ellipsis, not shrunk', () => {
  const board = { w: 1.7, h: 0.66 };
  const [line] = layoutBoardText(board, linesOf({ name: 'The Very Long Name Of A Little Corner Shop' }), measure);
  expect(line!.emM).toBeGreaterThanOrEqual(EM_MIN_M - 1e-9);
  expect(stemFraction(line!.emM, board.h)).toBeGreaterThanOrEqual(MIN_STEM_FRACTION);
  expect(line!.text.endsWith('\u2026')).toBe(true);
  expect(measure(line!.text, line!.emM, 'latin')).toBeLessThanOrEqual(board.w - 2 * PAD_X_M + 1e-9);
  expect(truncateToFit('abcdefghij', 0.3, 'latin', 0.1, measure)).toBe('a\u2026'); // at least one character stays
  expect(layoutBoardText(board, linesOf({}), measure)).toEqual([]);
});

// ---- tags, discs, road names -------------------------------------------------------------------------------------

it('fades tags in only when the camera is high enough, and out again when it is far above', () => {
  expect(tagOpacity(TAG_SHOW_FROM_M - 1, 'tole')).toBe(0);
  expect(tagOpacity(TAG_SHOW_FROM_M + TAG_FADE_M * 2, 'tole')).toBe(1);
  expect(tagOpacity(TAG_HIDE_ABOVE_M + TAG_FADE_M * 2, 'tole')).toBe(0);
  const mid = tagOpacity(TAG_SHOW_FROM_M + TAG_FADE_M / 2, 'tole');
  expect(mid).toBeGreaterThan(0);
  expect(mid).toBeLessThan(1);
});

it('turns a stop disc away from the lens edge on, but leaves a face-on disc where the road put it', () => {
  expect(discYaw(0.2, 0.3)).toBeCloseTo(0.2);
  const edgeOn = discYaw(0, Math.PI / 2 + 0.05, 1.0);
  // the result is within the limit of face-on (either face), never edge-on
  const off = Math.abs(Math.atan2(Math.sin(Math.PI / 2 + 0.05 - edgeOn), Math.cos(Math.PI / 2 + 0.05 - edgeOn)));
  expect(off).toBeLessThanOrEqual(1.0 + 1e-9);
});

it('puts a road name along the longest run of the road on screen, upright, and drops it when the run is too short', () => {
  const view = { w: 1000, h: 600, margin: 20 };
  const road: ScreenPt[] = [0, 1, 2, 3, 4].map((i) => ({ x: 100 + i * 200, y: 300 + i * 20, ok: true }));
  const a = placeAlong(road, 200, view)!;
  expect(a).toBeDefined();
  expect(a.angle).toBeGreaterThan(-90);
  expect(a.angle).toBeLessThanOrEqual(90);
  expect(a.x).toBeGreaterThan(100);
  expect(a.x).toBeLessThan(900);
  // right-to-left road: the angle is flipped upright, not upside down
  const back = placeAlong([...road].reverse(), 200, view)!;
  expect(Math.abs(back.angle - a.angle)).toBeLessThan(1e-6);
  expect(placeAlong(road, 2000, view)).toBeUndefined();
  expect(placeAlong(road.map((p) => ({ ...p, ok: false })), 100, view)).toBeUndefined();
});
