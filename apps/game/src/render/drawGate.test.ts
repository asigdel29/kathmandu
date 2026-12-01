import { expect, it } from 'vitest';
import { DrawGate, SETTLE_MS, UI_TICK_MS } from './drawGate.ts';

const running = { hidden: false, held: false };
const held = { hidden: false, held: true };

it('draws every frame while the world runs', () => {
  const g = new DrawGate();
  for (let t = 0; t < 2000; t += 16) expect(g.shouldDraw(t, running)).toBe(true);
});

it('draws for the settling time after the world is held, then stops', () => {
  const g = new DrawGate();
  g.shouldDraw(1000, running);
  expect(g.shouldDraw(1016, held)).toBe(true);
  expect(g.shouldDraw(1016 + SETTLE_MS - 1, held)).toBe(true);
  expect(g.shouldDraw(1016 + SETTLE_MS, held)).toBe(false);
  for (let t = 1016 + SETTLE_MS; t < 1016 + SETTLE_MS + 5000; t += 16) expect(g.shouldDraw(t, held)).toBe(false);
});

it('settles again each time the world is held anew', () => {
  const g = new DrawGate();
  g.shouldDraw(0, held);
  expect(g.shouldDraw(SETTLE_MS + 100, held)).toBe(false);
  g.shouldDraw(SETTLE_MS + 200, running);
  expect(g.shouldDraw(SETTLE_MS + 216, held)).toBe(true);
  expect(g.shouldDraw(2 * SETTLE_MS + 216, held)).toBe(false);
});

it('never draws in a hidden tab, whatever else is going on', () => {
  const g = new DrawGate();
  expect(g.shouldDraw(0, { hidden: true, held: false })).toBe(false);
  g.poke(10);
  expect(g.shouldDraw(20, { hidden: true, held: true })).toBe(false);
  expect(g.shouldDraw(30, running)).toBe(true);
});

it('a poke draws again for a short while on a settled screen', () => {
  const g = new DrawGate();
  g.shouldDraw(0, held);
  const t = SETTLE_MS + 500;
  expect(g.shouldDraw(t, held)).toBe(false);
  g.poke(t, 300);
  expect(g.shouldDraw(t + 100, held)).toBe(true);
  expect(g.shouldDraw(t + 300, held)).toBe(false);
});

it('a poke never shortens a longer settle', () => {
  const g = new DrawGate();
  g.shouldDraw(0, held);
  g.poke(10, 5);
  expect(g.shouldDraw(SETTLE_MS - 1, held)).toBe(true);
});

it('keeps the interface ticking: at once after input, else a few times a second', () => {
  const g = new DrawGate();
  expect(g.uiDue(0)).toBe(true);
  expect(g.uiDue(10)).toBe(false);
  g.activity();
  expect(g.uiDue(20)).toBe(true);
  expect(g.uiDue(30)).toBe(false);
  expect(g.uiDue(20 + UI_TICK_MS - 1)).toBe(false);
  expect(g.uiDue(20 + UI_TICK_MS)).toBe(true);
});
