/** The loading card's limit: the time since the first frame, and the code that must be in first. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_MS, cardLimit } from './cardWait.ts';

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
});
