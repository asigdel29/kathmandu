import { afterEach, describe, expect, it, vi } from 'vitest';
import { Manifest } from '@ktm/schema';
import { loadManifest, readManifest } from './manifest.ts';
import { TRIES } from './tileFetch.ts';

const SHA = 'a'.repeat(64);
const raw = () => ({
  version: 1, generatedAt: '2026-11-26T12:00:00Z', tileSize: 800, baseUrl: 'https://example.com/world/',
  grid: { cols: 45, rows: 34, xMin: -17753.85, zMax: 13297.75 },
  tiles: { x14_y17: { hash: SHA, kind: 'content', zone: 'old-core', buildings: 1200, lod1: 'b'.repeat(64) }, x14_y18: { hash: SHA, kind: 'terrain', zone: 'hills', buildings: 0 } },
  heroes: {
    stupa: { tile: 'x14_y17', url: 'https://example.com/heroes/stupa/a/model.glb', sha256: SHA, lat: 27.7043, lon: 85.307 },
    temple: { tile: 'x14_y18', lat: 27.7, lon: 85.3, rotationDeg: 30, scale: 2, legacy: false, footprint: [[0, 0], [1, 0], [1, 1]], paper: { kit: 'pagoda' } },
  },
});

describe('readManifest', () => {
  it('reads what the schema reads, with the same defaults, for a manifest the pipeline wrote', () => {
    const { temple: _paper, ...legacyOnly } = raw().heroes;
    const m = { ...raw(), heroes: legacyOnly };
    expect(readManifest(structuredClone(m))).toEqual(Manifest.parse(m));
  });

  it('fills the hero defaults (a paper hero keeps its recipe as written: the recipe takes its own defaults where it is built)', () => {
    const m = readManifest(raw());
    expect(m.heroes.stupa).toMatchObject({ rotationDeg: 0, scale: 1, legacy: false });
    expect(m.heroes.temple).toMatchObject({ rotationDeg: 30, scale: 2, paper: { kit: 'pagoda' } });
  });

  it('refuses a file that is not a manifest', () => {
    for (const bad of [null, 3, {}, { ...raw(), version: 2 }, { ...raw(), tileSize: 400 }, { ...raw(), grid: { cols: 1 } }, { ...raw(), tiles: undefined }, { ...raw(), heroes: undefined }]) {
      expect(() => readManifest(bad)).toThrow(/manifest/);
    }
  });
});

describe('loadManifest', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const load = async () => {
    const r = loadManifest('https://w.test/').then((m) => m.baseUrl, (e: unknown) => String(e));
    await vi.runAllTimersAsync();
    return r;
  };
  const stub = (answer: (n: number) => Response) => {
    vi.useFakeTimers();
    let n = 0;
    const f = vi.fn(async () => answer(++n));
    vi.stubGlobal('fetch', f);
    return f;
  };
  const refused = () => { throw new TypeError('access control checks'); };

  it('asks again, and reads the manifest when the third try works', async () => {
    const f = stub((n) => (n < 3 ? refused() : new Response(JSON.stringify(raw()))));
    expect(await load()).toBe(raw().baseUrl);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('asks again when the answer that index.html asked for was refused', async () => {
    const f = stub(() => new Response(JSON.stringify(raw())));
    const early = Promise.reject(new TypeError('access control checks'));
    early.catch(() => undefined);
    vi.stubGlobal('__ktmManifest', { base: 'https://w.test/', p: early, cut: new AbortController() });
    expect(await load()).toBe(raw().baseUrl);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('cuts the answer that index.html asked for when it stays silent, and asks again', async () => {
    const f = stub(() => new Response(JSON.stringify(raw())));
    const cut = new AbortController();
    const early = new Promise<Response>((_, no) => { cut.signal.addEventListener('abort', () => { no(new DOMException('cut', 'AbortError')); }); });
    vi.stubGlobal('__ktmManifest', { base: 'https://w.test/', p: early, cut });
    expect(await load()).toBe(raw().baseUrl);
    expect(cut.signal.aborted).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('fails as before when it never comes, and at once on a 404', async () => {
    let f = stub(refused);
    expect(await load()).toContain('manifest.json');
    expect(f).toHaveBeenCalledTimes(TRIES);
    f = stub(() => new Response('', { status: 404 }));
    expect(await load()).toContain('HTTP 404');
    expect(f).toHaveBeenCalledTimes(1);
  });
});
