// `bun run perf`: build the game, serve it, drive it in a real (GPU) browser along a fixed 60 s route and print one table.
//
//   bun run perf                       the valley route on the desktop profile (1920x1080 at DPR 2) and the phone profile
//                                      (390x844 at DPR 2, 4x CPU throttle, Fast 4G); the tables and the figures against budgets.json
//   bun run perf -- --check            ... and exit 1 when a figure is past its limit (the CI job)
//   bun run perf -- --label before     keep dist/perf/before-<profile>.{json,md}
//   bun run perf -- --vcompare dist/perf/before-desktop.json dist/perf/after-desktop.json
//   bun run perf -- --profile desktop  one profile only (or phone);  --ci: a small window, for a software renderer
//   bun run perf -- --route legacy     S1's route (stand, walk, pause, walk) and its table
//   bun run perf -- --compare dist/perf/before.json dist/perf/after.json     (legacy tables)
//   bun run perf -- --serve --port 5185   serve the build and the world as the route sees them until stopped (a look by hand)
//   bun run perf -- --cpuprofile       print where the main thread spends its time on the valley route (top self-time)
//   bun run perf -- --shot dist/perf/x14_y17-after.png     a 1920x1080 frame of x14_y17 (restart(); step(3.2)), no route
//   bun run perf -- --frames dir [--settle 25]   the review frames at 1920x1080: Explore over the core and Walk in Asan, as a player sees them
//   bun run perf -- --lod1-frames dir [--settle 25]   the same Explore view as a player's first frame draws it (the tile's LOD-1 variants), then the ring of variants, then once the full tiles have arrived
//
// PERF_KEYS=1 adds the cache keys of the programs built; PERF_QUERY=dynres=0 runs the route with the dynamic resolution off (a resolution step resizes the canvas: 50 to 100 ms on a busy GPU).
// Options: --tile-encoding identity (serve the tile files plain, as the bucket did before they were uploaded gzipped), --root <repo> (measure another checkout, e.g. a worktree of main), --world <dir> (tiles and manifest, default
// KTM_WORLD_DIR, else <repo>/dist, else the one-tile fixture), --manifest <file> (that manifest instead of the world's), --world-url <base> (tiles and manifest from a published
// bucket instead), --size 1280x720 (legacy route), --runs N (the median of N), --no-build, --headless, --verbose.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type CDPSession, type Page } from '@playwright/test';
import { firstSampleOf, longTaskBreakdown, perFrameCosts, summedBreakdown, type CpuProfile } from './cpuTop.ts';
import { lonLatToLocal, tileIndexAt } from '@ktm/geo';
import { gaps, lateArrivals, longestIn, longTasksAfter, medianValley, report, valleyCompare, valleyTable, violations, worstGapAfter, type Budgets, type Profile, type ValleyResult } from './budget.ts';
import { viewFigures } from './frameFigures.ts';
import { loadFigures, type LoadFigures, type TileRecord } from './loading.ts';
import { HOME_VIEW } from '../src/camera/view.ts';
import { desiredTiles } from '../src/world/rings.ts';
import { startSetOf } from '../src/world/startSet.ts';
import { between, inputFields, mainFields, type Span } from './latencyStats.ts';
import { bytesBefore, compare, drawRate, isWorld, longTaskTotals, median, SETTLE_S, table, walkStats, type FrameSample, type LongTask, type Resource, type Result, type Window } from './summary.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name: string) => args.includes(`--${name}`);

/** The route, in seconds: stand on the first view, walk, pause, resume and walk, stand. 60 s in all. */
export const ROUTE = { card: 5, walk: 20, pause: 10, stand: 5 } as const;
// The weather, the date and the festival are pinned (and the live feeds are not used for the weather), so a run does not wait on the network or change with the day.
const PAGE = `/?t=12:00&weather=clear&date=2026-02-01&tihar=0${process.env.PERF_QUERY ? `&${process.env.PERF_QUERY}` : ''}`; // PERF_QUERY=dynres=0 adds a query (the route without the dynamic resolution's resizes)
// The spec's QA frame (docs/runbooks/look.md): the weather, the date and the festival are pinned, so nothing live changes the picture.
/** The page a profile opens: the phone draws the lite picture, as a phone does (the harness has a mouse, so it asks for it). */
const pageFor = (profile: string): string => `${PAGE}${profile === 'phone' ? '&quality=lite' : ''}`;
const SHOT_PAGE = '/?tile=x14_y17&x=-6169&z=-463&t=12:00&weather=clear&date=2026-02-01&tihar=0&capture';

// ---- compare ---------------------------------------------------------------------------------------------------------
if (flag('median')) {
  // bun run perf -- --median dist/perf/a.json dist/perf/b.json ... --label before: the median of runs kept as files (for before and after runs taken in turn)
  const files = args.slice(args.indexOf('--median') + 1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--label');
  const m = median(files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as Result));
  const name = opt('label') ?? 'median';
  mkdirSync(join(resolve(HERE, '../../..'), 'dist/perf'), { recursive: true });
  writeFileSync(join(resolve(HERE, '../../..'), 'dist/perf', `${name}.json`), `${JSON.stringify({ ...m, label: name }, null, 2)}\n`);
  console.log(table({ ...m, label: name }));
  process.exit(0);
}
if (flag('vmedian')) {
  // bun run perf -- --vmedian dist/perf/a-desktop.json dist/perf/b-desktop.json ... --label name: the median of single runs kept as files (before and after runs taken in turn)
  const files = args.slice(args.indexOf('--vmedian') + 1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--label');
  const runs = files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as ValleyResult);
  if (runs.length === 0) throw new Error('usage: bun run perf -- --vmedian <run.json> ... --label <name>');
  const m = medianValley(runs);
  const name = opt('label') ?? 'median';
  const out = join(resolve(HERE, '../../..'), 'dist/perf');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${name}-${m.profile}.json`), `${JSON.stringify({ ...m, label: name }, null, 2)}\n`);
  writeFileSync(join(out, `${name}-${m.profile}.md`), `${valleyTable({ ...m, label: name })}\n\n${m.gpu}, ${m.viewport} at DPR ${m.dpr}, ${m.profile} profile, median of ${runs.length} runs\n`);
  console.log(valleyTable({ ...m, label: name }));
  process.exit(0);
}
if (flag('vcompare')) {
  const i = args.indexOf('--vcompare');
  const [a, b] = [args[i + 1], args[i + 2]];
  if (!a || !b) throw new Error('usage: bun run perf -- --vcompare <before.json> <after.json>');
  console.log(valleyCompare(JSON.parse(readFileSync(a, 'utf8')) as ValleyResult, JSON.parse(readFileSync(b, 'utf8')) as ValleyResult));
  process.exit(0);
}
if (flag('compare')) {
  const i = args.indexOf('--compare');
  const [a, b] = [args[i + 1], args[i + 2]];
  if (!a || !b) throw new Error('usage: bun run perf -- --compare <before.json> <after.json>');
  console.log(compare(JSON.parse(readFileSync(a, 'utf8')) as Result, JSON.parse(readFileSync(b, 'utf8')) as Result));
  process.exit(0);
}

const root = resolve(opt('root') ?? join(HERE, '../../..'));
const [vw, vh] = (opt('size') ?? '1280x720').split('x').map(Number) as [number, number];
const label = opt('label') ?? 'run';
const outDir = join(resolve(HERE, '../../..'), 'dist/perf');

function worldDir(): string {
  if (opt('world-url')) return resolve(root, 'dist');
  const given = opt('world') ?? process.env.KTM_WORLD_DIR;
  if (given) return resolve(given);
  for (const d of [join(root, 'dist'), join(HERE, '../../../dist')]) if (existsSync(join(d, 'manifest.json')) && existsSync(join(d, 'tiles/x14_y17/buildings.glb'))) return d;
  const fixture = join(root, 'dist/e2e-world');
  if (!existsSync(join(fixture, 'manifest.json'))) {
    console.log('no world found; building the one-tile fixture');
    const r = Bun.spawnSync(['bun', 'apps/game/e2e/fixture-world.ts'], { cwd: root, stdout: 'inherit', stderr: 'inherit' });
    if (r.exitCode !== 0) throw new Error('fixture world failed');
  }
  return fixture;
}

// ---- build and serve -------------------------------------------------------------------------------------------------
function build(): void {
  console.log(`building ${root}/apps/game ...`);
  const env = { ...process.env }; delete env.VITE_WORLD_BASE_URL; // the build then reads /world/, which the server below answers from the world dir
  // --readable keeps the function names in the build, so a long frame's scripts can be read (not for the numbers that are kept).
  const r = Bun.spawnSync(flag('readable') ? ['bun', '--cwd', 'apps/game', 'vite', 'build', '--minify', 'false'] : ['bun', 'run', 'build:app'], { cwd: root, stdout: 'ignore', stderr: 'inherit', env });
  if (r.exitCode !== 0) throw new Error('build failed');
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary', '.f32': 'application/octet-stream', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.map': 'application/json' };
/** What a CDN compresses on the way out; images and audio go as they are. Tile objects (models, heights, json) are stored gzipped with Content-Encoding: gzip, `upload` does that; `--tile-encoding identity` serves them plain, as the bucket did before. */
const COMPRESSED = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.wasm', '.map']);
/** Answers the bucket throttled (retried) and ones it never gave. */
const upstream = { throttled: 0, lost: 0 };
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const TILES_GZIPPED = (opt('tile-encoding') ?? 'gzip') !== 'identity';
const onWire = (path: string, ext: string): boolean => COMPRESSED.has(ext) || (TILES_GZIPPED && path.startsWith('/world/tiles/'));
const stripHash = (p: string) => p.replace(/^(\/world\/(?:tiles|heroes)\/[^/]+)\/[0-9a-f]{64}\//, '$1/');
/** What the hosts say about caching: a file named by its hash (the game's code, a tile, a hero) never changes; the page and the manifest are asked again every time. */
const cacheControl = (path: string): string => (/\/assets\/|\/[0-9a-f]{64}\//.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');

function serve(dist: string, world: string): { url: string; stop: () => void } {
  const gz = new Map<string, Uint8Array>();
  const server = Bun.serve({
    port: Number(opt('port') ?? 0), // --port: a fixed one (with --serve)
    idleTimeout: 120, // a request waits while the bucket is asked again
    async fetch(req) {
      const path = decodeURIComponent(new URL(req.url).pathname);
      // `--manifest <file>`: a manifest fixed in the repo stands for the world's, so that a publish does not move the figures (tools/world-pin).
      // its compact form (manifest.v2.json) is the file of that name beside it: without both, a publish would answer for one of them
      if (/^\/world\/manifest(\.v2)?\.json$/.test(path) && opt('manifest')) {
        return new Response(Bun.gzipSync(readFileSync(resolve(dirname(opt('manifest')!), path.slice('/world/'.length)))) as unknown as BodyInit, { headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-cache' } });
      }
      if (path.startsWith('/world/') && opt('world-url')) {
        // Tiles and the manifest from a published bucket: forwarded, then compressed the way a local file would be.
        // What the bucket gave once is kept on disk (an hour; `--world-cache <dir>` names the folder and keeps it for good), so a run asks it for nothing it
        // has already given: the public bucket answers 429 when several runs share it, and a run that lost tiles measured an emptier world. A throttled
        // request is asked again after a pause; what is still lost is counted (the run is then run again). A kept file also takes the internet out of the figures.
        const base = opt('world-url')!.replace(/\/+$/, '');
        const ext = extname(path);
        const named = opt('world-cache');
        const keep = join(named ? resolve(named) : join(resolve(HERE, '../../..'), 'dist/perf/world-cache', createHash('sha1').update(base).digest('hex').slice(0, 8)), path.replace(/[^\w.-]+/g, '_'));
        let raw: Uint8Array<ArrayBuffer>, encoded: boolean;
        if (existsSync(keep) && (named || Date.now() - statSync(keep).mtimeMs < 3600_000)) { raw = new Uint8Array(readFileSync(keep)); encoded = existsSync(`${keep}.gz`); } else {
          let up = await fetch(`${base}${path.slice('/world'.length)}`, { headers: { 'Accept-Encoding': 'gzip' } });
          for (let k = 1; k <= 6 && (up.status === 429 || up.status >= 500); k++) { upstream.throttled++; await sleep(0.5 * k * k); up = await fetch(`${base}${path.slice('/world'.length)}`, { headers: { 'Accept-Encoding': 'gzip' } }); }
          if (up.status === 429 || up.status >= 500) upstream.lost++;
          if (!up.ok) return new Response(null, { status: up.status });
          raw = new Uint8Array(await up.arrayBuffer());
          encoded = up.headers.get('content-encoding') === 'gzip';
          mkdirSync(dirname(keep), { recursive: true });
          writeFileSync(keep, raw);
          if (encoded) writeFileSync(`${keep}.gz`, ''); else if (existsSync(`${keep}.gz`)) unlinkSync(`${keep}.gz`);
        }
        const headers: Record<string, string> = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': cacheControl(path) };
        let out = raw;
        // What the bucket sends is what a browser would get: a tile object stored gzipped (Content-Encoding: gzip) goes on gzipped, a plain one stays plain.
        if (COMPRESSED.has(ext) || encoded) { out = Bun.gzipSync(raw); headers['Content-Encoding'] = 'gzip'; }
        headers['Content-Length'] = String(out.byteLength);
        return new Response(req.method === 'HEAD' ? null : (out as unknown as BodyInit), { headers });
      }
      let base = dist, rel = path;
      if (path.startsWith('/world/')) { base = world; rel = stripHash(path).slice('/world'.length); }
      if (rel.endsWith('/')) rel += 'index.html';
      const file = normalize(join(base, rel));
      if (!file.startsWith(base + sep)) return new Response(null, { status: 403 });
      let size: number;
      try { const s = statSync(file); if (!s.isFile()) throw new Error(); size = s.size; } catch { return new Response(null, { status: 404 }); }
      const ext = extname(file);
      const headers: Record<string, string> = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': cacheControl(path) };
      let body: Uint8Array | undefined;
      if (onWire(path, ext)) {
        body = gz.get(file) ?? Bun.gzipSync(readFileSync(file));
        gz.set(file, body);
        headers['Content-Encoding'] = 'gzip';
        headers['Content-Length'] = String(body.byteLength);
      } else headers['Content-Length'] = String(size);
      if (req.method === 'HEAD') return new Response(null, { headers });
      return new Response(body ? (body as unknown as BodyInit) : Bun.file(file), { headers });
    },
  });
  return { url: `http://localhost:${server.port}`, stop: () => { void server.stop(true); } };
}

// ---- the recorder, injected before the page loads --------------------------------------------------------------------
const RECORDER = `(() => {
  // A person's visit, not an automated one: the game builds its sound engine at once for automated runs (capture, tests) and on the first key press for people.
  Object.defineProperty(navigator, 'webdriver', { get: () => false });
  const P = window.__perf = { frames: [], long: [], loaf: [], ready: null, marks: {}, draws: 0, tris: 0, errors: [] };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    // triangles drawn: the vertex count of each triangle-list call (instances times it), by what each call's arguments are
    const count = { drawArrays: (a) => a[2], drawElements: (a) => a[1], drawArraysInstanced: (a) => a[2] * a[3], drawElementsInstanced: (a) => a[1] * a[4], drawRangeElements: (a) => a[3] };
    for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const o = C.prototype[m];
      if (o) C.prototype[m] = function () { P.draws++; if (arguments[0] === 4) P.tris += count[m](arguments) / 3; else if (arguments[0] === 5 || arguments[0] === 6) P.tris += Math.max(0, count[m](arguments) - 2); return o.apply(this, arguments); };
    }
  }
  // a multi-draw (a batched mesh: every prop of a kind) is one call from this thread; the draws it holds are counted apart (P.subDraws)
  P.subDraws = 0;
  const getExt = WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension = function (name) {
    const ext = getExt.call(this, name);
    if (ext && name === 'WEBGL_multi_draw' && !ext.__counted) {
      ext.__counted = true;
      const tri = (mode, n) => (mode === 4 ? n / 3 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0);
      const wrap = (m, countsAt, offAt, drawsAt, instAt) => { const o = ext[m]; if (!o) return; ext[m] = function () { const a = arguments, k = a[drawsAt]; P.draws++; P.subDraws += k; for (let i = 0; i < k; i++) P.tris += tri(a[0], a[countsAt][a[offAt] + i]) * (instAt >= 0 ? a[instAt][a[instAt + 1] + i] : 1); return o.apply(this, a); }; };
      wrap('multiDrawArraysWEBGL', 3, 4, 5, -1);
      wrap('multiDrawElementsWEBGL', 1, 2, 6, -1);
      wrap('multiDrawArraysInstancedWEBGL', 3, 4, 7, 5);
      wrap('multiDrawElementsInstancedWEBGL', 1, 2, 8, 6);
    }
    return ext;
  };
  let seen = 0, seenTris = 0;
  P.upMs = 0;
  // GL calls that stalled the main thread (a buffer or texture upload, a program link): what they were and how long they took.
  P.gl = [];
  for (const C of [window.WebGL2RenderingContext]) {
    if (!C) continue;
    // the uploads (texture and buffer data) are also summed per frame: P.upMs, what the per-frame upload budget holds
    const UPLOADS = new Set(['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'texStorage2D', 'texStorage3D', 'compressedTexImage2D', 'compressedTexSubImage2D', 'generateMipmap']);
    for (const m of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'texStorage2D', 'texStorage3D', 'compressedTexImage2D', 'compressedTexSubImage2D', 'generateMipmap', 'linkProgram', 'getProgramInfoLog', 'getShaderInfoLog', 'compileShader']) {
      const o = C.prototype[m];
      if (!o) continue;
      const up = UPLOADS.has(m);
      C.prototype[m] = function () {
        const t = performance.now(); const r = o.apply(this, arguments); const d = performance.now() - t;
        if (up) P.upMs += d;
        if (d > 6 && m === 'getProgramInfoLog') {
          // which program it was: the defines three put in its shaders (lights, shadows, skinning, maps, ...)
          let at = '';
          try {
            const nl = String.fromCharCode(10);
            const sh = this.getAttachedShaders(arguments[0]) || [];
            const text = sh.map((x) => this.getShaderSource(x) || '').join(nl);
            const defs = text.split(nl).filter((l) => /^#define (NUM_|USE_|SHADOWMAP|ALPHATEST|DOUBLE_SIDED|FLAT_SHADED|VERTEX_COLORS|PHYSICALLY|TONE|OPAQUE|DITHER|INSTANC|MAX_|BONE)/.test(l)).map((l) => l.slice(8).split(' ').slice(0, 2).join('='));
            at = [...new Set(text.split(nl).filter((l) => l.startsWith('#define SHADER_NAME')).map((l) => l.slice(20)))].join('/') + ' ' + [...new Set(defs)].slice(0, 16).join(',') + ' | ' + text.split(nl).filter((l) => l.startsWith('#define NUM_') || l.startsWith('#define MAX_')).slice(0, 8).join('; ');
          } catch (e) { at = 'unknown'; }
          P.gl.push({ m, t, d, bytes: 0, w: 0, at });
        } else if (d > 6) { const a = arguments; const src = m === 'bufferData' ? a[1] : a[a.length - 1]; P.gl.push({ m, t, d, bytes: src && src.byteLength ? src.byteLength : 0, w: m.startsWith('tex') && typeof a[3] === 'number' ? a[3] : 0, at: (src && src.width && !src.byteLength ? src.width + 'x' + src.height + ' ' + src.constructor.name + ' ' : '') + (d > 6 && (src && (src.byteLength > 4e6 || src.width)) ? String(new Error().stack).split(String.fromCharCode(10)).slice(2, 6).map((s) => s.trim().split('/').pop()).join(' < ') : '') }); }
        return r;
      };
    }
  }
  let seenUp = 0;
  const heapNow = () => (performance.memory ? performance.memory.usedJSHeapSize : undefined);
  const loop = (t) => { P.frames.push({ t, draws: P.draws - seen, tris: P.tris - seenTris, upMs: P.upMs - seenUp, heap: heapNow() }); seen = P.draws; seenTris = P.tris; seenUp = P.upMs; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push({ start: e.startTime, duration: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch (e) { P.errors.push(String(e)); }
  // Long animation frames name the scripts that ran in them (with --readable the build keeps its function names).
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.loaf.push({ start: e.startTime, duration: e.duration, block: e.blockingDuration, scripts: (e.scripts || []).map((s) => ({ d: s.duration, f: s.sourceFunctionName, u: (s.sourceURL || '').split('/').pop(), c: s.sourceCharPosition, inv: s.invoker, t: s.invokerType })) }); }).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) { P.errors.push(String(e)); }
  let ready, readied;
  const atReady = new Promise((r) => { readied = r; });
  Object.defineProperty(window, '__ktmReady', { configurable: true, get: () => ready, set: (v) => { ready = v; if (v && P.ready === null) { P.ready = performance.now(); readied(); } } });
  // The cache worker is registered when the first frame is out. A file it answers shows as 0 bytes to the page, though on a first visit it came over the
  // network all the same: whether the worker had the page before the first tile was asked for moved the bytes before the first frame by that tile.
  const sw = navigator.serviceWorker;
  if (sw) { const register = sw.register.bind(sw); sw.register = (...a) => atReady.then(() => register(...a)); }
  // DOM writes: the page's mutation records, counted (the report gives them per frame, so an interface that writes only on change shows as about 0)
  P.dom = 0; P.domAt = {}; P.domBy = {};
  try { new MutationObserver((r) => { P.dom += r.length; for (const x of r) { const t = x.target, k = (t.id ? '#' + t.id : t.nodeName + (t.className && typeof t.className === 'string' ? '.' + t.className.split(' ')[0] : '')) + ' ' + x.type + (x.attributeName ? ':' + x.attributeName : ''); P.domBy[k] = (P.domBy[k] || 0) + 1; } }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (e) { P.errors.push(String(e)); }
  P.mark = (name) => { P.marks[name] = performance.now(); P.domAt[name] = P.dom; return P.marks[name]; };
  P.geoMax = 0;
  // The tiles the streamer holds and the state each is in (p a preview, 0 full, 1 buildings, 2 terrain), with the moment each state began: what arrived, when.
  P.tiles = {};
  setInterval(() => {
    const k = window.__ktm;
    if (!k || !k.streamer) return;
    const now = performance.now();
    for (const [id, t] of k.streamer.loaded()) {
      const st = t.preview ? 'p' : String(t.lod);
      const r = P.tiles[id] || (P.tiles[id] = { st: '', at: [] });
      if (r.st !== st) { r.st = st; r.at.push([now, st]); }
    }
  }, 40);
  setInterval(() => { const i = window.__ktm && window.__ktm.look && window.__ktm.look.renderer && window.__ktm.look.renderer.info; if (i) P.geoMax = Math.max(P.geoMax, i.memory.geometries); }, 500);
  addEventListener('error', (e) => P.errors.push(String(e.message)));
})();`;

interface Loaf { start: number; duration: number; block: number; scripts: { d: number; f: string; u: string; c: number; inv: string; t: string }[] }
type Secs = { names: string[]; ms: number[]; frames: number };
interface Dump { dom?: number; domAt?: Record<string, number>; domBy?: Record<string, number>; secs?: Record<string, Secs>; frames: FrameSample[]; long: LongTask[]; loaf: Loaf[]; builds?: { t: number; what: string; keys?: string[]; matched?: boolean }[]; gl: { m: string; t: number; d: number; bytes: number; w: number; at: string }[]; ready: number | null; marks: Record<string, number>; errors: string[]; geoMax: number; tiles: Record<string, TileRecord> }
const dump = (page: Page) => page.evaluate(() => (window as unknown as { __perf: Dump }).__perf);
const mark = (page: Page, name: string) => page.evaluate((n) => {
  const w = window as unknown as { __perf: { mark(n: string): number; secs?: Record<string, { names: string[]; ms: number[]; frames: number }> }; __ktm?: { latency: { sectionTotals(): { names: string[]; ms: number[] }; frame: { count: number } } } };
  // where the update's time has gone so far, and how many frames have drawn: the difference of two marks is the share of each part over the span
  if (typeof w.__ktm?.latency?.sectionTotals === 'function') (w.__perf.secs ??= {})[n] = { ...w.__ktm.latency.sectionTotals(), frames: w.__ktm.latency.frame.count };
  return w.__perf.mark(n);
}, name);

async function launch(headless: boolean) {
  // CI has no GPU: its software renderer (--ci) is switched on explicitly, and `hardware: false` in the result keeps the time and frame figures out of the check.
  const software = flag('ci') ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
  return chromium.launch({ headless, args: [...software, '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
}

async function gpuName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
}

// ---- a frame of x14_y17 ----------------------------------------------------------------------------------------------
async function shot(url: string, out: string): Promise<void> {
  const browser = await launch(flag('headless'));
  try {
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
    await page.goto(`${url}${SHOT_PAGE}`);
    await page.waitForFunction(() => (window as unknown as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 180_000 });
    await sleep(Number(opt('shot-delay') ?? 0)); // seconds the game runs on its own before the fixed-clock frame
    await page.evaluate(() => { const h = (window as unknown as { __papercraft: { restart(): void; step(s: number): void } }).__papercraft; h.restart(); h.step(3.2); });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
    mkdirSync(dirname(resolve(out)), { recursive: true });
    await page.screenshot({ path: resolve(out) });
    console.log(`frame: ${resolve(out)}`);
  } finally { await browser.close(); }
}

// ---- the route -------------------------------------------------------------------------------------------------------
async function legacyRoute(url: string): Promise<Result> {
  const browser = await launch(flag('headless'));
  try {
    const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
    await context.addInitScript(RECORDER);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (flag('verbose')) {
      page.on('console', (m) => console.log(`[console ${m.type()}] ${m.text()}`));
      page.on('requestfailed', (r) => console.log(`[failed] ${r.url()}`));
      page.on('response', (r) => { if (r.status() >= 400) console.log(`[${r.status()}] ${r.url()}`); });
    }
    await page.goto(`${url}${PAGE}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => (window as unknown as { __perf?: { ready: number | null } }).__perf?.ready != null || document.getElementById('hud')?.textContent?.startsWith('error:'), null, { timeout: Number(opt('timeout') ?? 240) * 1000, polling: 100 })
      .catch(async (e: Error) => { throw new Error(`the game did not get ready: ${e.message}; hud: ${(await page.locator('#hud').textContent().catch(() => '')) ?? ''}`); });
    const hud = (await page.locator('#hud').textContent()) ?? '';
    if (hud.startsWith('error:')) throw new Error(`the game reported ${hud}`);
    const gpu = await gpuName(page);

    // The first view: the world stands.
    await mark(page, 'card0');
    await sleep(ROUTE.card);
    // Walk: W held, a short D tap every 3 s so the path bends.
    const walk = async (name: string) => {
      await mark(page, `${name}0`);
      await page.keyboard.down('w');
      const end = Date.now() + ROUTE.walk * 1000;
      while (Date.now() < end) {
        await sleep(2.6);
        await page.keyboard.down('d'); await sleep(0.4); await page.keyboard.up('d');
      }
      await page.keyboard.up('w');
      await mark(page, `${name}1`);
    };
    await walk('walk1');
    await page.keyboard.press('p');
    await mark(page, 'pause0'); await sleep(ROUTE.pause); await mark(page, 'pause1');
    await page.keyboard.press('p');
    await walk('walk2');
    await mark(page, 'stand0'); await sleep(ROUTE.stand); await mark(page, 'stand1');

    const d = await dump(page);
    const resources = await page.evaluate(() => [
      ...(performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]).map((e) => ({ name: e.name, responseEnd: e.responseEnd, transferSize: e.transferSize })),
      ...(performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((e) => ({ name: e.name, responseEnd: e.responseEnd, transferSize: e.transferSize })),
    ] satisfies Resource[]);
    const heapOf = async () => ((await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576;
    const heapMb = await heapOf();
    await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
    const heapAfterGcMb = await heapOf();

    const m = d.marks;
    const walks: Window[] = [{ from: m.walk10!, to: m.walk11! }, { from: m.walk20!, to: m.walk21! }];
    const w = walkStats(d.frames, walks);
    const app = bytesBefore(resources, d.ready!, (r) => !isWorld(r));
    const tiles = bytesBefore(resources, d.ready!, isWorld);
    const all = bytesBefore(resources, Infinity);
    const lt = longTaskTotals(d.long);
    if (errors.length || d.errors.length) console.warn('page errors:', [...errors, ...d.errors]);
    console.log(`phases: card ${drawRate(d.frames, { from: m.card0!, to: m.walk10! }).toFixed(1)} fps, stand ${drawRate(d.frames, { from: m.stand0!, to: m.stand1! }).toFixed(1)} fps, pause first ${SETTLE_S} s ${drawRate(d.frames, { from: m.pause0!, to: m.pause0! + SETTLE_S * 1000 }).toFixed(1)} fps`);
    if (flag('verbose')) {
      const slow = walks.flatMap((win, k) => d.frames.flatMap((f, i) => (i > 0 && f.t > win.from && f.t <= win.to && f.t - d.frames[i - 1]!.t > 60 ? [`walk${k + 1}+${((f.t - win.from) / 1000).toFixed(1)}s ${(f.t - d.frames[i - 1]!.t).toFixed(0)}ms`] : [])));
      console.log(`slow frames (>60 ms): ${slow.join(', ') || 'none'}; long tasks at: ${d.long.map((l) => `${((l.start - m.card0!) / 1000).toFixed(1)}s ${l.duration.toFixed(0)}ms`).join(', ')}`);
    }
    return {
      label, gpu, viewport: `${vw}x${vh}`,
      appBytesBeforeFirstFrame: app.bytes, appRequestsBeforeFirstFrame: app.requests, worldBytesBeforeFirstFrame: tiles.bytes, worldRequestsBeforeFirstFrame: tiles.requests, firstFrameS: d.ready! / 1000,
      walkFps: w.fps, worstFrameMs: w.worstMs, slowFrames: w.slow, longTasks: lt.count, longTaskMs: lt.totalMs,
      pauseFps: drawRate(d.frames, { from: m.pause0!, to: m.pause1! }, SETTLE_S), heapMb, heapAfterGcMb,
      bytesTotal: all.bytes, requestsTotal: all.requests,
    };
  } finally { await browser.close(); }
}

// ---- the valley route ------------------------------------------------------------------------------------------------
const PROFILES: Record<Profile, { w: number; h: number; dpr: number; cpu: number; net: boolean }> = {
  desktop: { w: 1920, h: 1080, dpr: 2, cpu: 1, net: false },
  // A mid phone: a 390x844 window at DPR 2, the CPU four times slower, Fast 4G (9 Mbps down, 1.5 Mbps up, 170 ms round trip).
  phone: { w: 390, h: 844, dpr: 2, cpu: 4, net: true },
};
/** The valley route, in seconds: Explore over six legs, the switch to Walk, a walk in Asan, the switch back, a short drive. */
export const VALLEY = { leg: 5, legs: 6, walk: 20, rest: 2, drive: 4 } as const;
/** The streaming window: the first seconds after the first frame, while the ring of tiles arrives. */
const STREAM_WINDOW_MS = 8000;
/** The route search figure: `batches` medians of `runs` searches each, `apartS` seconds apart. */
const ROUTE_BENCH = { batches: 9, runs: 5, apartS: 0.5 } as const;
const SWITCH_SETTLE_MS = 700; // the camera's hand-off between modes runs 600 ms after the mode has changed

/** Explore's legs, as (lon, lat, heading): Boudha, Bhaktapur, Patan, Kirtipur, Swayambhu, then Asan, where the walk begins. */
const LEGS: [number, number, number][] = [[85.3620, 27.7215, 20], [85.4298, 27.6722, 100], [85.3240, 27.6766, 190], [85.2778, 27.6654, 250], [85.2905, 27.7149, 320], [85.3103, 27.7066, 35]];

type KtmHandle = { director: { mode: string; flying: boolean; view: { x: number; z: number }; flyTo(v: unknown, s: number): void }; toWalk(): Promise<void>; toExplore(): void; drive: { relocate(type: string, p: { x: number; z: number }): Promise<unknown> }; look: { renderer: { info: { memory: { geometries: number; textures: number } } } } };

/** Run a mode switch in the page and time it: [started, took] in the page's clock, took -1 when the mode never arrived. */
async function timedSwitch(page: Page, kind: 'walk' | 'explore' | 'drive'): Promise<{ t0: number; ms: number }> {
  return page.evaluate(async (k) => {
    const g = window as unknown as { __ktm: KtmHandle; __ktmDebug: { driving: unknown } };
    const arrived = () => (k === 'walk' ? g.__ktm.director.mode === 'walk' : k === 'explore' ? g.__ktm.director.mode === 'explore' : Boolean(g.__ktmDebug.driving));
    for (let i = 0; i < 400 && g.__ktm.director.flying; i++) await new Promise((r) => setTimeout(r, 10));
    const t0 = performance.now();
    if (k === 'walk') void g.__ktm.toWalk(); else if (k === 'explore') g.__ktm.toExplore(); else void g.__ktm.drive.relocate('taxi', { x: g.__ktm.director.view.x, z: g.__ktm.director.view.z });
    while (!arrived() && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 2));
    return { t0, ms: arrived() ? performance.now() - t0 : -1 };
  }, kind);
}

// ---- loading: the screen, the hand-off and the ten seconds after it -------------------------------------------------
/** The tiles the first view shows and the detail each needs, as the game works them out for a window of this size. */
function startMap(w: number, h: number): Map<string, number> {
  const ring = desiredTiles(tileIndexAt(HOME_VIEW.x, HOME_VIEW.z), 0);
  return new Map([...startSetOf(ring, HOME_VIEW, w / h)].map((id) => [id, ring.get(id)!]));
}

/**
 * Wait for the start: a build with a loading screen until it is gone, any build until nothing the first view needs has arrived for three seconds (a tile of
 * the first view, a late part, a script). A build that never gets there is let go after `maxS`.
 */
async function waitLoaded(page: Page, ids: string[], maxS: number): Promise<void> {
  const t0 = Date.now();
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: maxS * 1000, polling: 50 }).catch(() => undefined);
  let last = '', since = Date.now();
  while (Date.now() - t0 < maxS * 1000) {
    const sig = await page.evaluate((want) => {
      const P = (window as unknown as { __perf: { tiles: Record<string, { at: unknown[] }> } }).__perf;
      const tiles = want.reduce((n, id) => n + (P.tiles[id]?.at.length ?? 0), 0);
      const js = performance.getEntriesByType('resource').filter((e) => e.name.split('?')[0]!.endsWith('.js')).length;
      return `${tiles}|${performance.getEntriesByType('mark').filter((m) => m.name.startsWith('ktm:late:')).length}|${js}`;
    }, ids);
    if (sig !== last) { last = sig; since = Date.now(); } else if (Date.now() - since > 3000) break;
    await sleep(0.25);
  }
}

/** The loading figures of the page as it stands: paint, hand-off, loaded and the window after the hand-off. */
async function collectLoad(page: Page, start: Map<string, number>, bodies = true): Promise<LoadFigures & { bytesToLoaded: number }> {
  const d = await page.evaluate(() => {
    const P = (window as unknown as { __perf: { ready: number | null; frames: { t: number }[]; long: { start: number; duration: number }[]; tiles: Record<string, unknown> } }).__perf;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const marks = performance.getEntriesByType('mark');
    const at = (n: string) => marks.filter((m) => m.name === n).map((m) => m.startTime)[0];
    return {
      paintMs: performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint')?.startTime ?? -1,
      htmlMs: nav?.responseEnd ?? 0, ready: P.ready ?? 0, handoff: at('ktm:handoff'), loaded: at('ktm:loaded'),
      late: marks.filter((m) => m.name.startsWith('ktm:late:')).map((m) => m.startTime),
      tiles: P.tiles, frames: P.frames.map((f) => f.t), long: P.long,
      resources: (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((e) => ({ name: e.name, startTime: e.startTime, responseEnd: e.responseEnd, size: e.transferSize, body: e.encodedBodySize })),
    };
  });
  const f = loadFigures({ paintMs: d.paintMs, htmlMs: d.htmlMs, readyMs: d.ready, handoffMs: d.handoff, loadedMs: d.loaded, lateMs: d.late, start, tiles: d.tiles as Record<string, TileRecord>, resources: d.resources, frames: d.frames, long: d.long });
  const bytesToLoaded = d.resources.filter((r) => r.responseEnd <= f.loadedS * 1000).reduce((n, r) => n + (bodies ? r.size || r.body : r.size), 0);
  return { ...f, bytesToLoaded };
}

/** A repeat visit: the same browser opens the page again (its own cache, and the cache worker where the build has one); with `profiling`, where the thread went. */
async function repeatVisit(page: Page, cdp: CDPSession, url: string, start: Map<string, number>, profile: Profile, profiling: boolean): Promise<LoadFigures & { bytesToLoaded: number }> {
  // A second visit comes later than the first one's last moments: the cache worker has kept what the first visit fetched before it goes (a page with no worker, or a build without one, goes on after the wait).
  if (await page.evaluate(() => Boolean(navigator.serviceWorker?.controller)).catch(() => false)) await page.waitForFunction(() => performance.getEntriesByName('ktm:kept', 'mark').length > 0, null, { timeout: 30_000, polling: 100 }).catch(() => undefined);
  // The print workers keep what they drew for the next visit (a job at a time, after it is answered): the second visit waits for the last of them.
  await page.waitForFunction(() => { const p = (window as unknown as { __ktmDebug?: { workers?: { prints: { jobs: number; cached?: number; stored?: number } } } }).__ktmDebug?.workers?.prints; return !p || (p.stored ?? 0) >= p.jobs - (p.cached ?? 0); }, null, { timeout: 60_000, polling: 100 }).catch(() => undefined);
  // The saved view of this visit is not the next visit's start: the game saves when its page is left, so the page is left first (for one that is not the game), and the storage cleared after.
  await page.goto(new URL('/world/manifest.json', url).href, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  if (profiling) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  await page.goto(`${url}${pageFor(profile)}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => (window as unknown as { __perf?: { ready: number | null } }).__perf?.ready != null, null, { timeout: 300_000, polling: 50 });
  await waitLoaded(page, [...start.keys()], profile === 'phone' ? 60 : 30);
  const repeatProfile = profiling ? (await cdp.send('Profiler.stop')).profile : undefined;
  const again = await collectLoad(page, start, false);
  console.log(`${profile} repeat visit: painted ${again.paintMs.toFixed(0)} ms, first frame ${again.firstFrameS.toFixed(2)} s, hand-off ${again.handoffS.toFixed(2)} s, loaded ${again.loadedS.toFixed(2)} s after ${(again.bytesToLoaded / 1048576).toFixed(1)} MB over the network`);
  console.log(await page.evaluate(async () => { const p = (window as unknown as { __ktmDebug?: { workers?: { prints: { jobs: number; workerMs: number; cached?: number; megapixels?: number; hit: number; miss: number } } } }).__ktmDebug?.workers?.prints; const kept = (await navigator.storage?.estimate?.().catch(() => undefined))?.usage; return p ? `repeat prints: ${p.jobs} jobs, ${p.cached ?? 0} read from the store, ${(p.megapixels ?? 0).toFixed(0)} MP, worker time ${(p.workerMs / 1000).toFixed(1)} s, replays ${p.hit} hit ${p.miss} miss; the browser keeps ${kept ? (kept / 1048576).toFixed(0) : '?'} MB for this site (tiles, code and prints)` : 'repeat prints: none'; }));
  if (profiling) console.log(await page.evaluate(() => `repeat stages (s): ${performance.getEntriesByType('mark').filter((m) => m.name.startsWith('ktm:')).map((m) => `${m.name.slice(4)} ${(m.startTime / 1000).toFixed(2)}`).join(', ')}`));
  if (repeatProfile) { printTop(repeatProfile as unknown as { nodes: CpuNode[]; samples: number[]; timeDeltas: number[] }); await printTimeline(page, repeatProfile as unknown as CpuProfile, 'repeat'); }
  if (flag('net-list')) console.log(`repeat visit requests:\n${await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.startTime < 9000).map((r) => { const e = r as PerformanceResourceTiming; return `${(e.startTime / 1000).toFixed(2)}-${(e.responseEnd / 1000).toFixed(2)} ${(e.encodedBodySize / 1024).toFixed(0)}K ${e.name.split('/').slice(-2).join('/')}`; }).join('\n'))}`);
  return again;
}

/** What a player does with the hand: left-drags across the view and back, a run of wheel notches in and out, and the pan keys; each one is timed in the page, from the browser's stamp on the event to the end of the handler. */
async function exploreInputs(page: Page, w: number, h: number): Promise<void> {
  const cx = Math.round(w / 2), cy = Math.round(h / 2);
  await page.mouse.move(cx, cy);
  for (let d = 0; d < 4; d++) {
    await page.mouse.down();
    for (let i = 1; i <= 24; i++) { await page.mouse.move(cx + (d % 2 ? -1 : 1) * i * 6, cy + i * 2); await sleep(0.008); }
    for (let i = 23; i >= 0; i--) { await page.mouse.move(cx + (d % 2 ? -1 : 1) * i * 6, cy + i * 2); await sleep(0.008); }
    await page.mouse.up();
    await sleep(0.3);
  }
  for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, i % 2 ? 120 : -120); await sleep(0.04); }
  for (let i = 0; i < 12; i++) { const k = i % 2 ? 'a' : 'd'; await page.keyboard.down(k); await sleep(0.06); await page.keyboard.up(k); await sleep(0.04); }
  await sleep(0.5);
}
/** The same in Walk: steering keys and the wheel that zooms the chase camera. */
async function walkInputs(page: Page): Promise<void> {
  for (let i = 0; i < 12; i++) { const k = i % 2 ? 'a' : 'd'; await page.keyboard.down(k); await sleep(0.06); await page.keyboard.up(k); await sleep(0.04); }
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, i % 2 ? 100 : -100); await sleep(0.04); }
  await sleep(0.3);
}

async function valleyRoute(url: string, profile: Profile): Promise<ValleyResult> {
  const ci = flag('ci');
  const p = PROFILES[profile];
  const [w, h, dpr] = ci ? (profile === 'desktop' ? [960, 540, 1] : [p.w, p.h, 1]) : [p.w, p.h, p.dpr];
  const browser = await launch(flag('headless'));
  try {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await context.addInitScript(RECORDER);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    if (p.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    if (p.net) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 }); }
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (flag('verbose')) {
      page.on('console', (m) => console.log(`[console ${m.type()}] ${m.text()}`));
      page.on('response', (r) => { if (r.status() >= 400) console.log(`[${r.status()}] ${r.url()}`); });
    }
    const profiling = flag('cpuprofile');
    // a named busy loop at the start of every page load: it ties the profiler's clock to the page's, so a window of the page's time can be read in the profile
    if (profiling || flag('repeat-profile')) await context.addInitScript(() => { const t0 = performance.now(); (function ktmSync() { while (performance.now() - t0 < 30); })(); (window as unknown as { __syncAt: number }).__syncAt = t0; });
    if (profiling) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
    await page.goto(`${url}${pageFor(profile)}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => (window as unknown as { __perf?: { ready: number | null } }).__perf?.ready != null || document.getElementById('hud')?.textContent?.startsWith('error:'), null, { timeout: Number(opt('timeout') ?? 300) * 1000, polling: 100 })
      .catch(async (e: Error) => { throw new Error(`the game did not get ready: ${e.message}; hud: ${(await page.locator('#hud').textContent().catch(() => '')) ?? ''}; stages: ${await page.evaluate(() => performance.getEntriesByType('mark').filter((m) => m.name.startsWith('ktm:')).map((m) => `${m.name.slice(4)} ${(m.startTime / 1000).toFixed(2)}`).join(', ')).catch(() => '?')}`); });
    const hud = (await page.locator('#hud').textContent()) ?? '';
    if (hud.startsWith('error:')) throw new Error(`the game reported ${hud}`);
    const gpu = await gpuName(page);
    const shots = opt('handoff-frames');
    if (shots) { mkdirSync(resolve(shots), { recursive: true }); await page.screenshot({ path: join(resolve(shots), '1-loading-screen.png') }); }
    const hardware = !/swiftshader|llvmpipe|software/i.test(gpu);
    // A named busy loop the profile can find: it ties the profiler's clock to the page's, so a long task can be read in the profile.
    const syncAt = profiling ? await page.evaluate(() => { const t0 = performance.now(); (function ktmSync() { while (performance.now() - t0 < 40); })(); return t0; }) : 0;

    // The start: the loading screen (a build that has one) goes and the first view stands. Ten seconds of nothing pressed then show what still arrives.
    const start = startMap(w, h);
    await waitLoaded(page, [...start.keys()], profile === 'phone' ? 120 : 60);
    // `--load-only --cpuprofile`: where the thread went (the load, and the ten quiet seconds after it)
    let loadProfile: unknown;
    // the first frame after the hand-off, and the same view ten seconds on (nothing pressed): they must look the same
    if (shots) { await page.screenshot({ path: join(resolve(shots), '2-first-frame-after-handoff.png') }); await sleep(10); await page.screenshot({ path: join(resolve(shots), '3-ten-seconds-later.png') }); }
    const handoffAt = await page.evaluate(() => performance.getEntriesByType('mark').filter((m) => m.name === 'ktm:handoff').map((m) => m.startTime)[0] ?? (window as unknown as { __perf: { ready: number | null } }).__perf.ready ?? 0);
    await page.waitForFunction((t) => performance.now() > t + 10_500, handoffAt, { polling: 100, timeout: 40_000 });
    const firstVisit = await collectLoad(page, start);
    if (profiling && flag('load-only')) loadProfile = (await cdp.send('Profiler.stop')).profile;
    console.log(`${profile} loading: painted ${firstVisit.paintMs.toFixed(0)} ms (page in ${firstVisit.htmlMs.toFixed(0)} ms), first frame ${firstVisit.firstFrameS.toFixed(2)} s, hand-off ${firstVisit.handoffS.toFixed(2)} s, loaded ${firstVisit.loadedS.toFixed(2)} s after ${(firstVisit.bytesToLoaded / 1048576).toFixed(1)} MB; in the 10 s after: ${firstVisit.startTilesAdded} tiles of the first view (${firstVisit.otherTilesAdded} beyond it), ${firstVisit.modules} scripts, ${firstVisit.lateParts} late parts, worst frame ${firstVisit.worstFrameMs.toFixed(0)} ms, ${firstVisit.framesOver50} frames over 50 ms, ${firstVisit.longTasks} long tasks`);

    // `--load-only`: the loading figures (and, with `--cpuprofile`, where the thread spent the load) and nothing else
    if (flag('load-only')) {
      if (flag('net')) console.log(await page.evaluate(() => { const by = new Map<string, { n: number; ms: number; max: number }>(); const end = (performance.getEntriesByName('ktm:handoff', 'mark')[0]?.startTime ?? 1e9); for (const m of performance.getEntriesByType('measure')) { if (m.startTime > end) continue; const k = m.name.replace(/x\d+_y\d+/g, '*'); const o = by.get(k) ?? { n: 0, ms: 0, max: 0 }; o.n++; o.ms += m.duration; o.max = Math.max(o.max, m.duration); by.set(k, o); } return [...by].sort((a, b) => b[1].ms - a[1].ms).slice(0, 14).map(([k, o]) => `${o.ms.toFixed(0).padStart(6)} ms  ${String(o.n).padStart(4)}x  max ${o.max.toFixed(0).padStart(4)}  ${k}`).join('\n'); }));
      if (flag('net-list')) console.log(await page.evaluate((js) => performance.getEntriesByType('resource').filter((r) => (js ? /\.js$/.test(r.name) : !/\.js$|\.css$/.test(r.name)) && r.startTime < 9000).map((r) => { const e = r as PerformanceResourceTiming; return `${(e.startTime / 1000).toFixed(2)}-${(e.responseEnd / 1000).toFixed(2)} ${(e.encodedBodySize / 1024).toFixed(0)}K ${e.name.split('/').slice(-2).join('/')}`; }).join('\n'), flag('net-js')));
      if (false) console.log(await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => !/\.js$|\.css$/.test(r.name) && r.startTime < 9000).map((r) => { const e = r as PerformanceResourceTiming; return `${(e.startTime / 1000).toFixed(2)}-${(e.responseEnd / 1000).toFixed(2)} ${(e.encodedBodySize / 1024).toFixed(0)}K ${e.name.split('/').slice(-2).join('/')}`; }).join('\n')));
      console.log(await page.evaluate(() => `stages (s): ${performance.getEntriesByType('mark').filter((m) => m.name.startsWith('ktm:')).map((m) => `${m.name.slice(4)} ${(m.startTime / 1000).toFixed(2)}`).join(', ')}`));
      console.log(await page.evaluate(() => `workers: ${JSON.stringify((window as unknown as { __ktmDebug?: { workers?: unknown } }).__ktmDebug?.workers)}`));
      // the print jobs by kind: how many, the worker time they took, and when (page s) the first and the last came in: what the start waits for
      console.log(await page.evaluate(() => { const by = (window as unknown as { __ktmDebug?: { workers?: { prints: { byKind?: Record<string, { n: number; ms: number; first: number; last: number }> } } } }).__ktmDebug?.workers?.prints.byKind ?? {}; return `prints by kind: ${Object.entries(by).sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => `${k} ${v.n} jobs ${(v.ms / 1000).toFixed(1)} s (in ${(v.first / 1000).toFixed(1)}-${(v.last / 1000).toFixed(1)} s)`).join(', ')}`; }));
      if (loadProfile) { printTop(loadProfile as { nodes: CpuNode[]; samples: number[]; timeDeltas: number[] }); await printTimeline(page, loadProfile as CpuProfile); }
      // every long frame (over 50 ms) in the ten seconds after the hand-off, with the scripts that ran in it (and, with `--cpuprofile`, what the thread did)
      {
        const after = await page.evaluate(() => { const h = performance.getEntriesByName('ktm:handoff', 'mark')[0]?.startTime ?? 0; const P = (window as unknown as { __perf: { loaf: { start: number; duration: number; scripts: { d: number; f: string; u: string; c: number; inv: string; t: string }[] }[] } }).__perf; return { h, loaf: P.loaf.filter((l) => l.start >= h && l.start <= h + 10_500 && l.duration > 50) }; });
        console.log(`long frames after the hand-off (${after.loaf.length}):\n${after.loaf.map((l) => `  +${((l.start - after.h) / 1000).toFixed(2)}s ${l.duration.toFixed(0)}ms: ${l.scripts.filter((s) => s.d > 4).map((s) => `${s.d.toFixed(0)}ms ${s.t}:${s.inv}${s.f ? ` ${s.f}` : ''} ${s.u}@${s.c}`).join(' | ') || 'no script over 4 ms (render or style)'}`).join('\n')}`);
        if (loadProfile) {
          const sync = firstSampleOf(loadProfile as CpuProfile, 'ktmSync');
          const at = await page.evaluate(() => (window as unknown as { __syncAt?: number }).__syncAt ?? -1);
          if (sync !== undefined && at >= 0 && after.loaf.length) console.log(`what the thread did in them:\n${longTaskBreakdown(loadProfile as CpuProfile, sync - at * 1000, after.loaf.map((l) => ({ from: l.start, to: l.start + l.duration, label: `+${((l.start - after.h) / 1000).toFixed(2)}s ${l.duration.toFixed(0)}ms` })), 6).join('\n')}`);
        }
      }
      if (!flag('no-repeat')) await repeatVisit(page, cdp, url, start, profile, profiling);
      await browser.close();
      process.exit(0);
    }

    // Let the first view settle, then cross the valley.
    await sleep(1);
    await mark(page, 'explore0');
    // --alloc: the sampling heap profiler, from here to the end of the route: what allocates (the garbage the collector then has to take)
    if (flag('alloc')) { await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } as never); }
    // every shader program that appears from here on, and the meshes that use it (verbose reports them next to the GL stalls):
    // each frame, a new entry in the renderer's program list is matched to the visible meshes whose material runs it
    // (only with --verbose: walking the scene in every frame to name the programs is main-thread work of its own, which the figures must not carry)
    if (flag('verbose')) await page.evaluate(() => {
      type Obj = { name: string; type: string; visible: boolean; material?: unknown; isInstancedMesh?: boolean; parent?: Obj | null; children: Obj[] };
      const k = (window as unknown as { __ktm: { scene: Obj; look: { renderer: { info: { programs?: { cacheKey: string }[] }; properties: { get(m: unknown): { currentProgram?: { cacheKey: string } } } } } } }).__ktm;
      const P = (window as unknown as { __perf: { builds?: { t: number; what: string; keys?: string[]; matched?: boolean }[] } }).__perf; P.builds = [];
      const r = k.look.renderer;
      const seen = new Set((r.info.programs ?? []).map((p) => p.cacheKey));
      const path = (o: Obj): string => { const a: string[] = []; for (let p: Obj | null | undefined = o; p && a.length < 8; p = p.parent) a.push(p.name || p.type); return a.join(' < '); };
      // the shadow casters that are shown, now and a few frames ago: a depth program built with nothing to show for it is the work of one that is new
      type Caster = Obj & { castShadow?: boolean; uuid: string; geometry?: { attributes?: { position?: { count: number } } } };
      const castersNow = (): Map<string, string> => {
        const out = new Map<string, string>();
        const walk = (o: Caster): void => {
          if (!o.visible) return;
          if (o.castShadow && o.material) out.set(o.uuid, `${o.isInstancedMesh ? 'instanced ' : ''}${path(o)} (${o.geometry?.attributes?.position?.count ?? '?'} vertices)`);
          for (const c of o.children as Caster[]) walk(c);
        };
        walk(k.scene as Caster);
        return out;
      };
      let before = castersNow(), lastSnap = before, frame = 0;
      const tick = (): void => {
        const programs = r.info.programs ?? [];
        if (++frame % 6 === 0) { before = lastSnap; lastSnap = castersNow(); }
        if (programs.some((p) => !seen.has(p.cacheKey))) {
          const fresh = new Set(programs.map((p) => p.cacheKey).filter((c) => !seen.has(c)));
          const found: string[] = [];
          const walk = (o: Obj): void => {
            const m = o.material;
            for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
              const key = r.properties.get(mat).currentProgram?.cacheKey;
              if (key && fresh.has(key)) { found.push(`${o.type}${o.isInstancedMesh ? ' instanced' : ''} ${path(o)} (${(mat as { type: string }).type} "${(mat as { name: string }).name}", ${o.visible ? 'visible' : 'hidden'}, ${(o as unknown as { geometry?: { attributes?: { position?: { count: number } } } }).geometry?.attributes?.position?.count ?? '?'} vertices${(mat as { map?: unknown }).map ? ', mapped' : ''})`); fresh.delete(key); }
            }
            for (const c of o.children) walk(c);
          };
          walk(k.scene);
          for (const p of programs) seen.add(p.cacheKey);
          const added = [...castersNow()].filter(([id]) => !before.has(id)).map(([, d]) => d);
          P.builds!.push({ t: performance.now(), keys: [...fresh], matched: found.length > 0, what: found.join(' | ') || `${fresh.size} program(s), none on a mesh now (a shadow or depth pass); [${[...fresh].map((c) => c.split(',').map((x, i) => `${i}=${x.length > 24 ? x.slice(0, 24) : x}`).filter((x) => !x.endsWith('=false') && !x.endsWith('=')).join(' ')).join(' ; ')}] shadow casters shown since: ${added.slice(0, 6).join(', ') || 'none'}${added.length > 6 ? ` and ${added.length - 6} more` : ''}` });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    for (let leg = 0; leg < VALLEY.legs; leg++) {
      const [lon, lat, heading] = LEGS[leg]!;
      const at = lonLatToLocal(lon, lat);
      const view = { x: at.x, z: at.z, dist: leg === VALLEY.legs - 1 ? 260 : 1400, tilt: leg === VALLEY.legs - 1 ? 40 : 45, heading };
      await page.evaluate(([v, s]) => (window as unknown as { __ktm: KtmHandle }).__ktm.director.flyTo(v, s), [view, VALLEY.leg] as const);
      await sleep(VALLEY.leg);
      if (flag('census') && leg < VALLEY.legs - 1) console.log(`${profile} route, Explore at the end of leg ${leg + 1} of ${VALLEY.legs}: ${await coreView(page)}`);
    }
    if (flag('census')) {
      // --settle <s>: wait for the streaming to finish before the last census, so two builds are compared with the same tiles resident
      if (opt('settle')) await sleep(Number(opt('settle')));
      console.log(`${profile} route, Explore at the end of the legs: ${await coreView(page)}`);
      const shotDir = opt('shot-dir');
      if (shotDir) await page.screenshot({ path: join(shotDir, `${opt('label') ?? 'run'}-explore-end.png`) });
    }
    await exploreInputs(page, w, h);
    await mark(page, 'explore1');

    const switches: { t0: number; ms: number }[] = [];
    const toWalk = await timedSwitch(page, 'walk'); switches.push(toWalk);
    await sleep(SWITCH_SETTLE_MS / 1000);
    await mark(page, 'walk0');
    await page.keyboard.down('w');
    const end = Date.now() + VALLEY.walk * 1000;
    while (Date.now() < end) { await sleep(2.6); await page.keyboard.down('d'); await sleep(0.4); await page.keyboard.up('d'); }
    if (flag('census')) console.log(`${profile} route, Walk: ${await coreView(page)}`);
    await walkInputs(page);
    await page.keyboard.up('w');
    await mark(page, 'walk1');
    // A route search over the tiles loaded round the walk (map/route.ts), and the pack of the graph a tile change costs before it.
    // The player stands, so every batch searches the same graph from the same place. The figure is the median of the batches' medians:
    // a slow moment of a shared runner covers a few batches, not half of them, and a slower search raises them all.
    const batches: { searchMs: number; packMs: number; nodes: number }[] = [];
    for (let i = 0; i < ROUTE_BENCH.batches; i++) {
      await sleep(ROUTE_BENCH.apartS);
      const b = await page.evaluate((runs) => { const k = (window as unknown as { __ktm: { graph: unknown; player: { position: { x: number; z: number } }; route?: { bench(g: unknown, p: { x: number; z: number }, runs: number): { searchMs: number; packMs: number; nodes: number } | undefined } } }).__ktm; return k.route?.bench(k.graph, k.player.position, runs) ?? null; }, ROUTE_BENCH.runs);
      if (b) batches.push(b);
    }
    const routeBench = [...batches].sort((x, y) => x.searchMs - y.searchMs)[batches.length >> 1];
    if (routeBench) console.log(`${profile} route search: ${JSON.stringify(routeBench)}, batch medians (ms) ${batches.map((b) => b.searchMs.toFixed(1)).join(' ')}`);
    const toExplore = await timedSwitch(page, 'explore'); switches.push(toExplore);
    await sleep(VALLEY.rest);
    const toDrive = await timedSwitch(page, 'drive'); switches.push(toDrive);
    await page.keyboard.down('w'); await sleep(VALLEY.drive); await page.keyboard.up('w');
    await mark(page, 'end');
    if (flag('alloc')) {
      const { profile: heap } = await cdp.send('HeapProfiler.stopSampling');
      type HeapNode = { callFrame: { functionName: string; url: string; lineNumber: number }; selfSize: number; children: HeapNode[] };
      const by = new Map<string, number>(); let all = 0;
      const walk = (n: HeapNode): void => { const k = `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('/').pop() ?? ''}:${n.callFrame.lineNumber}`; by.set(k, (by.get(k) ?? 0) + n.selfSize); all += n.selfSize; n.children.forEach(walk); };
      walk(heap.head as unknown as HeapNode);
      console.log(`allocation over the route, ${(all / 1048576).toFixed(0)} MB sampled; the largest by the function that allocated:\n${[...by].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `  ${(n / 1048576).toFixed(2).padStart(7)} MB  ${k}`).join('\n')}`);
    }
    // Draw calls: what each loaded tile adds to a frame, by detail (meshes shown; a mesh that casts a shadow is drawn again in the shadow pass), and the calls per frame.
    const { out: drawn, heavy, census, programs, inst } = await page.evaluate(() => {
      const k = (window as unknown as { __ktm: { scene: { traverse(f: (o: unknown) => void): void }; streamer: { loaded(): Map<string, { lod: number; group: { traverse(f: (o: { isMesh?: boolean; visible: boolean; castShadow: boolean; name: string }) => void): void } }> } } }).__ktm;
      // the heaviest geometries in the scene (verbose only): what a first draw has to upload
      const heavy: { name: string; parent: string; verts: number; mb: number; attrs: string }[] = [];
      k.scene.traverse((o) => {
        const m = o as { isMesh?: boolean; name: string; parent?: { name: string; parent?: { name: string } }; material?: { type: string; name: string }; userData: Record<string, unknown>; geometry?: { attributes: Record<string, { array: { byteLength: number }; count: number; itemSize: number }>; index: { array: { byteLength: number } } | null } };
        if (!m.isMesh || !m.geometry) return;
        let bytes = m.geometry.index?.array.byteLength ?? 0, verts = 0;
        for (const a of Object.values(m.geometry.attributes)) { bytes += a.array.byteLength; verts = Math.max(verts, a.count); }
        if (bytes > 8e6) heavy.push({ name: `${m.name}|${m.material?.type}|${m.material?.name}|${Object.keys(m.userData).join('+')}`, parent: `${m.parent?.parent?.name ?? ''}/${m.parent?.name ?? ''}`, verts, mb: bytes / 1048576, attrs: Object.entries(m.geometry.attributes).map(([n, a]) => `${n}${a.itemSize}`).join(',') });
      });
      heavy.sort((a, b) => b.mb - a.mb);
      // what is drawn at the end of the route, by the group it hangs from (all visible meshes: the count the frustum does not yet thin out)
      const inst: string[] = [];
      const census: Record<string, { meshes: number; shadow: number; instanced: number; mats: Set<unknown>; maps: Set<unknown>; geos: Set<unknown> }> = {};
      const walk = (o: { material?: { map?: unknown }; geometry?: unknown; visible: boolean; name: string; type: string; isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isInstancedMesh?: boolean; castShadow?: boolean; children: unknown[] }, path: string, depth: number): void => {
        if (o.isInstancedMesh) inst.push(`${o.name || '?'}|${(o.material as unknown as { type: string })?.type}|map ${Boolean(o.material?.map)}|shadow ${Boolean(o.castShadow)}|visible ${o.visible}`);
        if (!o.visible) return;
        const here = depth <= 2 ? `${path}/${o.name || o.type}` : path;
        if (o.isMesh || o.isPoints || o.isLine) {
          const e = (census[here.replace(/x\d+_y\d+/g, 'tile')] ??= { meshes: 0, shadow: 0, instanced: 0, mats: new Set(), maps: new Set(), geos: new Set() });
          e.mats.add(o.material); e.maps.add(o.material?.map); e.geos.add(o.geometry);
          e.meshes++; if (o.castShadow) e.shadow++; if (o.isInstancedMesh) e.instanced++;
        }
        for (const c of o.children) walk(c as never, here, depth + 1);
      };
      walk(k.scene as never, '', 0);
      const out: Record<number, { tiles: number; calls: number[]; shadow: number[]; names: Record<string, number> }> = { 0: { tiles: 0, calls: [], shadow: [], names: {} }, 1: { tiles: 0, calls: [], shadow: [], names: {} }, 2: { tiles: 0, calls: [], shadow: [], names: {} } };
      for (const t of k.streamer.loaded().values()) {
        let calls = 0, shadow = 0;
        t.group.traverse((o) => { if (o.isMesh && o.visible) { calls++; if (o.castShadow) shadow++; out[t.lod]!.names[o.name || '?'] = (out[t.lod]!.names[o.name || '?'] ?? 0) + 1; } });
        const e = out[t.lod]!; e.tiles++; e.calls.push(calls); e.shadow.push(shadow);
      }
      return { out, heavy: heavy.slice(0, 10), inst, programs: ((k as unknown as { look: { renderer: { info: { programs?: { name: string; cacheKey: string; usedTimes: number }[] } } } }).look.renderer.info.programs ?? []).map((p) => `${p.name} x${p.usedTimes} ${p.cacheKey.replace(/\s+/g, ' ').slice(0, 2000)}`), census: Object.fromEntries(Object.entries(census).map(([n, e]) => [n, { meshes: e.meshes, shadow: e.shadow, instanced: e.instanced, mats: e.mats.size, maps: e.maps.size, geos: e.geos.size }])) };
    });

    const stages = await page.evaluate(() => {
      const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('ktm:')).map((m) => `${m.name.slice(4)} ${(m.startTime / 1000).toFixed(2)}`).join(', ');
      const sums = new Map<string, { n: number; ms: number; worst: number }>();
      for (const m of performance.getEntriesByType('measure')) if (m.name.startsWith('ktm:tile:')) { const e = sums.get(m.name.slice(9)) ?? { n: 0, ms: 0, worst: 0 }; e.n++; e.ms += m.duration; e.worst = Math.max(e.worst, m.duration); sums.set(m.name.slice(9), e); }
      const first = performance.getEntriesByType('measure').filter((m) => m.name.startsWith('ktm:tile:')).slice(0, 14).map((m) => `${m.name.slice(9)}@${(m.startTime / 1000).toFixed(2)}+${m.duration.toFixed(0)}`).join(' ');
      return `${marks}\n  first tile work: ${first}\n  tile work: ${[...sums].map(([k, e]) => `${k} ${e.n}x ${e.ms.toFixed(0)} ms (worst ${e.worst.toFixed(0)})`).join('; ')}`;
    });
    console.log(`${profile} stages (s): ${stages}`);
    const d = await dump(page);
    const resources = await page.evaluate(() => [
      ...(performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]).map((e) => ({ name: e.name, responseEnd: e.responseEnd, transferSize: e.transferSize })),
      ...(performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((e) => ({ name: e.name, responseEnd: e.responseEnd, transferSize: e.transferSize })),
    ] satisfies Resource[]);
    const heapOf = async () => ((await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576;
    const heapMb = await heapOf();
    const gl = await page.evaluate(() => { const i = (window as unknown as { __ktm: KtmHandle }).__ktm.look.renderer.info.memory; return { geometries: i.geometries, textures: i.textures }; });
    if (profiling) {
      const { profile: cpu } = await cdp.send('Profiler.stop');
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, `${label}-${profile}-cpu.json`), JSON.stringify(cpu));
      printTop(cpu as unknown as { nodes: CpuNode[]; samples: number[]; timeDeltas: number[] });
      const sync = firstSampleOf(cpu as CpuProfile, 'ktmSync');
      if (sync !== undefined) {
        const offsetUs = sync - syncAt * 1000;
        const longs = d.long.filter((l) => l.start >= d.ready!).map((l) => ({ from: l.start, to: l.start + l.duration, label: `${((l.start - d.marks.explore0!) / 1000).toFixed(1)}s ${l.duration.toFixed(0)}ms` }));
        const slowWins = d.frames.flatMap((f, i) => (i > 0 && f.t > d.ready! + 500 && f.t - d.frames[i - 1]!.t > 25 ? [{ from: d.frames[i - 1]!.t, to: f.t }] : [])); // every frame over 25 ms, all together: the steady spikes under the long tasks
        // the frames that cost the main thread more than 2 ms, Explore and Walk together: what the slow tail of the distribution was made of
        const lat0 = await page.evaluate(() => (window as unknown as { __ktm: { latency: { snapshot(): { frame: { t: number[]; v: number[] } } } } }).__ktm.latency.snapshot().frame);
        const inRoute = (t: number) => (t >= d.marks.explore0! && t <= d.marks.explore1!) || (t >= d.marks.walk0! && t <= d.marks.walk1!);
        const tail = lat0.t.flatMap((t, i) => (inRoute(t) && lat0.v[i]! > 2 ? [{ from: t, to: t + lat0.v[i]! }] : []));
        console.log(`what the main-thread frames over 2 ms were made of (Explore and Walk), all together:\n${summedBreakdown(cpu as CpuProfile, offsetUs, tail)}`);
        // the 15 largest costs of a frame, by the route's parts: ms per frame (the first column by the function's own lines, the second with everything it called)
        for (const [name, span] of [['Explore', { from: d.marks.explore0!, to: d.marks.explore1! }], ['Walk', { from: d.marks.walk0!, to: d.marks.walk1! }], ['streaming', { from: d.ready!, to: d.ready! + STREAM_WINDOW_MS }]] as const) {
          const n = d.frames.filter((f) => f.t > span.from && f.t <= span.to).length;
          const c = perFrameCosts(cpu as CpuProfile, offsetUs, span, n, 15);
          const col = (xs: [string, number][]) => xs.map(([k, ms], i) => `${String(i + 1).padStart(2)}. ${ms.toFixed(3).padStart(7)} ms  ${k}`);
          console.log(`the 15 largest costs of a frame, ${name} (${n} frames, ${c.busyMsPerFrame.toFixed(2)} ms of main-thread work per frame in all)\n  by the function's own lines:\n${col(c.self).map((l) => `    ${l}`).join('\n')}\n  with everything it called:\n${col(c.total).map((l) => `    ${l}`).join('\n')}`);
        }
        // each main-thread frame over 16.7 ms in Explore or Walk, one by one: when it was, how long, and the functions it was made of
        const over = lat0.t.flatMap((t, i) => (inRoute(t) && lat0.v[i]! > 16.7 ? [{ from: t, to: t + lat0.v[i]!, label: `${t >= d.marks.walk0! ? 'Walk' : 'Explore'} ${((t - d.marks.explore0!) / 1000).toFixed(1)}s ${lat0.v[i]!.toFixed(1)}ms` }] : []));
        console.log(`each main-thread frame over 16.7 ms in Explore and Walk (${over.length}), with what it was made of:\n${longTaskBreakdown(cpu as CpuProfile, offsetUs, over, 6).join('\n') || '  none'}`);
        console.log(`what the frames over 25 ms were made of, all together:\n${summedBreakdown(cpu as CpuProfile, offsetUs, slowWins)}`);
        console.log(`what each long task was made of (with everything the function called):\n${longTaskBreakdown(cpu as CpuProfile, offsetUs, longs).join('\n')}`);
      }
    }
    await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
    const heapAfterGcMb = await heapOf();

    const lateMarks = await page.evaluate(() => performance.getEntriesByType('mark').filter((e) => e.name.startsWith('ktm:late:')).map((e) => ({ name: e.name, startTime: e.startTime })));
    const late = lateArrivals(lateMarks, d.ready!);
    const m = d.marks;
    const frame = d.ready!;
    // What a player sees runs from the first frame, or, in a build with a loading screen, from the moment the screen is gone: the frames behind it are the loading's, held by the loading figures.
    const playFrom = Math.max(frame, handoffAt);
    // The late parts are held to the moment the player can see: with a loading screen they are all in before it goes (0 s), without one within a second of the first frame.
    const lateAfterScreen = lateArrivals(lateMarks, playFrom);
    const win: Window[] = [{ from: m.explore0!, to: m.explore1! }, { from: m.walk0!, to: m.walk1! }];
    const ex = walkStats(d.frames, [win[0]!]), wk = walkStats(d.frames, [win[1]!]);
    const gap = worstGapAfter(d.frames, playFrom + 500);
    const lt = longTasksAfter(d.long, playFrom);
    // The code the start fetches beyond the first frame's own (the page marks those preloads `data-start`) is the start's, not the first frame's: it is counted with the start.
    const startCode = new Set(await page.evaluate(() => [...document.querySelectorAll('link[data-start]')].map((l) => (l as HTMLLinkElement).href)));
    const firstFrame = (r: Resource) => !startCode.has(r.name);
    const all = bytesBefore(resources, frame, firstFrame);
    const js = bytesBefore(resources, frame, (r) => firstFrame(r) && !isWorld(r) && new URL(r.name).pathname.endsWith('.js'));
    const world = bytesBefore(resources, frame, isWorld);
    const total = bytesBefore(resources, Infinity);
    const trisMedian = (() => { const c = d.frames.filter((f) => f.t > frame + 500).map((f) => f.tris ?? 0).sort((a, b) => a - b); return c.length ? c[Math.floor(c.length / 2)]! : 0; })();
    if (d.secs?.explore0 && d.secs.explore1 && d.secs.walk0 && d.secs.walk1) {
      const per = (a: Secs, b: Secs) => b.names.map((n, i) => [n, (b.ms[i]! - (a.ms[a.names.indexOf(n)] ?? 0)) / Math.max(1, b.frames - a.frames)] as const);
      const ex = new Map(per(d.secs.explore0, d.secs.explore1)), wk = new Map(per(d.secs.walk0, d.secs.walk1));
      const names = [...new Set([...ex.keys(), ...wk.keys()])];
      const sum = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0);
      console.log(`${profile} where the update's time goes, ms per frame (Explore, Walk):\n${names.map((n) => `  ${(ex.get(n) ?? 0).toFixed(3).padStart(7)} ${(wk.get(n) ?? 0).toFixed(3).padStart(7)}  ${n}`).join('\n')}\n  ${sum(ex).toFixed(3).padStart(7)} ${sum(wk).toFixed(3).padStart(7)}  the update in all (the rest of the frame is the draw)`);
    }
    const lat = await page.evaluate(() => (window as unknown as { __ktm: { latency: { snapshot(): Record<'frame' | 'key' | 'drag' | 'wheel' | 'keyRun' | 'dragRun' | 'wheelRun', { t: number[]; v: number[] }> } } }).__ktm.latency.snapshot());
    const spans = { Explore: { from: m.explore0!, to: m.explore1! }, Walk: { from: m.walk0!, to: m.walk1! }, Stream: { from: frame, to: frame + STREAM_WINDOW_MS } };
    const over17 = (s: Span) => between(lat.frame, s).filter((v) => v > 16.7).length;
    const callsMedian = (() => { const c = d.frames.filter((f) => f.t > frame + 500).map((f) => f.draws).sort((a, b) => a - b); return c.length ? c[Math.floor(c.length / 2)]! : 0; })();
    const longestInSwitch = Math.max(0, ...switches.map((s) => (s.ms < 0 ? 0 : longestIn(d.long, s.t0, s.t0 + s.ms + SWITCH_SETTLE_MS))));
    if (errors.length || d.errors.length) console.warn('page errors:', [...errors, ...d.errors]);
    {
      // the interface writes only on change: DOM mutation records per drawn frame; and one draw submission per animation callback (nothing queues a second frame)
      const domPer = (a: string, b: string) => { const f = d.frames.filter((x) => x.t > m[a]! && x.t <= m[b]!).length; return ((d.domAt?.[b] ?? 0) - (d.domAt?.[a] ?? 0)) / Math.max(1, f); };
      const sub = await page.evaluate(() => { const l = (window as unknown as { __ktm: { latency: { callbacks: number; submits: number; maxSubmits: number } } }).__ktm.latency; return { callbacks: l.callbacks, submits: l.submits, max: l.maxSubmits }; });
      console.log(`${profile} DOM mutation records per frame: Explore ${domPer('explore0', 'explore1').toFixed(2)}, Walk ${domPer('walk0', 'walk1').toFixed(2)}; draw submissions per animation callback: ${(sub.submits / Math.max(1, sub.callbacks)).toFixed(2)} on average, ${sub.max} at most (${sub.callbacks} callbacks)`);
      console.log(`${profile} low-latency canvas (desynchronized): ${await page.evaluate(() => { const k = (window as unknown as { __ktm?: { look?: { lowLatency?: boolean } } }).__ktm; return k?.look?.lowLatency === true ? 'honoured by the browser' : 'asked for, not honoured on this platform'; })}`);
      if (flag('dom') || flag('verbose')) console.log(`${profile} what was written most over the whole route (${d.dom ?? 0} records): ${Object.entries(d.domBy ?? {}).sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, n]) => `${n}x ${k}`).join('; ')}`);
    }
    // in every log: a change of the bytes before the first frame then names its files
    console.log(`${profile} world files in before the first frame (bytes on the wire): ${resources.filter((r) => r.responseEnd <= frame && isWorld(r)).map((r) => `${new URL(r.name).pathname.replace(/[0-9a-f]{64}\//, '')} ${r.transferSize}`).join(', ')}`);
    if (flag('verbose')) {
      const early = resources.filter((r) => r.responseEnd <= frame).sort((x, y) => y.transferSize - x.transferSize);
      console.log(`before the first frame, by request (gzip KB): ${early.map((r) => `${(r.transferSize / 1024).toFixed(1)} ${new URL(r.name).pathname.replace(/[0-9a-f]{64}/, '<hash>')}`).join('; ')}`);
    }
    if (flag('verbose')) {
      const slow = d.frames.flatMap((f, i) => (i > 0 && f.t > frame + 500 && f.t - d.frames[i - 1]!.t > 60 ? [`${((f.t - m.explore0!) / 1000).toFixed(1)}s ${(f.t - d.frames[i - 1]!.t).toFixed(0)}ms`] : []));
      console.log(`slow frames (>60 ms): ${slow.join(', ') || 'none'}\nlong tasks: ${d.long.filter((l) => l.start >= frame).map((l) => `${((l.start - m.explore0!) / 1000).toFixed(1)}s ${l.duration.toFixed(0)}ms`).join(', ')}\nswitches: ${switches.map((s) => `${s.ms.toFixed(0)}ms@${((s.t0 - m.explore0!) / 1000).toFixed(1)}s`).join(', ')}`);
      console.log(`long frames (>50 ms) and their scripts:\n${d.loaf.filter((l) => l.start >= frame && l.duration > 50).map((l) => `  ${((l.start - m.explore0!) / 1000).toFixed(1)}s ${l.duration.toFixed(0)}ms: ${l.scripts.filter((s) => s.d > 4).map((s) => `${s.d.toFixed(0)}ms ${s.t}:${s.inv}${s.f ? ` ${s.f}` : ''} ${s.u}@${s.c}`).join(' | ') || 'no script over 4 ms (render or style)'}`).join('\n')}`);
      console.log(`shader programs built after the route began:\n${(d.builds ?? []).map((b) => `  ${((b.t - m.explore0!) / 1000).toFixed(1)}s ${b.what}`).join("\n")}`);
      if (process.env.PERF_KEYS) console.log(`program keys:\n${(d.builds ?? []).flatMap((b) => (b.keys ?? []).map((k) => `KEY ${((b.t - m.explore0!) / 1000).toFixed(1)}s ${b.matched ? 'mesh' : 'none'} ${k}`)).join("\n")}`);
      console.log(`GL calls over 6 ms after the first frame:\n${d.gl.filter((g) => g.t >= frame).map((g) => `  ${((g.t - m.explore0!) / 1000).toFixed(1)}s ${g.d.toFixed(0)}ms ${g.m}${g.bytes ? ` ${(g.bytes / 1048576).toFixed(1)} MB` : ''}${g.w ? ` ${g.w}px` : ''}${g.at ? ` @ ${g.at}` : ''}`).join('\n')}`);
      console.log(`visible meshes by group: ${Object.entries(census).sort((a, b) => b[1].meshes - a[1].meshes).slice(0, 14).map(([n, e]) => `${n} ${e.meshes} (${e.shadow} cast, ${e.instanced} instanced, ${e.mats} materials, ${e.maps} maps, ${e.geos} geometries)`).join('; ')}`);
      console.log(`instanced meshes: ${[...new Set(inst)].join("; ")}`);
      console.log(`programs (${programs.length}):\n${programs.map((p) => `  ${p}`).join("\n")}`);
      console.log(`heaviest geometries: ${heavy.map((h) => `${h.parent}/${h.name} ${h.verts} verts ${h.mb.toFixed(1)} MB [${h.attrs}]`).join('; ') || 'none over 8 MB'}`);
      console.log(`tile draw calls (meshes shown; shadow pass in brackets): ${[0, 1, 2].map((l) => `lod ${l}: ${drawn[l]!.tiles} tiles, max ${Math.max(0, ...drawn[l]!.calls)} [${Math.max(0, ...drawn[l]!.shadow)}], meshes ${JSON.stringify(drawn[l]!.names)}`).join('; ')}`);
    }
    // A repeat visit: the same browser opens the page again (its own cache, and the cache worker where the build has one).
    let repeat = { paintMs: -1, loadedS: -1, bytes: 0 };
    if (!flag('no-repeat')) {
      const again = await repeatVisit(page, cdp, url, start, profile, flag('repeat-profile'));
      repeat = { paintMs: again.paintMs, loadedS: again.loadedS, bytes: again.bytesToLoaded };
    }
    return {
      label, profile, gpu, viewport: `${w}x${h}`, dpr, hardware, firstFrameS: frame / 1000,
      paintMs: firstVisit.paintMs, htmlMs: firstVisit.htmlMs, handoffS: firstVisit.handoffS, loadedS: firstVisit.loadedS, bytesToLoaded: firstVisit.bytesToLoaded, startTiles: firstVisit.startTiles,
      afterStartTiles: firstVisit.startTilesAdded, afterOtherTiles: firstVisit.otherTilesAdded, afterModules: firstVisit.modules, afterLateParts: firstVisit.lateParts,
      afterWorstFrameMs: firstVisit.worstFrameMs, afterFramesOver50: firstVisit.framesOver50, afterLongTasks: firstVisit.longTasks,
      repeatPaintMs: repeat.paintMs, repeatLoadedS: repeat.loadedS, repeatBytes: repeat.bytes,
      routeMs: routeBench?.searchMs ?? -1, routePackMs: routeBench?.packMs ?? -1, routeNodes: routeBench?.nodes ?? 0,
      bytesBeforeFirstFrame: all.bytes, coreJsBeforeFirstFrame: js.bytes, worldBeforeFirstFrame: world.bytes, requestsBeforeFirstFrame: all.requests,
      exploreFps: ex.fps, walkFps: wk.fps, worstFrameMs: gap.worstMs, slowFrames: gap.slow,
      longTasks: lt.count, longTaskWorstMs: lt.worstMs, longTaskMs: lt.totalMs,
      heapMb, heapAfterGcMb, geometries: gl.geometries, textures: gl.textures, maxGeometries: d.geoMax,
      switchWalkMs: toWalk.ms, switchExploreMs: toExplore.ms, switchDriveMs: toDrive.ms, switchLongTaskMs: longestInSwitch,
      bytesTotal: total.bytes,
      tileDrawsLod0: Math.max(0, ...drawn[0]!.calls), tileDrawsLod1: Math.max(0, ...drawn[1]!.calls), tileDrawsLod2: Math.max(0, ...drawn[2]!.calls),
      drawsPerFrame: callsMedian, trisPerFrame: trisMedian,
      ...(() => {
        // the core view (Walk in Asan), and the uploads and allocation of the Explore and Walk frames
        const core = viewFigures(d.frames, spans.Walk), ex = viewFigures(d.frames, spans.Explore);
        return { coreDraws: core.draws, coreTris: core.tris, uploadP95Ms: Math.max(core.uploadP95Ms, ex.uploadP95Ms), uploadMaxMs: Math.max(core.uploadMaxMs, ex.uploadMaxMs), allocKbWalk: core.allocKbPerFrame, allocKbExplore: ex.allocKbPerFrame };
      })(),
      lateAt: late.at, lateWorstS: lateAfterScreen.worstS,
      gapExploreMax: ex.worstMs, gapWalkMax: wk.worstMs, mainOver17Explore: over17(spans.Explore), mainOver17Walk: over17(spans.Walk),
      ...mainFields(lat.frame, spans), ...inputFields(lat, frame),
    };
  } finally { await browser.close(); }
}

interface CpuNode { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }
/** What the main thread did while the loading screen stood: each 400 ms of the page's time, with the functions that took it (and everything they called). */
async function printTimeline(page: Page, profile: CpuProfile, name = 'load'): Promise<void> {
  const out = opt('profile-out');
  if (out) writeFileSync(`${out}-${name}.cpuprofile`, JSON.stringify(profile));
  const sync = firstSampleOf(profile, 'ktmSync');
  const d = await page.evaluate(() => ({ at: (window as unknown as { __syncAt?: number }).__syncAt ?? -1, loaded: performance.getEntriesByName('ktm:loaded', 'mark')[0]?.startTime ?? 0 }));
  if (sync === undefined || d.at < 0) { console.log('timeline: no sync mark'); return; }
  const windows: { from: number; to: number; label: string }[] = [];
  for (let t = 0; t < d.loaded; t += 400) windows.push({ from: t, to: t + 400, label: `${(t / 1000).toFixed(1)}-${((t + 400) / 1000).toFixed(1)} s` });
  const lines = longTaskBreakdown(profile, sync - d.at * 1000, windows, 6);
  const busy = lines.reduce((n, l) => n + Number(/(\d+) ms busy/.exec(l)?.[1] ?? 0), 0);
  console.log(`timeline of the load (the thread busy for ${busy} ms of ${(d.loaded / 1000).toFixed(2)} s):\n${lines.join('\n')}`);
}

function printTop(profile: { nodes: CpuNode[]; samples: number[]; timeDeltas: number[] }): void {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  const file = new Map<string, number>();
  profile.samples.forEach((id, i) => {
    const n = byId.get(id); if (!n) return;
    const dt = profile.timeDeltas[i] ?? 0;
    const cf = n.callFrame;
    const key = `${cf.functionName || '(anonymous)'} ${cf.url.split('/').pop() ?? ''}:${cf.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + dt);
    const f = cf.url.split('/').pop() || cf.functionName || '(native)';
    file.set(f, (file.get(f) ?? 0) + dt);
  });
  const top = (m: Map<string, number>, k: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([name, us]) => `  ${(us / 1000).toFixed(0).padStart(7)} ms  ${name}`).join('\n');
  console.log(`main-thread self time by function:\n${top(self, 30)}\nby file:\n${top(file, 8)}`);
}

async function valleyRuns(url: string): Promise<ValleyResult[]> {
  const only = opt('profile') as Profile | undefined;
  const out: ValleyResult[] = [];
  for (const profile of (only ? [only] : ['desktop', 'phone']) as Profile[]) {
    const runs = Number(opt('runs') ?? 1);
    const all: ValleyResult[] = [];
    for (let i = 0; i < runs; i++) {
      let r: ValleyResult | undefined;
      for (let attempt = 0; attempt < 3 && !r; attempt++) {
        const lost0 = upstream.lost;
        try { r = await valleyRoute(url, profile); } catch (e) { console.warn(`${profile} run failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}${attempt < 2 ? '; trying again' : ''}`); }
        if (r && upstream.lost > lost0 && attempt < 2) { console.warn(`${profile} run lost ${upstream.lost - lost0} object(s) to the bucket's throttling (it measured an emptier world); running it again`); r = undefined; await sleep(20); }
      }
      if (upstream.throttled > 0) console.log(`${profile}: the bucket throttled ${upstream.throttled} request(s) so far (asked again), ${upstream.lost} never answered`);
      if (!r) throw new Error(`the ${profile} route did not complete`);
      all.push(r);
      console.log(`${profile} run ${i + 1}/${runs}: first frame ${r.firstFrameS.toFixed(2)} s, explore ${r.exploreFps.toFixed(1)} fps, walk ${r.walkFps.toFixed(1)} fps, worst ${r.worstFrameMs.toFixed(0)} ms, long tasks ${r.longTasks}, heap ${r.heapMb.toFixed(0)} MB, before first frame ${(r.bytesBeforeFirstFrame / 1024).toFixed(0)} KB`);
    }
    out.push(medianValley(all));
  }
  return out;
}

// ---- same-view frames --------------------------------------------------------------------------------------------------
/** What one frame of the view on screen costs: the GL draw calls and triangles it issues (median of the last second's frames), the main-thread time of those frames, and what the scene holds. */
async function coreView(page: Page): Promise<string> {
  await sleep(1.2);
  const r = await page.evaluate(() => {
    type O = { visible: boolean; isMesh?: boolean; isInstancedMesh?: boolean; castShadow?: boolean; matrixAutoUpdate: boolean; matrixWorldAutoUpdate?: boolean; children: O[]; name: string };
    const w = window as unknown as { __perf: { frames: { t: number; draws: number; tris?: number }[] }; __ktm: { scene: O; latency: { snapshot(): { frame: { t: number[]; v: number[] } } } } };
    const now = performance.now(), last = w.__perf.frames.filter((f) => f.t > now - 1000);
    const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0; };
    const lat = w.__ktm.latency.snapshot().frame, ms = lat.v.filter((_, i) => lat.t[i]! > now - 1000).sort((a, b) => a - b);
    let nodes = 0, meshes = 0, casters = 0, instanced = 0, auto = 0, hidden = 0;
    const groups: Record<string, number> = {};
    const walk = (o: O, path: string, depth: number): void => { nodes++; if (o.matrixAutoUpdate) auto++; if (!o.visible) { hidden++; return; } const here = depth <= 3 ? `${path}/${(o.name || 'node').replace(/x\d+_y\d+/g, 'tile').replace(/-\d+$/, '')}` : path; if (o.isMesh) { meshes++; if (o.castShadow) casters++; if (o.isInstancedMesh) instanced++; groups[here] = (groups[here] ?? 0) + 1; } for (const c of o.children) walk(c, here, depth + 1); };
    walk(w.__ktm.scene, '', 0);
    const top = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k} ${n}`).join('; ');
    const dr = last.map((f) => f.draws).sort((a, b) => a - b);
    const kk = w.__ktm as unknown as { camera: { position: { x: number; y: number; z: number } }; vehicles?: unknown[] };
    const cam = `camera at ${kk.camera.position.x.toFixed(0)}, ${kk.camera.position.y.toFixed(0)}, ${kk.camera.position.z.toFixed(0)}; ${kk.vehicles?.length ?? '?'} vehicles in the world`;
    return { cam, top, drawSpread: `${dr[0] ?? 0} / ${dr[Math.floor(dr.length / 2)] ?? 0} / ${dr[dr.length - 1] ?? 0} over ${dr.length} frames`, draws: med(last.map((f) => f.draws)), tris: med(last.map((f) => f.tris ?? 0)), p50: ms[Math.floor(ms.length * 0.5)] ?? 0, p95: ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))] ?? 0, nodes, meshes, casters, instanced, auto, hidden };
  });
  return `${r.draws.toFixed(0)} draw calls (per frame, min / median / max: ${r.drawSpread}; ${r.cam}), ${(r.tris / 1000).toFixed(0)}k triangles, main thread ${r.p50.toFixed(2)} ms (p50) ${r.p95.toFixed(2)} ms (p95); scene: ${r.nodes} nodes (${r.auto} with an automatic matrix, ${r.hidden} hidden), ${r.meshes} meshes shown (${r.casters} cast a shadow, ${r.instanced} instanced)${flag('census') ? `\n  meshes by group: ${r.top}\n  draw calls by owner:\n${await drawOwners(page)}` : ''}`;
}

/** Draw calls per frame by what owns them (the groups up to three levels above the mesh), split into the camera's pass and the shadow pass: a hook on every mesh counts the calls over about 40 frames. */
async function drawOwners(page: Page): Promise<string> {
  const out = await page.evaluate(async () => {
    type O = { isMesh?: boolean; name: string; type: string; children: O[]; parent: O | null; __hooked?: boolean; onBeforeRender: () => void; onBeforeShadow: () => void };
    const w = window as unknown as { __ktm: { scene: O; latency: { submits: number } }; __perf: { frames: unknown[] }; __owners?: Record<string, { main: number; shadow: number }> };
    const counts = (w.__owners ??= {});
    for (const k of Object.keys(counts)) delete counts[k];
    const keyOf = (o: O) => { const a: string[] = []; for (let p: O | null = o.parent; p && a.length < 5; p = p.parent) a.unshift((p.name || p.type || 'node').replace(/x\d+_y\d+/g, 'tile').replace(/-\d+$/, '')); return `${a.slice(-4).join('/')} > ${(o.name || o.type || 'mesh').replace(/-\d+$/, '')}`; };
    const hook = (o: O): void => {
      if (o.isMesh && !o.__hooked) {
        o.__hooked = true;
        const key = keyOf(o), main = o.onBeforeRender, shadow = o.onBeforeShadow;
        o.onBeforeRender = function (this: O, ...a: []) { (counts[key] ??= { main: 0, shadow: 0 }).main++; return (main as (...x: unknown[]) => void).apply(this, a); };
        o.onBeforeShadow = function (this: O, ...a: []) { (counts[key] ??= { main: 0, shadow: 0 }).shadow++; return (shadow as (...x: unknown[]) => void).apply(this, a); };
      }
      for (const c of o.children) hook(c);
    };
    hook(w.__ktm.scene);
    // how many times the renderer is asked to draw (the scene, then the passes of the lens) per frame the game submitted
    const rr = (w.__ktm as unknown as { look: { renderer: { render: (...a: unknown[]) => void } } }).look.renderer, orig = rr.render;
    let renders = 0;
    rr.render = function (this: unknown, ...a: unknown[]) { renders++; return orig.apply(this, a); };
    const n0 = w.__ktm.latency.submits; // the frames the game submitted (not the display's)
    await new Promise((r) => setTimeout(r, 700));
    rr.render = orig;
    const frames = Math.max(1, w.__ktm.latency.submits - n0);
    const all = Object.entries(counts).map(([key, e]) => ({ key, main: e.main / frames, shadow: e.shadow / frames })).sort((x, y) => y.main + y.shadow - (x.main + x.shadow));
    const rest = all.slice(40).reduce((a, r) => ({ main: a.main + r.main, shadow: a.shadow + r.shadow }), { main: 0, shadow: 0 });
    // the same by what kind of thing owns the draws: the figure of a vehicle, the hero, the crowd, props, tiles, the rest
    const kindOf = (k: string) => (/vehicle-/.test(k) ? 'vehicles' : /puppet-hero|hero /.test(k) ? 'the hero' : /pedestrian|puppet/.test(k) ? 'people' : /props:|prop/.test(k) ? 'props' : /tile|page|terrain|buildings|roads|water/.test(k) ? 'tiles' : /airfield|plane|bird|pigeon/.test(k) ? 'air' : 'the rest');
    const kinds = new Map<string, { main: number; shadow: number }>();
    for (const r of all) { const e = kinds.get(kindOf(r.key)) ?? { main: 0, shadow: 0 }; e.main += r.main; e.shadow += r.shadow; kinds.set(kindOf(r.key), e); }
    const byKind = [...kinds].sort((x, y) => y[1].main + y[1].shadow - (x[1].main + x[1].shadow)).map(([k, e]) => ({ key: `BY KIND: ${k}`, ...e }));
    return [{ key: `(renderer.render calls per submitted frame, over ${frames} frames; the counts below are per frame)`, main: renders / frames, shadow: 0 }, ...byKind, ...all.slice(0, 40), { key: `(${Math.max(0, all.length - 40)} more owners)`, ...rest }];
  });
  return out.map((r) => `    ${(r.main + r.shadow).toFixed(0).padStart(5)} draws per frame (${r.main.toFixed(0)} camera pass, ${r.shadow.toFixed(0)} shadow pass)  ${r.key}`).join('\n');
}

/** The two review frames at 1920x1080: Explore over the core (Basantapur) and Walk in Asan, as a player sees them after the world has settled. */
async function frames(url: string, dir: string): Promise<void> {
  const browser = await launch(flag('headless'));
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await context.addInitScript(RECORDER);
    const page = await context.newPage();
    const at = lonLatToLocal(85.3103, 27.7066); // Asan
    await page.goto(`${url}${PAGE}&freeze=1#-6169,-463,300,45,20`); // the clock frozen at 12:00: the sun does not move while the world settles
    await page.waitForFunction(() => (window as unknown as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 300_000 });
    await sleep(Number(opt('settle') ?? 25)); // the ring, the props and the paper rise have all had time to arrive
    mkdirSync(resolve(dir), { recursive: true });
    await page.screenshot({ path: join(resolve(dir), 'explore-core.png') });
    console.log(`core view, Explore: ${await coreView(page)}`);
    // Walk where the street is open (Basantapur Durbar Square); a spot in Asan's alleys puts the chase camera inside a wall by a metre or two, run to run
    void at;
    await page.evaluate(([x, z]) => (window as unknown as { __ktm: KtmHandle }).__ktm.director.flyTo({ x, z, dist: 120, tilt: 45, heading: 20 }, 0.5), [-6169, -463] as const);
    await sleep(2);
    await page.evaluate(() => (window as unknown as { __ktm: KtmHandle }).__ktm.toWalk());
    await sleep(3);
    await sleep(Number(opt('settle') ?? 25) / 2);
    console.log(await page.evaluate(() => { const k = (window as unknown as { __ktm: { player: { position: { x: number; y: number; z: number } }; streamer: { loaded(): Map<string, { lod: number }> }; camera: { position: { x: number; y: number; z: number } } } }).__ktm; const lod0 = [...k.streamer.loaded()].filter(([, t]) => t.lod === 0).map(([id]) => id).join(' '); const f = (p: { x: number; y: number; z: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`; return `hero ${f(k.player.position)} camera ${f(k.camera.position)} lod0 tiles: ${lod0}`; }));
    await page.screenshot({ path: join(resolve(dir), 'walk-core.png') });
    console.log(`core view, Walk: ${await coreView(page)}`);
    console.log(`frames: ${resolve(dir)}/{explore-core,walk-core}.png`);
  } finally { await browser.close(); }
}

// ---- the first frame, then the full tiles -------------------------------------------------------------------------------
type StreamHandle = { __ktm: { streamer: { loaded(): Map<string, { lod: number; preview?: boolean }> } } };
/** Explore over the core as a person opens it (lean: the first frame stands on the tile's LOD-1 variants), at the first frame, when the ring of variants is up, and when every tile is at full detail. */
async function lod1Frames(url: string, dir: string): Promise<void> {
  const browser = await launch(flag('headless'));
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await context.addInitScript(RECORDER); // a person's visit: the game streams as it does for one (the capture hook's full ring is off)
    const page = await context.newPage();
    const out = resolve(dir);
    mkdirSync(out, { recursive: true });
    const tiles = () => page.evaluate(() => { const l = (window as unknown as StreamHandle).__ktm?.streamer.loaded(); return l ? [...l.values()].map((t) => (t.preview ? 'preview' : `lod${t.lod}`)) : []; });
    await page.goto(`${url}${PAGE}#-6169,-463,300,45,20`, { waitUntil: 'commit' });
    await page.waitForFunction(() => (window as unknown as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 300_000, polling: 20 });
    await page.screenshot({ path: join(out, 'first-frame.png') });
    console.log(`first frame: ${(await tiles()).join(' ')}`);
    // the ring of variants: every tile there is, none yet at full detail, caught as it stands
    let ring = false;
    for (let i = 0; i < 400 && !ring; i++) {
      const t = await tiles();
      if (t.length >= 3 && t.every((k) => k === 'preview')) { await page.screenshot({ path: join(out, 'lod1-ring.png') }); console.log(`ring: ${t.join(' ')}`); ring = true; } else if (t.includes('lod0')) break;
      await sleep(0.02);
    }
    if (!ring) console.log('ring: no frame with every tile a variant and none full (the full tile was quicker)');
    await sleep(Number(opt('settle') ?? 25)); // the full tiles, the props and the paper rise have all had time to arrive
    await page.screenshot({ path: join(out, 'full.png') });
    console.log(`settled: ${(await tiles()).join(' ')}\nframes: ${out}/{first-frame,lod1-ring,full}.png`);
  } finally { await browser.close(); }
}

// ---- Walk to Drive ---------------------------------------------------------------------------------------------------
/** A page that stands the hero in Basantapur on foot, with parked vehicles near: no card, no capture hook. */
const DRIVE_PAGE = '/?tile=x14_y17&x=-6169&z=-463&t=12:00&weather=clear&date=2026-02-01&tihar=0';

interface DriveRun { kind: 'warm' | 'cold'; switchMs: number; longestTaskMs: number; longTasks: number; physicsReadyBefore: boolean; walkedFromM: number; drivenM: number }
type DriveHandle = { vehicles: { position: { x: number; y: number; z: number }; yaw: number; type: string }[]; player: { position: { x: number; y: number; z: number }; teleport(x: number, y: number, z: number): void; heading: number }; follow: { yaw: number; snap(): void }; physics?: { isReady?: boolean; started?: boolean } };

/**
 * Press E beside a parked vehicle and time how long until the hero is driving it (and the longest main-thread task inside that window).
 * `warm`: the hero walks up to it from 14 m, so the physics has been loading since he came within 10 m; `cold`: he is set down beside
 * it and presses E at once. Both start from a fresh page.
 */
async function driveRun(url: string, kind: 'warm' | 'cold', profile: Profile): Promise<DriveRun> {
  const p = PROFILES[profile];
  const browser = await launch(flag('headless'));
  try {
    const ci = flag('ci');
    const [w, h, dpr] = ci ? (profile === 'desktop' ? [960, 540, 1] : [p.w, p.h, 1]) : [p.w, p.h, p.dpr];
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await context.addInitScript(RECORDER);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (p.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    if (p.net) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 }); }
    await page.goto(`${url}${DRIVE_PAGE}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => (window as unknown as { __perf?: { ready: number | null } }).__perf?.ready != null, null, { timeout: Number(opt('timeout') ?? 300) * 1000, polling: 100 });
    await sleep(Number(opt('settle') ?? 8)); // the first street fills in
    // The hero is set down `m` metres behind the vehicle nearest him, on the line it is parked along (the street), facing it.
    const setDown = (m: number) => page.evaluate((from) => {
      const k = (window as unknown as { __ktm: DriveHandle }).__ktm;
      const here = k.player.position;
      const v = [...k.vehicles].sort((a, b) => Math.hypot(a.position.x - here.x, a.position.z - here.z) - Math.hypot(b.position.x - here.x, b.position.z - here.z))[0]!;
      const yaw = v.yaw;
      k.player.teleport(v.position.x - Math.sin(yaw) * from, v.position.y + 0.6, v.position.z - Math.cos(yaw) * from);
      k.player.heading = yaw; k.follow.yaw = yaw + Math.PI; k.follow.snap(); // W walks the way the camera looks
    }, m);
    // Wait until the main thread has been free of long tasks for a while: the tiles around the new place are in, so the switch is not measured against them.
    const quiet = async (forMs: number) => {
      const end = Date.now() + 60_000;
      while (Date.now() < end) {
        const since = await page.evaluate(() => { const l = (window as unknown as { __perf: Dump }).__perf.long; const last = l[l.length - 1]; return last ? performance.now() - (last.start + last.duration) : 1e9; });
        if (since > forMs) return;
        await sleep(0.2);
      }
    };
    const walkedFromM = kind === 'warm' ? 14 : 1.5;
    await setDown(40); // outside the 10 m in which the physics starts to load
    await quiet(4000);
    await setDown(walkedFromM);
    const near = () => page.evaluate(() => {
      const k = (window as unknown as { __ktm: DriveHandle }).__ktm;
      const here = k.player.position;
      return Math.min(...k.vehicles.map((v) => Math.hypot(v.position.x - here.x, v.position.z - here.z)));
    });
    if (kind === 'warm') {
      await page.keyboard.down('w');
      const until = Date.now() + 20_000;
      while ((await near()) > 2.4 && Date.now() < until) await sleep(0.05);
      await page.keyboard.up('w');
    }
    const readyBefore = await page.evaluate(() => { const ph = (window as unknown as { __ktm: DriveHandle }).__ktm.physics; return ph?.isReady ?? true; });
    const t0 = await page.evaluate(() => performance.now());
    await page.keyboard.press('e');
    const ms = await page.evaluate(async (start) => {
      const dbg = () => (window as unknown as { __ktmDebug: { driving: unknown } }).__ktmDebug.driving;
      while (!dbg() && performance.now() - start < 20_000) await new Promise((r) => setTimeout(r, 1));
      return dbg() ? performance.now() - start : -1;
    }, t0);
    // the vehicle must also drive: W held for 1.5 s moves it
    const at = () => page.evaluate(() => { const v = (window as unknown as { __ktm: DriveHandle }).__ktm.vehicles.find((q) => (q as { occupied?: boolean }).occupied); return v ? [v.position.x, v.position.z] : [0, 0]; });
    const from = await at();
    await page.keyboard.down("w"); await sleep(1.5); await page.keyboard.up("w");
    const to = await at();
    const drivenM = Math.hypot(to[0]! - from[0]!, to[1]! - from[1]!);
    await sleep(0.3);
    const d = await dump(page);
    const inWindow = d.long.filter((l) => l.start + l.duration >= t0 && l.start <= t0 + Math.max(ms, 0) + 300);
    if (flag('verbose')) {
      const stages = await page.evaluate(() => performance.getEntriesByType('measure').filter((m) => m.name.startsWith('ktm:physics')).map((m) => `${m.name.slice(4)} @${(m.startTime).toFixed(0)} +${m.duration.toFixed(0)}`).join(', '));
      console.log(`${kind}: E at ${t0.toFixed(0)}; long tasks in the window: ${inWindow.map((l) => `${(l.start - t0).toFixed(0)}+${l.duration.toFixed(0)}`).join(', ') || 'none'}; ${stages || 'no physics stages'}`);
    }
    return { kind, switchMs: ms, longestTaskMs: Math.max(0, ...inWindow.map((l) => l.duration)), longTasks: inWindow.length, physicsReadyBefore: readyBefore, walkedFromM, drivenM };
  } finally { await browser.close(); }
}

// ---- main ------------------------------------------------------------------------------------------------------------
if (!flag('no-build')) build();
const dist = opt('dist') ? resolve(opt('dist')!) : join(root, 'apps/game/dist');
if (!existsSync(join(dist, 'index.html'))) throw new Error(`no build at ${dist}`);
const world = worldDir();
console.log(`world: ${world}`);
const server = serve(dist, world);
if (flag('serve')) {
  // the build and the world as the route sees them, until the process is stopped: for a look by hand at the same frames
  console.log(`serving ${server.url}/ (stop with Ctrl-C)`);
  await new Promise<never>(() => undefined);
}
try {
  const shotOut = opt('shot');
  if (opt('lod1-frames')) await lod1Frames(server.url, opt('lod1-frames')!);
  else if (opt('frames')) await frames(server.url, opt('frames')!);
  else if (shotOut) await shot(server.url, shotOut);
  else if (opt('route') === 'drive') {
    const profile = (opt('profile') ?? 'desktop') as Profile;
    const runs = Number(opt('runs') ?? 1);
    const rows: DriveRun[] = [];
    for (const kind of ['warm', 'cold'] as const) for (let i = 0; i < runs; i++) rows.push(await driveRun(server.url, kind, profile));
    const line = (r: DriveRun) => `| ${r.kind} | ${r.walkedFromM} m | ${r.physicsReadyBefore ? 'yes' : 'no'} | ${r.switchMs < 0 ? 'never' : `${r.switchMs.toFixed(0)} ms`} | ${r.longestTaskMs.toFixed(0)} ms (${r.longTasks}) | ${r.drivenM.toFixed(1)} m |`;
    const text = `| E pressed | hero started | physics up before E | Walk to Drive | longest task in the switch (count) | driven in the next 1.5 s |\n| --- | --- | --- | --- | --- | --- |\n${rows.map(line).join('\n')}`;
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, `${label}-drive-${profile}.json`), `${JSON.stringify(rows, null, 2)}\n`);
    writeFileSync(join(outDir, `${label}-drive-${profile}.md`), `${text}\n`);
    console.log(`\n${text}\n\nsaved to ${outDir}/${label}-drive-${profile}.{json,md}`);
  } else if (opt('route') !== 'legacy') {
    const results = await valleyRuns(server.url);
    const budgets = JSON.parse(readFileSync(join(HERE, 'budgets.json'), 'utf8')) as Budgets;
    mkdirSync(outDir, { recursive: true });
    let failed = false;
    for (const r of results) {
      writeFileSync(join(outDir, `${label}-${r.profile}.json`), `${JSON.stringify(r, null, 2)}\n`);
      const note = Number(opt('runs') ?? 1) > 1 ? `median of ${opt('runs')} runs` : '1 run';
      writeFileSync(join(outDir, `${label}-${r.profile}.md`), `${valleyTable(r)}\n\n${r.gpu}, ${r.viewport} at DPR ${r.dpr}, ${r.profile} profile, ${note}\n`);
      console.log(`\n${valleyTable(r)}\n\n${report(r, budgets)}`);
      const over = violations(r, budgets);
      if (over.length) { failed = true; console.log(`\n${r.profile}: OVER the limit held today: ${over.map((c) => `${c.name} ${c.value.toFixed(1)} ${c.unit} (limit ${c.limit})`).join('; ')}`); }
      const unmet = gaps(r, budgets).filter((c) => !c.ok && (r.hardware || !c.hardwareOnly));
      if (unmet.length) console.log(`${r.profile}: owner targets not met yet: ${unmet.map((c) => c.name).join(', ')}`);
    }
    if (flag('check') && failed) { console.error('\nperf: a figure is past its limit'); server.stop(); process.exit(1); }
  } else {
    const runs = Number(opt('runs') ?? 1);
    const all: Result[] = [];
    for (let i = 0; i < runs; i++) {
      if (runs > 1) console.log(`\nrun ${i + 1} of ${runs}`);
      let r: Result | undefined;
      // A browser that dies mid-route (a closed window on a shared desktop) costs one retry, not the whole series.
      for (let attempt = 0; attempt < 2 && !r; attempt++) {
        try { r = await legacyRoute(server.url); } catch (e) { console.warn(`run failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}${attempt === 0 ? '; trying again' : ''}`); }
      }
      if (!r) throw new Error('the route did not complete');
      all.push(r);
      if (runs > 1) console.log(`run ${i + 1}: first frame ${r.firstFrameS.toFixed(2)} s, walk ${r.walkFps.toFixed(1)} fps, worst ${r.worstFrameMs.toFixed(0)} ms, >33 ms ${r.slowFrames}, long tasks ${r.longTasks} (${r.longTaskMs.toFixed(0)} ms), pause ${r.pauseFps.toFixed(1)} fps, heap ${r.heapMb.toFixed(0)} MB`);
    }
    const r = median(all);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, `${label}.json`), `${JSON.stringify(r, null, 2)}\n`);
    const note = runs > 1 ? `median of ${runs} runs` : '1 run';
    writeFileSync(join(outDir, `${label}.md`), `${table(r)}\n\n${r.gpu}, ${r.viewport} at DPR 1, ${note}\n`);
    console.log(`\n${table(r)}\n\n${r.gpu}, ${r.viewport} at DPR 1, ${note}; saved to ${outDir}/${label}.{json,md}`);
  }
} finally { server.stop(); }
process.exit(0);
