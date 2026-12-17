// Tests for the retry of `fetch-inputs` on HTTP 429.
import { describe, expect, it, vi } from 'vitest';
import { RETRY_WAITS_MS, politeFetch } from './fetch-inputs.ts';

/** A fetch that answers with the given statuses in order, and a sleep that records its waits. */
function deps(statuses: number[]): { fetch(url: string): Promise<Response>; sleep(ms: number): Promise<void>; waits: number[]; calls: number } {
  const state = { waits: [] as number[], calls: 0 };
  return Object.assign(state, {
    fetch: async (): Promise<Response> => new Response('', { status: statuses[state.calls++] ?? 200 }),
    sleep: async (ms: number): Promise<void> => { state.waits.push(ms); },
  });
}

describe('politeFetch', () => {
  it('returns the first answer when it is not 429', async () => {
    const d = deps([404]);
    expect((await politeFetch('https://world.test/a', d)).status).toBe(404);
    expect(d.waits).toEqual([]);
  });
  it('waits 20 s then 40 s on 429 and returns the answer that follows', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = deps([429, 429, 200]);
    expect((await politeFetch('https://world.test/a', d)).status).toBe(200);
    expect(d.waits).toEqual([20_000, 40_000]);
    expect(RETRY_WAITS_MS).toEqual([20_000, 40_000]);
    log.mockRestore();
  });
  it('gives the 429 back after the third request', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = deps([429, 429, 429, 200]);
    expect((await politeFetch('https://world.test/a', d)).status).toBe(429);
    expect(d.calls).toBe(3);
    log.mockRestore();
  });
});
