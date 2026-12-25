/**
 * Validation of a published world: every tile the manifest of a world host lists, checked from the small objects
 * beside its geometry (`meta.json`, `nav.json`, `props.json`, `height.f32` and the optional JSON files) and from the
 * headers of the geometry objects. No `.glb` is downloaded, so a whole valley is checked in minutes; what only a
 * read of the geometry can tell (primitive counts, LOD-1 layer names) stays with `validate` on a local build.
 */
import { Manifest, Nav, PropsFile, TileMeta } from '@ktm/schema';
import { createHash } from 'node:crypto';
import { type TileId } from '@ktm/geo';
import { packRoadBlocks, roadSegments } from '@ktm/geo/road-mask';
import { lod1Hash } from '../build/lod1.ts';
import {
  MAX_LOD1_GZIP_BYTES, activityErrors, budgetErrors, heightCheck, issues as describe, kindErrors, navErrors, propErrors, seamErrors,
  tileLayers, wordErrors,
} from './validate.ts';

/** The part of `fetch` this module needs, so a test can stand in for the world host. */
export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string> }) => Promise<Response>;

/** What a finding is about; the summary counts findings by this. */
export type IssueKind = 'manifest' | 'object' | 'meta' | 'height' | 'budget' | 'props' | 'words' | 'nav' | 'activity' | 'seam' | 'kind' | 'layer' | 'lod1' | 'roadflat';

/** One finding on one published tile. */
export interface TileIssue { tile: string; level: 'error' | 'warning'; kind: IssueKind; message: string }

/** The result of a run over a published world. A tile is ok when it has no error; it can still have warnings. */
export interface WorldReport {
  baseUrl: string;
  tiles: number;
  ok: number;
  withErrors: number;
  withWarnings: number;
  byTileKind: Record<'content' | 'terrain', { tiles: number; withErrors: number }>;
  /** Sorted by tile id; within a tile in the order the checks ran. */
  issues: TileIssue[];
  /** HTTP requests sent, retries included. */
  requests: number;
}

/** How a run reaches the world host. */
export interface ValidateWorldOptions {
  /** The world host, ending in "/"; `manifest.json` is read from its root. */
  baseUrl: string;
  fetch?: FetchLike;
  /** Most requests open at one time (default 16). */
  concurrency?: number;
  /** Times a refused or failed request is sent again (default 6). */
  retries?: number;
  /** The wait between tries; a test passes one that does not wait. */
  sleep?: (ms: number) => Promise<void>;
  /** Validate only these tiles; seams are then compared among them. */
  only?: readonly string[];
  /** Called after each tile, for a progress line. */
  onTile?: (done: number, total: number) => void;
}

/** How `fetchRetry` waits and when it stops. */
export interface RetryOptions { retries?: number; sleep?: (ms: number) => Promise<void> }

const DEFAULT_CONCURRENCY = 16;
const DEFAULT_RETRIES = 6;
/** First wait before a second try (ms); each later wait is twice the one before, up to the cap. */
const BACKOFF_MS = 500, BACKOFF_CAP_MS = 30_000;
/** Longest wait a `Retry-After` header can ask for (ms). */
const RETRY_AFTER_CAP_MS = 60_000;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** True for a status worth a second try: the host is busy (429) or failed (5xx). */
const transient = (status: number): boolean => status === 429 || status >= 500;

/**
 * `fetch` that tries again when the host refuses (HTTP 429) or fails (5xx, or no answer): after the seconds a
 * `Retry-After` header gives, else after a wait that doubles each time. Returns the last response when the tries run out.
 */
export async function fetchRetry(fetchFn: FetchLike, url: string, init: Parameters<FetchLike>[1] = {}, opts: RetryOptions = {}): Promise<Response> {
  const retries = opts.retries ?? DEFAULT_RETRIES, sleep = opts.sleep ?? wait;
  for (let attempt = 0; ; attempt++) {
    let res: Response | undefined, failure: unknown;
    try { res = await fetchFn(url, init); } catch (e) { failure = e; }
    if (res && !transient(res.status)) return res;
    if (attempt >= retries) { if (res) return res; throw failure; }
    const after = Number(res?.headers.get('retry-after'));
    await res?.body?.cancel().catch(() => {});
    await sleep(after > 0 ? Math.min(after * 1000, RETRY_AFTER_CAP_MS) : Math.min(BACKOFF_MS * 2 ** attempt, BACKOFF_CAP_MS));
  }
}

/** Runs at most `n` of the given tasks at one time, in the order they were asked for. */
function limiter(n: number): <T>(task: () => Promise<T>) => Promise<T> {
  let open = 0;
  const waiting: (() => void)[] = [];
  return async (task) => {
    if (open >= n) await new Promise<void>((go) => waiting.push(go));
    else open++;
    try { return await task(); } finally {
      const next = waiting.shift();
      if (next) next(); else open--;
    }
  };
}

/** Why an object could not be read: missing on the host, refused, or no answer. */
class ObjectError extends Error {}

/** What one tile gave to the run: its findings so far and, when its nav was readable, its border nodes for the seam pass. */
interface TileOutcome { issues: Omit<TileIssue, 'tile'>[]; border?: Nav; meta?: TileMeta; roads?: Float32Array }

/** The nav graph cut to what the seam check reads: the nodes on the tile's border. */
const borderOnly = (nav: Nav): Nav => ({ nodes: nav.nodes.filter((n) => n.border), edges: [] });

/**
 * Validate every tile of the manifest at `baseUrl` (or the tiles in `only`) from the world host. Throws when the
 * manifest itself cannot be read; every other finding is in the report.
 */
export async function validateWorld(opts: ValidateWorldOptions): Promise<WorldReport> {
  const fetchFn = opts.fetch ?? ((url, init) => fetch(url, init));
  const limit = limiter(Math.max(1, opts.concurrency ?? DEFAULT_CONCURRENCY));
  const retry: RetryOptions = { retries: opts.retries, sleep: opts.sleep };
  let requests = 0;
  const counted: FetchLike = (url, init) => limit(() => { requests++; return fetchFn(url, init); });

  /** The response for one object; an `ObjectError` named after `label` when the host does not give it. */
  const request = async (url: string, label: string, method: 'GET' | 'HEAD'): Promise<Response> => {
    let res: Response;
    try { res = await fetchRetry(counted, url, { method, headers: { 'accept-encoding': 'gzip' } }, retry); } catch (e) { throw new ObjectError(`${label}: ${(e as Error).message}`); }
    if (res.ok) return res;
    await res.body?.cancel().catch(() => {});
    throw new ObjectError(res.status === 404 ? `missing ${label}` : `${label}: HTTP ${res.status}`);
  };

  const manifestRes = await request(`${opts.baseUrl}manifest.json`, 'manifest.json', 'GET');
  const manifestText = await manifestRes.text();
  const manifest = Manifest.parse(JSON.parse(manifestText));
  // the game reads the compact file first: one from another publish would answer for the world, so the run stops on it
  const compact = await fetchRetry(counted, `${opts.baseUrl}manifest.v2.json`, {}, retry);
  if (compact.status !== 404) {
    if (!compact.ok) throw new Error(`manifest.v2.json: HTTP ${compact.status}`);
    const { of } = await compact.json() as { of?: string };
    if (of !== createHash('sha256').update(manifestText).digest('hex')) throw new Error('manifest.v2.json was not made from this manifest.json: publish both files of one build (docs/release.md)');
  }
  const unknown = (opts.only ?? []).filter((id) => !manifest.tiles[id]);
  if (unknown.length) throw new Error(`not in the manifest: ${unknown.join(', ')}`);
  const ids = (opts.only ? [...new Set(opts.only)] : Object.keys(manifest.tiles)).sort();

  /** Everything about one tile except its seams. */
  const checkTile = async (id: string): Promise<TileOutcome> => {
    const entry = manifest.tiles[id]!;
    const dir = `${opts.baseUrl}tiles/${id}/${entry.hash}/`;
    const issues: TileOutcome['issues'] = [];
    const error = (kind: IssueKind, messages: readonly string[]): void => { for (const message of messages) issues.push({ level: 'error', kind, message }); };
    const warning = (kind: IssueKind, message: string): void => { issues.push({ level: 'warning', kind, message }); };
    /** The result of a read, or undefined with the reason recorded as a finding. */
    const attempt = async <T>(read: () => Promise<T>): Promise<T | undefined> => {
      try { return await read(); } catch (e) {
        if (!(e instanceof ObjectError)) throw e;
        error('object', [e.message]);
        return undefined;
      }
    };
    /** The body of one object of the tile; a download that breaks off is an `ObjectError`, as an object the host does not give is. */
    const getText = async (f: string): Promise<string> => {
      const res = await request(`${dir}${f}`, f, 'GET');
      try { return await res.text(); } catch (e) { throw new ObjectError(`${f}: the download broke off (${(e as Error).message})`); }
    };
    const getBytes = async (f: string): Promise<Uint8Array> => {
      const res = await request(`${dir}${f}`, f, 'GET');
      try { return new Uint8Array(await res.arrayBuffer()); } catch (e) { throw new ObjectError(`${f}: the download broke off (${(e as Error).message})`); }
    };
    const getJson = (f: string): Promise<unknown> => attempt(async () => {
      const text = await getText(f);
      try { return JSON.parse(text) as unknown; } catch { throw new ObjectError(`${f}: not JSON`); }
    });
    /** The bytes a download of the object takes when the host stores it gzipped; undefined when it does not say. */
    const gzipSize = async (url: string, label: string): Promise<{ found: boolean; gzip?: number }> => {
      const res = await attempt(() => request(url, label, 'HEAD'));
      if (!res) return { found: false };
      const length = Number(res.headers.get('content-length'));
      return res.headers.get('content-encoding') === 'gzip' && length > 0 ? { found: true, gzip: length } : { found: true };
    };

    const metaRaw = await getJson('meta.json');
    if (metaRaw === undefined) return { issues };
    const metaR = TileMeta.safeParse(metaRaw);
    if (!metaR.success) { error('meta', [`meta.json: ${describe(metaR.error)}`]); return { issues }; }
    const meta = metaR.data;

    // the manifest entry against the tile it points at
    if (meta.id !== id) error('manifest', [`manifest: entry ${id} points at the build of ${meta.id}`]);
    if (meta.inputsHash !== entry.hash) error('manifest', [`manifest: hash ${entry.hash} but meta.json was built from ${meta.inputsHash}`]);
    if (meta.kind !== entry.kind) error('manifest', [`manifest: kind ${entry.kind} but meta.json says ${meta.kind}`]);
    if (meta.counts.buildings !== entry.buildings) error('manifest', [`manifest: ${entry.buildings} buildings but meta.json counts ${meta.counts.buildings}`]);

    const optional = (f: string): Promise<unknown> => (f in meta.bytes ? getJson(f) : Promise.resolve(undefined));
    const layers = tileLayers(meta, 'water.glb' in meta.bytes);
    const [navRaw, propsRaw, heights, shops, stops, labels, transit, places, layerSizes] = await Promise.all([
      getJson('nav.json'), getJson('props.json'),
      attempt(() => getBytes('height.f32')),
      optional('shops.json'), optional('stops.json'), optional('labels.json'), optional('transit.json'), optional('places.json'),
      Promise.all(layers.map(([f]) => gzipSize(`${dir}${f}`, f))),
    ]);
    const navR = navRaw === undefined ? undefined : Nav.safeParse(navRaw);
    const propsR = propsRaw === undefined ? undefined : PropsFile.safeParse(propsRaw);
    if (propsR && !propsR.success) error('props', [`props.json: ${describe(propsR.error)}`]);
    if (navR && !navR.success) error('nav', [`nav.json: ${describe(navR.error)}`]);

    const height = heights ? heightCheck(heights, meta.baseY) : undefined;
    if (height) error('height', height.errors);
    const buildingsAt = layers.findIndex(([f]) => f === 'buildings.glb');
    error('budget', budgetErrors(meta, { raw: (f) => meta.bytes[f], buildingsGzip: layerSizes[buildingsAt]?.gzip }));
    if (propsR?.success && height) error('props', propErrors(propsR.data.props, height.propMinY, height.propMaxY));
    error('words', wordErrors({ shops, stops, labels }));
    if (navR?.success) error('nav', navErrors(navR.data));
    error('activity', activityErrors({ transit, places }));
    error('kind', kindErrors(meta));
    layers.forEach(([f, triangles], k) => {
      if (!layerSizes[k]!.found) return;
      if (layerSizes[k]!.gzip === undefined) warning('object', `${f}: not stored gzipped, download size not checked`);
      if (triangles === 0 && f !== 'terrain.glb') warning('layer', `${f}: empty layer`);
    });

    // the LOD-1 variant: the manifest must point at the variant of this build, and the variant must be light
    if (!entry.lod1) warning('lod1', 'no LOD-1 variant in the manifest');
    else if (entry.lod1 !== lod1Hash(meta.inputsHash)) error('lod1', ['lod1: the manifest points at a variant not made from this build (its inputs or its version differ)']);
    else {
      const lod1 = await gzipSize(`${opts.baseUrl}tiles/${id}/${entry.lod1}/lod1/buildings.glb`, 'lod1/buildings.glb');
      if (lod1.gzip !== undefined && lod1.gzip > MAX_LOD1_GZIP_BYTES) error('lod1', [`lod1/buildings.glb ${lod1.gzip} B gzipped > ${MAX_LOD1_GZIP_BYTES} B`]);
    }
    return { issues, meta, border: navR?.success ? borderOnly(navR.data) : undefined, roads: navR?.success ? roadSegments(navR.data) : undefined };
  };

  // pass 1: every tile on its own, as many at one time as there are request slots
  const outcomes = new Map<string, TileOutcome>();
  let next = 0, done = 0;
  const worker = async (): Promise<void> => {
    while (next < ids.length) {
      const id = ids[next++]!;
      outcomes.set(id, await checkTile(id));
      opts.onTile?.(++done, ids.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(ids.length, Math.max(1, opts.concurrency ?? DEFAULT_CONCURRENCY)) }, worker));

  // pass 2: seams, once the border nodes of every neighbour are known
  const issues: TileIssue[] = [];
  const byTileKind: WorldReport['byTileKind'] = { content: { tiles: 0, withErrors: 0 }, terrain: { tiles: 0, withErrors: 0 } };
  let withErrors = 0, withWarnings = 0;
  for (const id of ids) {
    const o = outcomes.get(id)!;
    if (o.border) for (const message of seamErrors(id, o.border, (n) => outcomes.get(n)?.border)) o.issues.push({ level: 'error', kind: 'seam', message });
    const failed = o.issues.some((i) => i.level === 'error');
    const kind = manifest.tiles[id]!.kind;
    byTileKind[kind].tiles++;
    if (failed) { withErrors++; byTileKind[kind].withErrors++; }
    if (o.issues.some((i) => i.level === 'warning')) withWarnings++;
    for (const i of o.issues) issues.push({ tile: id, ...i });
  }
  // the road mask must be the one that the published nav files give; a run over some tiles only cannot tell
  if (manifest.roadFlat && !opts.only) {
    const wrong = (message: string) => issues.push({ tile: 'roadflat', level: 'error', kind: 'roadflat', message });
    const { hash, blocks } = manifest.roadFlat;
    const made = packRoadBlocks(ids as TileId[], (id) => outcomes.get(id)?.roads);
    if (maskName(made) !== hash || [...made.keys()].join(' ') !== blocks) wrong(`the manifest names mask ${hash}, the nav files give ${maskName(made)}`);
    else for (const [block, bytes] of made) {
      const file = `roadflat/${hash}/${block}.bin`;
      try {
        const res = await request(`${opts.baseUrl}${file}`, file, 'GET');
        if (!Buffer.from(await res.arrayBuffer()).equals(bytes)) wrong(`${file}: the published bytes are not the ones of this mask`);
      } catch (e) { wrong((e as Error).message); }
    }
  }
  return { baseUrl: opts.baseUrl, tiles: ids.length, ok: ids.length - withErrors, withErrors, withWarnings, byTileKind, issues, requests };
}

/** The name a road mask is published under: the sha256 of its blocks' names, lengths and bytes. */
export function maskName(files: ReadonlyMap<string, Uint8Array>): string {
  const all = createHash('sha256');
  for (const [block, bytes] of files) all.update(`${block} ${bytes.length}\n`).update(bytes);
  return all.digest('hex');
}

/** `n thing` or `n things`. */
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One summary line for a level: the number of findings, the tiles they are in, and the findings by kind, most first. */
function countLine(label: string, issues: readonly TileIssue[], tiles: number): string {
  if (!issues.length) return `${label}: 0`;
  const byKind = new Map<string, number>();
  for (const i of issues) byKind.set(i.kind, (byKind.get(i.kind) ?? 0) + 1);
  const kinds = [...byKind].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${k} ${n}`).join(', ');
  return `${label}: ${issues.length} in ${plural(tiles, 'tile')} (${kinds})`;
}

/** The lines `validate-all` prints: one per error (and per warning when asked), then the counts. */
export function formatReport(report: WorldReport, opts: { warnings: boolean }): string[] {
  const errors = report.issues.filter((i) => i.level === 'error'), warnings = report.issues.filter((i) => i.level === 'warning');
  const lines = report.issues
    .filter((i) => i.level === 'error' || opts.warnings)
    .map((i) => `${i.level === 'error' ? 'ERR' : 'WARN'} ${i.tile} [${i.kind}] ${i.message}`);
  lines.push(
    `world: ${report.baseUrl} (${plural(report.requests, 'request')})`,
    `tiles: ${report.tiles} (content ${report.byTileKind.content.tiles}, terrain ${report.byTileKind.terrain.tiles})`,
    `ok: ${report.ok}`,
    countLine('errors', errors, report.withErrors),
    countLine('warnings', warnings, report.withWarnings),
    `tiles with errors by kind: content ${report.byTileKind.content.withErrors}, terrain ${report.byTileKind.terrain.withErrors}`,
  );
  return lines;
}
