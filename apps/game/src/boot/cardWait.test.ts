/** The loading card's limit: the time since the first frame, and the code that must be in first. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_MS, LANDMARKS_MS, VIEW_MS, cardLimit, firstView } from './cardWait.ts';

describe('the limit of the loading card', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('is reached CARD_MS after the first frame, not CARD_MS after it is asked for', async () => {
    await vi.advanceTimersByTimeAsync(5000);
    const limit = cardLimit(performance.now() - 2000, Promise.resolve());
    await vi.advanceTimersByTimeAsync(CARD_MS - 2001);
    expect(limit.over()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(limit.over()).toBe(true);
  });

  it('waits for the code it needs, however late', async () => {
    let arrive!: () => void;
    const limit = cardLimit(performance.now(), new Promise<void>((r) => { arrive = r; }));
    await vi.advanceTimersByTimeAsync(CARD_MS * 3);
    expect(limit.over()).toBe(false);
    arrive();
    await limit.reached;
    expect(limit.over()).toBe(true);
  });

  /** A wait and the hand that ends it. */
  const held = () => { let done!: () => void; const wait = new Promise<void>((r) => { done = r; }); return { wait, done }; };
  /** `main.ts` gives up with a warning; here the limit is silent. */
  const within = (wait: Promise<unknown>, ms: number) => Promise.race([wait, new Promise((r) => setTimeout(r, ms))]);
  const start = (tiles: Promise<unknown>, landmarks: () => Promise<unknown>) => {
    const view = firstView(tiles, landmarks, within);
    return cardLimit(performance.now(), Promise.all([view.tiles, view.landmarks]));
  };

  it('does not open before the tiles of the first view, whose own limit it does not cut', async () => {
    const tiles = held();
    const limit = start(tiles.wait, () => Promise.resolve());
    await vi.advanceTimersByTimeAsync(VIEW_MS - 1);
    expect(limit.over()).toBe(false);
    tiles.done();
    await vi.advanceTimersByTimeAsync(0);
    expect(limit.over()).toBe(true);
  });

  it('does not open before the landmarks, which are asked for and timed from when their ground is in', async () => {
    const tiles = held(), landmarks = vi.fn(() => new Promise<void>(() => {}));
    const limit = start(tiles.wait, landmarks);
    await vi.advanceTimersByTimeAsync(CARD_MS * 2);
    expect(landmarks).not.toHaveBeenCalled();
    tiles.done();
    await vi.advanceTimersByTimeAsync(LANDMARKS_MS - 1);
    expect(limit.over()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(limit.over()).toBe(true);
  });

  it('is never held past VIEW_MS, however the two limits add up', async () => {
    const tiles = held();
    const limit = start(tiles.wait, () => new Promise<void>(() => {}));
    await vi.advanceTimersByTimeAsync(VIEW_MS - 1000);
    tiles.done();
    await vi.advanceTimersByTimeAsync(1000);
    expect(limit.over()).toBe(true);
  });
});
