import { beforeAll, expect, it, vi } from 'vitest';
import { installCanvas } from '../buildings/testing.ts';
import { printCard, type PrintResult } from '../lib/paperkit-2d.js';
import { replayPrints } from './replay.ts';
import { printInSlices } from './slices.ts';

beforeAll(installCanvas);

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
const bytes = (c: AnyCanvas): Uint8ClampedArray => (c.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, c.width, c.height).data;

/** A build of three cards (one of them lit), each painted with a few layers. */
function build(paints: { n: number }): PrintResult[] {
  const out: PrintResult[] = [];
  for (let i = 0; i < 3; i++) {
    out.push(printCard([[0, 0], [2 + i, 0], [2 + i, 1.5], [0, 1.5]], {
      pxPerUnit: 60, seed: 7 + i,
      paint: (P) => {
        paints.n++;
        P.fill('#c9b28f');
        P.layer([[0.3, 0.3], [1.4, 0.3], [1.4, 1.1], [0.3, 1.1]], '#7a3b22', { rim: 0.3 });
        if (i === 1) P.glow((g: CanvasRenderingContext2D) => g.fillRect(0.5, 0.5, 0.4, 0.3));
        P.felt(0.2);
      },
    }));
  }
  return out;
}

it('prints a build a card per slice ahead of it, and the build then draws nothing', async () => {
  const paints = { n: 0 };
  const pace = vi.fn(() => Promise.resolve());
  const records = await printInSlices(() => { build(paints); }, pace, 0);
  expect(paints.n).toBe(3); // each card painted once, however many runs asked for it
  expect(pace).toHaveBeenCalledTimes(2); // a slice of its own for every card: three tasks
  const { result, stats } = replayPrints(records, () => build(paints));
  expect(stats).toEqual({ hit: 3, miss: 0 });
  expect(paints.n).toBe(3);
  // the very cards a build on the spot prints
  const direct = build({ n: 0 });
  result.forEach((r, i) => {
    expect(bytes(r.canvas)).toEqual(bytes(direct[i]!.canvas));
    expect(r.glow ? bytes(r.glow) : null).toEqual(direct[i]!.glow ? bytes(direct[i]!.glow!) : null);
    expect(r.mean).toBe(direct[i]!.mean);
    expect(r.box).toEqual(direct[i]!.box);
  });
});

it('paints a card from the cards before it, as a build on the spot does', async () => {
  // the second card is painted in the first one's mean colour (as a card's back is): it must see the real first card
  const twoCards = (): PrintResult[] => {
    const a = printCard([[0, 0], [2, 0], [2, 1], [0, 1]], { pxPerUnit: 40, paint: (P) => { P.fill('#7a3b22'); P.layer([[0.2, 0.2], [1, 0.2], [1, 0.8], [0.2, 0.8]], '#3f7db3'); } });
    const b = printCard([[0, 0], [1, 0], [1, 1], [0, 1]], { pxPerUnit: 40, seed: 3, paint: (P) => { P.fill(a.mean); } });
    return [a, b];
  };
  const records = await printInSlices(() => { twoCards(); }, () => Promise.resolve(), 0);
  const { result } = replayPrints(records, twoCards);
  const direct = twoCards();
  expect(bytes(result[1]!.canvas)).toEqual(bytes(direct[1]!.canvas));
});

it('puts small cards in one slice until the slice is used up', async () => {
  const pace = vi.fn(() => Promise.resolve());
  await printInSlices(() => { build({ n: 0 }); }, pace, 60_000);
  expect(pace).not.toHaveBeenCalled();
});
