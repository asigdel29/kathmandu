/**
 * The guard for Safari: a landmark is hundreds of cards, and in WebKit a canvas is drawn in another process, so a card that is
 * read back (or kept in main memory to be read) stops the page for tens of milliseconds. No card of a landmark build may be.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import boudhanath from '../../../../../world/heroes/boudhanath/paper.json';
import { PaperRecipe } from '@ktm/schema';
import { setPrintHook } from '../lib/paperkit-2d.js';
import { printedCanvas, replayPrints, type PrintRecord } from '../prints/replay.ts';
import { buildPaperHero } from './index.ts';
import { fakePaper } from './testkit.ts';
import type { PaperTextures } from '../lib/paperkit-3d.js';

const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0 Mobile/15E148 Safari/604.1';
const IPHONE_APP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPHONE_AS_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Chrome/150.0 Mobile Safari/604.1';
const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0 Safari/537.36';

/** What was asked of each canvas the build made. */
interface Use { reads: number; inMemory: boolean }

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });
afterEach(() => { vi.unstubAllGlobals(); setPrintHook(null); });

/** Build one landmark under a browser's name; the uses of the canvases its cards are printed on. */
function cardsOfBuild(userAgent: string): Use[] {
  const uses = new Map<object, Use>();
  const base = (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document;
  vi.stubGlobal('navigator', { userAgent });
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      const canvas = base.createElement(tag), context = canvas.getContext('2d')!, use: Use = { reads: 0, inMemory: false };
      uses.set(canvas, use);
      const counted = new Proxy(context, {
        get: (t, k) => (k === 'getImageData' ? (...a: Parameters<CanvasRenderingContext2D['getImageData']>) => { use.reads++; return t.getImageData(...a); } : Reflect.get(t, k)),
        set: (t, k, v) => Reflect.set(t, k, v),
      });
      canvas.getContext = ((_: string, o?: CanvasRenderingContext2DSettings) => { if (o?.willReadFrequently) use.inMemory = true; return counted; }) as HTMLCanvasElement['getContext'];
      return canvas;
    },
  });
  const cards: Use[] = [];
  setPrintHook((pts, opts, draw) => { const r = draw(pts, opts); cards.push(uses.get(r.canvas)!); return r; });
  buildPaperHero(PaperRecipe.parse(boudhanath), { paper, heightAt: () => 0 });
  return cards;
}

describe('a landmark build and the GPU', () => {
  it.each([['Safari', SAFARI], ['Chrome on an iPhone', IPHONE_CHROME], ['a view inside an iPhone app', IPHONE_APP], ['an iPhone browser that calls itself Chrome', IPHONE_AS_CHROME]])('reads no card back in %s', (_, userAgent) => {
    const cards = cardsOfBuild(userAgent);
    expect(cards.length).toBeGreaterThan(100);
    expect(cards.filter((c) => c.reads > 0 || c.inMemory)).toEqual([]);
  });

  it('counts the reads it guards against: elsewhere each card is kept in memory and read for its tooth', () => {
    const cards = cardsOfBuild(CHROME);
    expect(cards.every((c) => c.reads > 0 && c.inMemory)).toBe(true);
  });
});

describe('the replay of a worker’s cards and the GPU', () => {
  /** Put one recorded picture on a canvas under a browser's name; whether that canvas was asked to stay in main memory. */
  const keptInMemory = (userAgent: string): boolean => {
    vi.stubGlobal('navigator', { userAgent });
    let inMemory = false;
    const make = () => ({ getContext: (_: string, o?: CanvasRenderingContext2DSettings) => { inMemory = !!o?.willReadFrequently; return { drawImage: () => {} }; } }) as unknown as HTMLCanvasElement;
    const record = { sig: 'canvas:k:1x1', image: { width: 1, height: 1, close: () => {} } as ImageBitmap, glow: null } as unknown as PrintRecord;
    replayPrints([record], () => printedCanvas('k', 1, 1, () => {}), make);
    return inMemory;
  };

  it('keeps no replayed card in memory in Safari', () => { expect(keptInMemory(SAFARI)).toBe(false); });
  it('keeps them elsewhere, where they are read back', () => { expect(keptInMemory(CHROME)).toBe(true); });
});
