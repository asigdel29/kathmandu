import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeKey } from './store.ts';
import type { PrintJob } from './jobs.ts';

const prop = (index: number): PrintJob => ({ kind: 'prop', type: 'lamp', index });

describe('the key a print job is kept under', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps nothing without a code name or without IndexedDB (a development server, a test)', () => {
    vi.stubGlobal('indexedDB', {});
    expect(storeKey(prop(1), undefined)).toBeUndefined();
    vi.unstubAllGlobals();
    expect(storeKey(prop(1), 'b1')).toBeUndefined();
  });

  it('names the drawing code and the job, so that new code never reads old pictures', () => {
    vi.stubGlobal('indexedDB', {});
    expect(storeKey(prop(1), 'b1')!.startsWith('b1|')).toBe(true);
    expect(storeKey(prop(1), 'b1')).toContain('|prop:lamp:1|');
    expect(storeKey(prop(1), 'b2')).not.toBe(storeKey(prop(1), 'b1'));
  });

  it('is the same for the same job and differs when anything the job draws differs', () => {
    vi.stubGlobal('indexedDB', {});
    expect(storeKey(prop(1), 'b')).toBe(storeKey(prop(1), 'b'));
    expect(storeKey(prop(2), 'b')).not.toBe(storeKey(prop(1), 'b'));
    const hero = (h: number): PrintJob => ({ kind: 'hero', slug: 's', recipe: {} as never, tiles: [{ heights: new Float32Array([1, 2, h]) } as never] });
    expect(storeKey(hero(3), 'b')).toBe(storeKey(hero(3), 'b'));
    expect(storeKey(hero(4), 'b')).not.toBe(storeKey(hero(3), 'b')); // the terrain a hero stands on is part of the job
  });
});

describe('reading a kept job', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('answers only once its transaction is closed, so that the draw that follows a miss holds no lock', async () => {
    vi.resetModules();
    const get: { result?: undefined; onsuccess?: () => void } = {};
    const tx: { oncomplete?: () => void; objectStore: () => unknown } = { objectStore: () => ({ get: () => { queueMicrotask(() => get.onsuccess!()); return get; } }) };
    const open: { result: unknown; onsuccess?: () => void } = { result: { transaction: () => tx } };
    vi.stubGlobal('indexedDB', { open: () => { queueMicrotask(() => open.onsuccess!()); return open; } });
    const { loadJob } = await import('./store.ts');
    let answered = false;
    const asked = loadJob('k').then(() => { answered = true; });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(answered).toBe(false);
    tx.oncomplete!();
    await asked;
    expect(answered).toBe(true);
  });
});

describe('keeping a job', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('clears what other code drew and what the same job drew from other inputs, and keeps the rest', async () => {
    vi.resetModules();
    type Range = (k: string) => boolean;
    const kept = new Map<string, unknown>(['old.js|w1|prop:lamp:1|a', 'new.js|w1|prop:lamp:1|a', 'new.js|w1|prop:lamp:10|a', 'new.js|w1|roofs:0|a'].map((k) => [k, {}]));
    const drop = (r: Range) => { for (const k of [...kept.keys()]) if (r(k)) kept.delete(k); };
    const tx: { oncomplete?: () => void; objectStore: () => unknown } = { objectStore: () => ({ delete: drop, put: (v: unknown, k: string) => { kept.set(k, v); queueMicrotask(() => tx.oncomplete!()); } }) };
    const open: { result: unknown; onsuccess?: () => void } = { result: { transaction: () => tx } };
    vi.stubGlobal('indexedDB', { open: () => { queueMicrotask(() => open.onsuccess!()); return open; } });
    vi.stubGlobal('IDBKeyRange', {
      upperBound: (u: string): Range => (k) => k < u,
      lowerBound: (l: string): Range => (k) => k > l,
      bound: (l: string, u: string): Range => (k) => k >= l && k <= u,
    });
    const { saveJob } = await import('./store.ts');
    expect(await saveJob('new.js|w1|prop:lamp:1|b', [], [])).toBe(true);
    expect([...kept.keys()].sort()).toEqual(['new.js|w1|prop:lamp:10|a', 'new.js|w1|prop:lamp:1|b', 'new.js|w1|roofs:0|a']);
  });
});
