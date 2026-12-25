// `once` keeps a result, and forgets a failure.
import { describe, expect, it } from 'vitest';
import { once } from './once.ts';

describe('once', () => {
  it('asks again after a failure, and keeps the first success', async () => {
    let calls = 0;
    const load = once(async () => { if (++calls === 1) throw new Error('no network'); return calls; });
    await expect(load()).rejects.toThrow('no network');
    expect(await load()).toBe(2);
    expect(await load()).toBe(2);
  });
});
