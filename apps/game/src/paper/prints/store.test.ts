import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeKey } from './store.ts';
import type { PrintJob } from './jobs.ts';

const prop = (index: number): PrintJob => ({ kind: 'prop', type: 'lamp', index });

describe('the key a print job is kept under', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps nothing without a build id or without IndexedDB (a development server, a test)', () => {
    vi.stubGlobal('indexedDB', {});
    expect(storeKey(prop(1), undefined)).toBeUndefined();
    vi.unstubAllGlobals();
    expect(storeKey(prop(1), 'b1')).toBeUndefined();
  });

  it('names the build, so that a new build never reads an old build\'s pictures', () => {
    vi.stubGlobal('indexedDB', {});
    expect(storeKey(prop(1), 'b1')!.startsWith('b1|')).toBe(true);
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
