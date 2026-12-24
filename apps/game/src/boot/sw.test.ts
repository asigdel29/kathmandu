// Tests of the service worker (public/sw.js) against a host that answers with a web page for a file that it does not have.
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const FILE = 'https://h.example/assets/index-C2C16sc0.js';
/** An answer of the host: the script, or the game's page in its place. */
const answer = (kind: 'script' | 'page') => new Response(kind, { headers: { 'content-type': kind === 'page' ? 'text/html; charset=utf-8' : 'application/javascript' } });

/** Runs the worker with a cache and a network of the test, and gives what the page gets for FILE. */
async function ask(cached: Response | undefined, network: (init?: RequestInit) => Response) {
  const store = new Map<string, Response>(cached ? [[FILE, cached]] : []);
  const on: Record<string, (event: unknown) => void> = {};
  const cache = { match: async (url: string) => store.get(url)?.clone(), put: async (url: string, res: Response) => { store.set(url, res); } };
  runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), {
    URL, caches: { open: async () => cache }, fetch: async (_: unknown, init?: RequestInit) => network(init),
    self: { addEventListener: (type: string, run: (event: unknown) => void) => { on[type] = run; }, location: { href: 'https://h.example/' } },
  });
  let given: Promise<Response> | undefined;
  const waits: Promise<unknown>[] = [];
  on.fetch!({ request: new Request(FILE), respondWith: (res: Promise<Response>) => { given = res; }, waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
  const body = await (await given!).text();
  await Promise.all(waits);
  return { body, kept: await store.get(FILE)?.clone().text() };
}

describe('the service worker and a page in place of a script', () => {
  it('reads a kept script without the network', async () => {
    expect(await ask(answer('script'), () => { throw new Error('asked'); })).toEqual({ body: 'script', kept: 'script' });
  });
  it('does not keep a page', async () => {
    expect((await ask(undefined, () => answer('page'))).kept).toBeUndefined();
  });
  it('replaces a page that an earlier visit kept, also when the cache of the browser holds it', async () => {
    const network = (init?: RequestInit) => answer(init?.cache === 'reload' ? 'script' : 'page');
    expect(await ask(answer('page'), network)).toEqual({ body: 'script', kept: 'script' });
  });
  it('asks one time for a file that the host does not have', async () => {
    let asked = 0;
    const missing = () => { asked += 1; return new Response('none', { status: 404, headers: { 'content-type': 'text/html' } }); };
    expect((await ask(undefined, missing)).kept).toBeUndefined();
    expect(asked).toBe(1);
  });
  it('has a page for paths that do not exist, so the host answers 404', () => {
    expect(existsSync(new URL('../../public/404.html', import.meta.url))).toBe(true);
  });
});
