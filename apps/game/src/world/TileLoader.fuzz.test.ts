import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HEIGHTMAP_N, tileId, type TileId } from '@ktm/geo';
import type { Manifest } from '@ktm/schema';
import type { TileLoader as Loader } from './TileLoader.ts';
import { bytes, forAllAsync, int, type Rand } from '../testing/property.ts';

/** Each property runs 1,000 cases within this budget (docs/quality-bar.md, gap 14). */
const BUDGET_MS = 2000;
const N = HEIGHTMAP_N * HEIGHTMAP_N;
const BAD: TileId = tileId(14, 17), NEXT: TileId = tileId(15, 17);

/** The loader's readers, reached past `private`: what a fetched file turns into before the tile is drawn. */
interface Readers { heightOf(id: TileId): Promise<Float32Array | undefined>; optional<T>(id: TileId, file: string, schema: (s: typeof import('./tileSchemas.ts')) => { parse(v: unknown): T }): Promise<T | undefined> }

let TileLoader: typeof Loader;
const bodies = new Map<string, Uint8Array>();
const next = new Float32Array(N).fill(1300.5);
const nextShops = { boards: [{ id: 'b', x: 1, y: 2, z: 3, rotY: 0, w: 1, h: 1, colour: 0, kind: 'food', name: 'Momo' }] };

function loader(): Readers {
  const manifest = { tiles: { [BAD]: { hash: 'bad' }, [NEXT]: { hash: 'next' } } } as unknown as Manifest;
  return new TileLoader('https://world.test/', manifest, {} as never) as unknown as Readers;
}

beforeAll(async () => {
  ({ TileLoader } = await import('./TileLoader.ts'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', async (url: string) => {
    const b = bodies.get(url);
    // the parts of a Response the loader reads (a real Response's body stream costs a few ms a call)
    const text = async () => new TextDecoder().decode(b);
    return b ? { ok: true, status: 200, arrayBuffer: async () => b.slice().buffer, text, json: async () => JSON.parse(await text()) as unknown } : { ok: false, status: 404 };
  });
  // the schemas' code loads with the first optional file a loader reads: load it here, outside the timed cases
  await loader().optional(BAD, 'shops.json', (s) => s.ShopsFile);
}, 60_000);
afterAll(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const badBytes = (r: Rand): Uint8Array => {
  if (r() < 0.5) return bytes(r, 2 * N * 4);
  const good = new Uint8Array(next.buffer);
  return good.slice(0, int(r, 0, good.length - 1));
};

describe('TileLoader reads bad files from the world host', () => {
  it('gives no heights for a bad height.f32, and the next tile loads its own', async () => {
    const run = await forAllAsync({ seed: 0x7e1605, cases: 1000 }, badBytes, async (b) => {
      bodies.set(`https://world.test/tiles/${BAD}/bad/height.f32`, b);
      bodies.set(`https://world.test/tiles/${NEXT}/next/height.f32`, new Uint8Array(next.buffer));
      const l = loader();
      const h = await l.heightOf(BAD);
      if (h) { expect(h.length).toBe(N); if (!h.every(Number.isFinite)) expect.fail('a height is not finite'); }
      const n = await l.heightOf(NEXT);
      // the same bytes (a deep equal over 4,225 values costs more than the whole read)
      if (!n || Buffer.compare(new Uint8Array(n.buffer), new Uint8Array(next.buffer)) !== 0) expect.fail('the next tile has other heights');
    });
    expect(run.cases).toBe(1000);
  }, BUDGET_MS);

  it('gives undefined for a bad optional file, and the next tile reads its own', async () => {
    const l = loader();
    bodies.set(`https://world.test/tiles/${NEXT}/next/shops.json`, new TextEncoder().encode(JSON.stringify(nextShops)));
    const run = await forAllAsync({ seed: 0x7e1606, cases: 1000 }, (r) => bytes(r, 300), async (b) => {
      bodies.set(`https://world.test/tiles/${BAD}/bad/shops.json`, b);
      expect(await l.optional(BAD, 'shops.json', (s) => s.ShopsFile)).toBeUndefined();
      expect(await l.optional(NEXT, 'shops.json', (s) => s.ShopsFile)).toEqual(nextShops);
    });
    expect(run.cases).toBe(1000);
  }, BUDGET_MS);
});
