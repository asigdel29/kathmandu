// Tests for input retries and the minimal neighbour data the tile check needs.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RETRY_WAITS_MS, fetchFeatures, fetchSignage, fetchTerrain, politeFetch } from './fetch-inputs.ts';
import { flatHeight } from '../tilekit/fixture.ts';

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

it('rejects impossible tile indices before any request or cache write', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tilekit-fetch-'));
  const get = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }));
  try {
    for (const read of [fetchFeatures, fetchTerrain, fetchSignage]) {
      await expect(read('x45_y00', 'https://world.test/', dir)).rejects.toThrow(/outside grid/);
    }
    expect(get).not.toHaveBeenCalled();
  } finally {
    get.mockRestore();
  }
});

it('fetches the terrain only once without the optional activity files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tilekit-fetch-'));
  const get = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(flatHeight().buffer as ArrayBuffer));
  try {
    expect(await fetchTerrain('x10_y10', 'https://world.test/', dir)).toBe('fetched');
    expect(await fetchTerrain('x10_y10', 'https://world.test/', dir)).toBe('present');
    expect(get.mock.calls).toEqual([['https://world.test/data/v1/terrain/x10_y10.f32']]);
    expect(readFileSync(join(dir, 'terrain/x10_y10.f32')).byteLength).toBe(flatHeight().byteLength);
    expect(existsSync(join(dir, 'transit'))).toBe(false);
  } finally {
    get.mockRestore();
  }
});
