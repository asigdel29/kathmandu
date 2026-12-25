// Tests for the validation of a published world: the checks run on small objects of a fake world host, never on geometry.
import { createHash } from 'node:crypto';
import { HEIGHTMAP_N, tileOrigin } from '@ktm/geo';
import { expect, it } from 'vitest';
import { lod1Hash } from '../build/lod1.ts';
import { fetchRetry, formatReport, validateWorld, type FetchLike } from './remote.ts';

const BASE = 'https://world.test/';
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

/** One object of the fake world host: a body for GET, and the headers a HEAD or GET returns. */
interface FakeObject { body?: string | Uint8Array<ArrayBuffer>; headers?: Record<string, string> }

/** A nav node on the east edge of `x14_y17`, which is the west edge of `x15_y17`, with one inner node to hold an edge. */
function nav(id: string, borderIds: string[]): unknown {
  const west = id === 'x15_y17';
  const world = tileOrigin('x15_y17');
  const own = tileOrigin(id);
  const nodes = borderIds.map((nid, k) => ({ id: nid, x: world.x - own.x, y: 0, z: 100 + 100 * k, border: true }));
  const inner = west ? 'n_8_8' : 'n_9_9';
  nodes.push({ id: inner, x: west ? 100 : 700, y: 0, z: 100, border: false });
  const edges = borderIds.map((nid) => ({ from: nid, to: inner, lanes: 1, oneway: false, speed: 25, cls: 'residential', width: 6 }));
  return { nodes, edges };
}

/** The objects of one valid published tile, keyed by URL. */
function tileObjects(id: string, hash: string, borderIds: string[] = ['n_1_1']): Record<string, FakeObject> {
  const dir = `${BASE}tiles/${id}/${hash}/`;
  const o = tileOrigin(id);
  const meta = {
    id, version: 1, kind: 'content', origin: { x: o.x, z: o.z }, baseY: 0, zone: 'suburb',
    counts: { buildings: 10, roadSegments: 4, props: 1, navNodes: borderIds.length + 1 },
    triangles: { terrain: 8192, buildings: 500, roads: 200, water: 0 },
    bytes: { 'terrain.glb': 30_000, 'buildings.glb': 90_000, 'roads.glb': 20_000, 'props.json': 100, 'nav.json': 300, 'height.f32': 16_900, 'shops.json': 50 },
    inputsHash: hash, builtAt: '2026-12-01T00:00:00.000Z',
  };
  const heights = new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N).fill(1300);
  const glb = (bytes: number): FakeObject => ({ headers: { 'content-encoding': 'gzip', 'content-length': String(bytes) } });
  return {
    [`${dir}meta.json`]: { body: JSON.stringify(meta) },
    [`${dir}nav.json`]: { body: JSON.stringify(nav(id, borderIds)) },
    [`${dir}props.json`]: { body: JSON.stringify({ props: [{ type: 'tree', x: 400, y: 5, z: 400, rotY: 0, scale: 1 }] }) },
    [`${dir}height.f32`]: { body: new Uint8Array(heights.buffer) },
    [`${dir}shops.json`]: { body: JSON.stringify({ boards: [] }) },
    [`${dir}terrain.glb`]: glb(12_000),
    [`${dir}buildings.glb`]: glb(40_000),
    [`${dir}roads.glb`]: glb(9_000),
    [`${BASE}tiles/${id}/${lod1Hash(hash)}/lod1/buildings.glb`]: glb(20_000),
  };
}

/** The manifest of a world of the given tiles (id to hash). */
function manifest(tiles: Record<string, string>): FakeObject {
  const entries = Object.fromEntries(Object.entries(tiles).map(([id, hash]) => [id, { hash, kind: 'content', zone: 'suburb', buildings: 10, lod1: lod1Hash(hash) }]));
  return { body: JSON.stringify({ version: 1, generatedAt: '2026-12-01T00:00:00.000Z', tileSize: 800, baseUrl: BASE, grid: { cols: 45, rows: 34, xMin: 0, zMax: 0 }, tiles: entries, heroes: {} }) };
}

/** A world of two neighbour tiles that share one border node. */
function twoTileWorld(): Record<string, FakeObject> {
  return { [`${BASE}manifest.json`]: manifest({ x14_y17: HASH_A, x15_y17: HASH_B }), ...tileObjects('x14_y17', HASH_A), ...tileObjects('x15_y17', HASH_B) };
}

/** A fetch over `objects` that records every call; a missing object is a 404. */
function fakeFetch(objects: Record<string, FakeObject>): { fetch: FetchLike; calls: { url: string; method: string }[] } {
  const calls: { url: string; method: string }[] = [];
  const fetch: FetchLike = async (url, init) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    const o = objects[url];
    if (!o) return new Response('not found', { status: 404 });
    return new Response(method === 'HEAD' ? null : (o.body ?? ''), { status: 200, headers: o.headers });
  };
  return { fetch, calls };
}

const noSleep = async (): Promise<void> => {};

it('accepts a published world and never downloads geometry', async () => {
  const { fetch, calls } = fakeFetch(twoTileWorld());
  const report = await validateWorld({ baseUrl: BASE, fetch, sleep: noSleep });
  expect(report.issues).toEqual([]);
  expect(report).toMatchObject({ tiles: 2, ok: 2, withErrors: 0, withWarnings: 0 });
  expect(report.byTileKind.content).toEqual({ tiles: 2, withErrors: 0 });
  const geometry = calls.filter((c) => c.url.endsWith('.glb'));
  expect(geometry.length).toBe(8);
  expect(geometry.every((c) => c.method === 'HEAD')).toBe(true);
});

it('reports a seam that differs between two published neighbours, on both tiles', async () => {
  const world = { ...twoTileWorld(), ...tileObjects('x15_y17', HASH_B, ['n_1_1', 'n_2_2']) };
  const report = await validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch, sleep: noSleep });
  expect(report.withErrors).toBe(2);
  expect(report.issues.map((i) => [i.tile, i.level, i.kind])).toEqual([['x14_y17', 'error', 'seam'], ['x15_y17', 'error', 'seam']]);
  expect(report.issues[0]!.message).toContain('n_2_2');
});

it('retries an HTTP 429 after the time the host asks for', async () => {
  const { fetch } = fakeFetch(twoTileWorld());
  let refused = 0;
  const waits: number[] = [];
  const flaky: FetchLike = async (url, init) => {
    if (url.endsWith('/nav.json') && refused < 3) { refused++; return new Response('slow down', { status: 429, headers: { 'retry-after': '2' } }); }
    return fetch(url, init);
  };
  const report = await validateWorld({ baseUrl: BASE, fetch: flaky, sleep: async (ms) => { waits.push(ms); } });
  expect(refused).toBe(3);
  expect(waits).toEqual([2000, 2000, 2000]);
  expect(report.issues).toEqual([]);
});

it('backs off, then gives up on an object that stays refused, and reports it', async () => {
  const waits: number[] = [];
  const res = await fetchRetry(async () => new Response('', { status: 429 }), 'https://world.test/x', {}, { retries: 3, sleep: async (ms) => { waits.push(ms); } });
  expect(res.status).toBe(429);
  expect(waits).toEqual([500, 1000, 2000]);

  const { fetch } = fakeFetch(twoTileWorld());
  const refused: FetchLike = async (url, init) => (url.includes('x14_y17') && url.endsWith('props.json') ? new Response('', { status: 429 }) : fetch(url, init));
  const report = await validateWorld({ baseUrl: BASE, fetch: refused, sleep: noSleep, retries: 1 });
  expect(report.issues).toEqual([{ tile: 'x14_y17', level: 'error', kind: 'object', message: 'props.json: HTTP 429' }]);
});

it('sends a request again when the host gives no answer', async () => {
  const { fetch } = fakeFetch(twoTileWorld());
  let dropped = 0;
  const waits: number[] = [];
  const flaky: FetchLike = async (url, init) => {
    if (url.endsWith('/meta.json') && dropped < 2) { dropped++; throw new TypeError('connection reset'); }
    return fetch(url, init);
  };
  const report = await validateWorld({ baseUrl: BASE, fetch: flaky, sleep: async (ms) => { waits.push(ms); } });
  expect(dropped).toBe(2);
  expect(waits).toEqual([500, 500]);
  expect(report.issues).toEqual([]);
});

it('reports a download that breaks off as a finding of its tile and checks the other tiles', async () => {
  const { fetch } = fakeFetch(twoTileWorld());
  /** A response whose headers arrive and whose body then fails, as a connection that the host resets does. */
  const broken = (): Response => new Response(new ReadableStream<Uint8Array>({ pull(c) { c.error(new TypeError('connection reset')); } }), { status: 200 });
  const cut: FetchLike = async (url, init) => (url.includes('x14_y17') && (url.endsWith('height.f32') || url.endsWith('props.json')) ? broken() : fetch(url, init));
  const report = await validateWorld({ baseUrl: BASE, fetch: cut, sleep: noSleep });
  // the two files are read at the same time: either can be the first to fail
  expect(report.issues.map((i) => `${i.tile} ${i.level} ${i.kind} ${i.message}`).sort()).toEqual([
    'x14_y17 error object height.f32: the download broke off (connection reset)',
    'x14_y17 error object props.json: the download broke off (connection reset)',
  ]);
  expect(report).toMatchObject({ tiles: 2, ok: 1, withErrors: 1 });
});

it('reports an object the manifest points at that the host does not have', async () => {
  const world = twoTileWorld();
  delete world[`${BASE}tiles/x14_y17/${HASH_A}/roads.glb`];
  delete world[`${BASE}tiles/x15_y17/${HASH_B}/nav.json`];
  const report = await validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch, sleep: noSleep });
  expect(report.issues.map((i) => `${i.tile} ${i.kind} ${i.message}`)).toEqual(['x14_y17 object missing roads.glb', 'x15_y17 object missing nav.json']);
});

it('checks the download budgets from the sizes the host reports', async () => {
  const world = twoTileWorld();
  world[`${BASE}tiles/x14_y17/${HASH_A}/buildings.glb`] = { headers: { 'content-encoding': 'gzip', 'content-length': String(4 * 1024 * 1024) } };
  world[`${BASE}tiles/x15_y17/${lod1Hash(HASH_B)}/lod1/buildings.glb`] = { headers: { 'content-encoding': 'gzip', 'content-length': String(500 * 1024) } };
  const report = await validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch, sleep: noSleep });
  expect(report.issues.map((i) => `${i.tile} ${i.kind} ${i.message}`)).toEqual([
    'x14_y17 budget buildings.glb 4194304 B gzipped > 3145728 B',
    'x15_y17 lod1 lod1/buildings.glb 512000 B gzipped > 409600 B',
  ]);
});

it('reports a manifest entry that does not match the tile it points at', async () => {
  const world = twoTileWorld();
  const entry = JSON.parse(world[`${BASE}manifest.json`]!.body as string);
  entry.tiles.x14_y17.buildings = 11;
  entry.tiles.x15_y17.lod1 = 'c'.repeat(64);
  delete entry.tiles.x14_y17.lod1;
  world[`${BASE}manifest.json`] = { body: JSON.stringify(entry) };
  const report = await validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch, sleep: noSleep });
  expect(report.issues.map((i) => `${i.tile} ${i.level} ${i.kind}`)).toEqual(['x14_y17 error manifest', 'x14_y17 warning lod1', 'x15_y17 error lod1']);
  expect(report).toMatchObject({ ok: 0, withErrors: 2, withWarnings: 1 });
});

it('runs the content checks of the local validation on the fetched files', async () => {
  const world = twoTileWorld();
  world[`${BASE}tiles/x14_y17/${HASH_A}/props.json`] = { body: JSON.stringify({ props: [{ type: 'tree', x: 5000, y: 5, z: 400, rotY: 0, scale: 1 }] }) };
  world[`${BASE}tiles/x14_y17/${HASH_A}/height.f32`] = { body: new Uint8Array(100) };
  world[`${BASE}tiles/x15_y17/${HASH_B}/shops.json`] = { body: '{"boards": 3}' };
  const report = await validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch, sleep: noSleep });
  expect(report.issues.map((i) => `${i.tile} ${i.kind}`)).toEqual(['x14_y17 height', 'x14_y17 props', 'x15_y17 words']);
});

it('keeps the number of open requests at or below the limit', async () => {
  const { fetch } = fakeFetch(twoTileWorld());
  let open = 0, most = 0;
  const slow: FetchLike = async (url, init) => {
    open++; most = Math.max(most, open);
    await new Promise((r) => setTimeout(r, 1));
    open--;
    return fetch(url, init);
  };
  const report = await validateWorld({ baseUrl: BASE, fetch: slow, sleep: noSleep, concurrency: 3 });
  expect(report.ok).toBe(2);
  expect(most).toBeLessThanOrEqual(3);
  expect(most).toBeGreaterThan(1);
});

it('validates only the tiles asked for, with seams against the neighbours among them', async () => {
  const world = { ...twoTileWorld(), ...tileObjects('x15_y17', HASH_B, ['n_1_1', 'n_2_2']) };
  const { fetch, calls } = fakeFetch(world);
  const report = await validateWorld({ baseUrl: BASE, fetch, sleep: noSleep, only: ['x14_y17'] });
  expect(report).toMatchObject({ tiles: 1, ok: 1 });
  expect(calls.some((c) => c.url.includes('x15_y17'))).toBe(false);
  await expect(validateWorld({ baseUrl: BASE, fetch, sleep: noSleep, only: ['x01_y01'] })).rejects.toThrow(/x01_y01/);
});

it('fails when the manifest cannot be read', async () => {
  await expect(validateWorld({ baseUrl: BASE, fetch: fakeFetch({}).fetch, sleep: noSleep })).rejects.toThrow(/missing manifest\.json/);
});

it('prints the issues and the counts by kind', async () => {
  const world = { ...twoTileWorld(), ...tileObjects('x15_y17', HASH_B, ['n_1_1', 'n_2_2']) };
  const entry = JSON.parse(world[`${BASE}manifest.json`]!.body as string);
  delete entry.tiles.x14_y17.lod1;
  world[`${BASE}manifest.json`] = { body: JSON.stringify(entry) };
  const report = await validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch, sleep: noSleep });
  const lines = formatReport(report, { warnings: true });
  expect(lines.filter((l) => l.startsWith('ERR '))).toHaveLength(2);
  expect(lines).toContain('WARN x14_y17 [lod1] no LOD-1 variant in the manifest');
  expect(lines).toContain('tiles: 2 (content 2, terrain 0)');
  expect(lines).toContain('ok: 0');
  expect(lines).toContain('errors: 2 in 2 tiles (seam 2)');
  expect(lines).toContain('warnings: 1 in 1 tile (lod1 1)');
  expect(formatReport(report, { warnings: false }).some((l) => l.startsWith('WARN '))).toBe(false);
});

it('stops on a compact manifest that another publish left', async () => {
  const world = twoTileWorld();
  const of = createHash('sha256').update(world[`${BASE}manifest.json`]!.body as string).digest('hex');
  world[`${BASE}manifest.v2.json`] = { body: JSON.stringify({ version: 2, of }) };
  await expect(validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch })).resolves.toMatchObject({ withErrors: 0 });
  world[`${BASE}manifest.v2.json`] = { body: JSON.stringify({ version: 2, of: 'f'.repeat(64) }) };
  await expect(validateWorld({ baseUrl: BASE, fetch: fakeFetch(world).fetch })).rejects.toThrow(/manifest\.v2\.json/);
});
