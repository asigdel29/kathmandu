import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { HEIGHTMAP_N } from '@ktm/geo';
import type { Manifest } from '@ktm/schema';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures } from '../paper/lib/paperkit-3d.js';
import { MAX_OPEN, STALL_MS, TRIES, tileFile } from './tileFetch.ts';
import { stagePace, TileLoader } from './TileLoader.ts';

const URL_ = 'https://world.test/tiles/x14_y17/h/meta.json';
const text = (r: Response) => r.text();
/** Each request gets the next answer: a status, or 0 for a network error (what a browser shows for a refusal with no CORS header). */
function answers(...list: number[]) {
  const fetch = vi.fn(async () => {
    const s = list.shift() ?? 200;
    if (s === 0) throw new TypeError('Load failed');
    return new Response(s === 200 ? 'body' : null, { status: s });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('tileFile', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  /** The outcome of a request once every wait has passed. */
  const run = async <T>(p: Promise<T>) => { const out = p.then((value) => ({ value }), (error: Error) => ({ error })); await vi.runAllTimersAsync(); return out; };

  it('asks again after a network error, a 429 and a 503', async () => {
    const fetch = answers(0, 429, 503);
    expect(await run(tileFile(URL_, text))).toEqual({ value: 'body' });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('takes a 404 as an answer', async () => {
    const fetch = answers(404);
    expect(await run(tileFile(URL_, text))).toEqual({ value: undefined });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('asks again when the body is cut', async () => {
    const fetch = answers();
    let reads = 0;
    expect(await run(tileFile(URL_, async (r) => { if (reads++ === 0) throw new TypeError('cut'); return r.text(); }))).toEqual({ value: 'body' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('gives up after the last try, and at once on a 403', async () => {
    let fetch = answers(...Array<number>(TRIES).fill(429));
    expect(await run(tileFile(URL_, text))).toEqual({ error: new Error('meta.json: 429') });
    expect(fetch).toHaveBeenCalledTimes(TRIES);
    fetch = answers(403);
    expect(await run(tileFile(URL_, text))).toEqual({ error: new Error('meta.json: 403') });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('stops when the file is no longer needed', async () => {
    const fetch = answers(429, 429);
    let asked = 0;
    expect(await run(tileFile(URL_, text, { wanted: () => asked++ === 0 }))).toHaveProperty('error');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('holds the requests past the limit until one ends, the urgent ones first and in their order', async () => {
    const sent: string[] = [], release: (() => void)[] = [];
    vi.stubGlobal('fetch', (url: string) => new Promise<Response>((r) => { sent.push(url); release.push(() => r(new Response('body'))); }));
    const all = Array.from({ length: MAX_OPEN + 1 }, (_, i) => tileFile(`u/${i}`, text));
    for (const u of ['u/a', 'u/b', 'u/c']) all.push(tileFile(u, text, { init: { priority: 'high' } }));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(MAX_OPEN);
    while (release.length) { release.shift()!(); await vi.advanceTimersByTimeAsync(0); }
    await Promise.all(all);
    expect(sent.slice(MAX_OPEN)).toEqual(['u/a', 'u/b', 'u/c', `u/${MAX_OPEN}`]);
  });

  it('waits at least as long as Retry-After says', async () => {
    const fetch = vi.fn(async () => (fetch.mock.calls.length === 1 ? new Response(null, { status: 429, headers: { 'retry-after': '20' } }) : new Response('body')));
    vi.stubGlobal('fetch', fetch);
    const p = tileFile(URL_, text);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toBe('body');
  });

  it('cuts a request that stalls, before or in its body, but not a slow one that still gets data', async () => {
    let calls = 0;
    /** A body that sends a part every 20 s: `parts` of them, then it ends, or says nothing more (`stall`). */
    const slow = (signal: AbortSignal, parts: number, stall: boolean) => new Response(new ReadableStream<Uint8Array>({
      start(c) {
        signal.addEventListener('abort', () => c.error(new TypeError('aborted')));
        let n = 0;
        const next = () => setTimeout(() => { if (signal.aborted) return; c.enqueue(new Uint8Array([97])); if (++n < parts) next(); else if (!stall) c.close(); }, 20_000);
        next();
      },
    }));
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
      const signal = init.signal!;
      calls++;
      if (calls === 1) return new Promise<Response>((_r, no) => signal.addEventListener('abort', () => no(new TypeError('aborted'))));
      return Promise.resolve(calls === 2 ? slow(signal, 1, true) : slow(signal, 4, false));
    });
    expect(await run(tileFile(URL_, text))).toEqual({ value: 'aaaa' });
    expect(calls).toBe(3);
    expect(STALL_MS).toBeGreaterThan(20_000);
  });

  it('does not cut a request that waits in the browser queue while the line is busy', async () => {
    const waiting: (() => void)[] = [];
    let sending = 0, calls = 0;
    // a browser on HTTP/1.1: 6 requests on the line, the rest wait inside fetch; each file takes 40 s, a part every 10 s
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => new Promise<Response>((answer, fail) => {
      calls++;
      const signal = init.signal!;
      signal.addEventListener('abort', () => fail(new TypeError('aborted')));
      const send = () => {
        if (signal.aborted) return;
        sending++;
        answer(new Response(new ReadableStream<Uint8Array>({
          start(c) {
            let n = 0;
            const next = () => setTimeout(() => { c.enqueue(new Uint8Array([97])); if (++n < 4) next(); else { c.close(); sending--; waiting.shift()?.(); } }, 10_000);
            next();
          },
        })));
      };
      if (sending < 6) send(); else waiting.push(send);
    }));
    const all = Array.from({ length: MAX_OPEN }, (_, i) => run(tileFile(`u/${i}`, text)));
    expect(await Promise.all(all)).toEqual(all.map(() => ({ value: 'aaaa' })));
    expect(calls).toBe(MAX_OPEN);
  });

  it('cuts a request with no answer on a dead line after 30 s', async () => {
    let cutAt: number | undefined;
    const from = Date.now();
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => new Promise<Response>((_r, no) => init.signal!.addEventListener('abort', () => { cutAt ??= Date.now() - from; no(new TypeError('aborted')); })));
    await run(tileFile(URL_, text));
    expect(cutAt).toBe(STALL_MS);
  });

  it('gives a file up after its time limit, with one try, and frees its slot', async () => {
    const fetch = vi.fn((_: string, init: RequestInit) => new Promise<Response>((_r, no) => init.signal!.addEventListener('abort', () => no(init.signal!.reason))));
    vi.stubGlobal('fetch', fetch);
    const out = await run(Promise.all(Array.from({ length: MAX_OPEN + 1 }, () => tileFile(URL_, text, { limitMs: 8000 }).catch((e: Error) => e.message))));
    expect('value' in out && out.value).toEqual(Array(MAX_OPEN + 1).fill(expect.stringContaining('over its time limit')));
    expect(fetch).toHaveBeenCalledTimes(MAX_OPEN + 1);
  });
});

/** A model file with nothing in it. */
function emptyGlb(): Uint8Array<ArrayBuffer> {
  const json = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{}] }).padEnd(64, ' '));
  const glb = new Uint8Array(20 + json.length), view = new DataView(glb.buffer);
  [0x46546c67, 2, glb.length, json.length, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  glb.set(json, 20);
  return glb;
}

describe('a tile whose files fail at first', () => {
  const T = 'x14_y17';
  const manifest = { tiles: { [T]: { hash: 'h', zone: 'old-core', buildings: 0 } }, heroes: {} } as unknown as Manifest;
  let paper: ReturnType<typeof paperTextures>;
  beforeAll(() => { installCanvas(); paper = paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as never, { size: 64 }); stagePace.task = true; });

  /** A host that refuses each file `refusals` times; `files` are the ones the tile's metadata lists. */
  function host(files: string[], refusals: number) {
    const asked: string[] = [], left = new Map<string, number>();
    const bodies: Record<string, BodyInit> = {
      'meta.json': JSON.stringify({ id: T, zone: 'old-core', bytes: Object.fromEntries(files.map((f) => [f, 1])) }),
      'height.f32': new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N).fill(1300).buffer,
      'terrain.glb': emptyGlb(), 'water.glb': emptyGlb(),
    };
    vi.stubGlobal('fetch', async (url: string) => {
      const name = url.slice(url.lastIndexOf('/') + 1);
      asked.push(name);
      const n = left.get(url) ?? refusals;
      left.set(url, n - 1);
      if (n > 0) throw new TypeError('Load failed');
      return new Response(bodies[name]);
    });
    return asked;
  }
  const loader = () => new TileLoader('https://world.test/', manifest, { paper, buildings: {} as never });

  it('is complete after two failures of each file', async () => {
    const asked = host(['height.f32', 'terrain.glb', 'water.glb'], 2);
    const tile = await loader().load(T, 2);
    expect(tile!.height[0]).toBe(1300);
    expect(tile!.page.group).toBeInstanceOf(THREE.Group);
    for (const f of ['meta.json', 'height.f32', 'terrain.glb', 'water.glb']) expect(asked.filter((a) => a === f).length, f).toBeGreaterThanOrEqual(3);
  }, 30_000);

  it('asks for no optional file that the metadata does not list', async () => {
    const asked = host(['height.f32', 'terrain.glb'], 0);
    await loader().load(T, 2);
    expect(asked).not.toContain('water.glb');
  });

  it('is not built when nobody wants it once its files are in', async () => {
    const asked = host(['height.f32', 'terrain.glb', 'water.glb'], 0);
    const l = loader();
    await expect(l.load(T, 2, false, () => !asked.includes('water.glb'))).rejects.toThrow('no longer wanted');
    expect(l.pageStats.has(T)).toBe(false);
  });

  it('asks again for a height that never came', async () => {
    host(['height.f32'], TRIES);
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const l = loader() as unknown as { heightOf(id: string): Promise<Float32Array | undefined> };
    const first = l.heightOf(T);
    await vi.runAllTimersAsync();
    expect(await first).toBeUndefined();
    expect((await l.heightOf(T))?.[0]).toBe(1300);
    vi.restoreAllMocks();
  });
});
