import { afterEach, describe, expect, it, vi } from 'vitest';
import { Manifest } from '@ktm/schema';
import { packManifest } from '@ktm/schema/manifest-compact';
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
  /** A world host: `answer` gets the file's name and the count of requests for that name. */
  const stub = (answer: (name: string, n: number) => Response) => {
    vi.useFakeTimers();
    const seen: Record<string, number> = {};
    const f = vi.fn(async (url: string) => { const name = url.slice(url.lastIndexOf('/') + 1); return answer(name, (seen[name] = (seen[name] ?? 0) + 1)); });
    vi.stubGlobal('fetch', f);
    return f;
  };
  const asked = (f: ReturnType<typeof stub>) => f.mock.calls.map(([url]) => url.slice(url.lastIndexOf('/') + 1));
  const full = () => new Response(JSON.stringify(raw()));
  const compact = () => new Response(JSON.stringify(packManifest(Manifest.parse({ ...raw(), heroes: {} }), 'a'.repeat(64))));
  const missing = () => new Response('', { status: 404 });
  const refused = () => { throw new TypeError('access control checks'); };

  it('reads the compact manifest and asks for nothing else', async () => {
    const f = stub((name) => (name === 'manifest.v2.json' ? compact() : full()));
    const m = loadManifest('https://w.test/');
    await vi.runAllTimersAsync();
    expect((await m).tiles).toEqual(raw().tiles);
    expect(asked(f)).toEqual(['manifest.v2.json']);
  });

  it('reads manifest.json when the compact file is not there, or is not one', async () => {
    for (const bad of [missing, () => new Response('<!doctype html>'), full, () => new Response('{"version":2}'), () => new Response('', { status: 403 })]) {
      const f = stub((name) => (name === 'manifest.v2.json' ? bad() : full()));
      expect(await load()).toBe(raw().baseUrl);
      expect(asked(f)).toEqual(['manifest.v2.json', 'manifest.json']);
    }
  });

  it('reads manifest.json when the compact file never comes', async () => {
    const f = stub((name) => (name === 'manifest.v2.json' ? refused() : full()));
    expect(await load()).toBe(raw().baseUrl);
    expect(asked(f)).toEqual([...Array<string>(TRIES).fill('manifest.v2.json'), 'manifest.json']);
  });

  it('asks again, and reads the manifest when the third try works', async () => {
    const f = stub((name, n) => (name === 'manifest.v2.json' ? missing() : n < 3 ? refused() : full()));
    expect(await load()).toBe(raw().baseUrl);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it('asks again when the answer that index.html asked for was refused', async () => {
    const f = stub(compact);
    const early = Promise.reject(new TypeError('access control checks'));
    early.catch(() => undefined);
    vi.stubGlobal('__ktmManifest', { base: 'https://w.test/', p: early, cut: new AbortController() });
    expect(await load()).toBe(raw().baseUrl);
    expect(asked(f)).toEqual(['manifest.v2.json']);
  });

  it('cuts the answer that index.html asked for when it stays silent, and asks again', async () => {
    const f = stub(compact);
    const cut = new AbortController();
    const early = new Promise<Response>((_, no) => { cut.signal.addEventListener('abort', () => { no(new DOMException('cut', 'AbortError')); }); });
    vi.stubGlobal('__ktmManifest', { base: 'https://w.test/', p: early, cut });
    expect(await load()).toBe(raw().baseUrl);
    expect(cut.signal.aborted).toBe(true);
    expect(asked(f)).toEqual(['manifest.v2.json']);
  });

  it('fails as before when no manifest ever comes, and at once on a 404', async () => {
    let f = stub(refused);
    expect(await load()).toContain('manifest.json');
    expect(f).toHaveBeenCalledTimes(2 * TRIES);
    f = stub(missing);
    expect(await load()).toContain('HTTP 404');
    expect(f).toHaveBeenCalledTimes(2);
  });
});
