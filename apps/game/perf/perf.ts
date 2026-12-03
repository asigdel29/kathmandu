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
//   bun run perf -- --cpuprofile       print where the main thread spends its time on the valley route (top self-time)
//   bun run perf -- --shot dist/perf/x14_y17-after.png     a 1920x1080 frame of x14_y17 (restart(); step(3.2)), no route
//   bun run perf -- --frames dir [--settle 25]   the review frames at 1920x1080: Explore over the core and Walk in Asan, as a player sees them
//   bun run perf -- --lod1-frames dir [--settle 25]   the same Explore view as a player's first frame draws it (the tile's LOD-1 variants), then the ring of variants, then once the full tiles have arrived
//
// PERF_KEYS=1 adds the cache keys of the programs built; PERF_QUERY=dynres=0 runs the route with the dynamic resolution off (a resolution step resizes the canvas: 50 to 100 ms on a busy GPU).
// Options: --tile-encoding identity (serve the tile files plain, as the bucket did before they were uploaded gzipped), --root <repo> (measure another checkout, e.g. a worktree of main), --world <dir> (tiles and manifest, default
// KTM_WORLD_DIR, else <repo>/dist, else the one-tile fixture), --world-url <base> (tiles and manifest from a published
// bucket instead), --size 1280x720 (legacy route), --runs N (the median of N), --no-build, --headless, --verbose.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type CDPSession, type Page } from '@playwright/test';
import { firstSampleOf, longTaskBreakdown, summedBreakdown, type CpuProfile } from './cpuTop.ts';
import { lonLatToLocal, tileIndexAt } from '@ktm/geo';
import { gaps, lateArrivals, longestIn, longTasksAfter, medianValley, report, valleyCompare, valleyTable, violations, worstGapAfter, type Budgets, type Profile, type ValleyResult } from './budget.ts';
import { loadFigures, type LoadFigures, type TileRecord } from './loading.ts';
import { HOME_VIEW } from '../src/camera/view.ts';
import { desiredTiles } from '../src/world/rings.ts';
import { startSetOf } from '../src/world/startSet.ts';
import { bytesBefore, compare, drawRate, isWorld, longTaskTotals, median, SETTLE_S, table, walkStats, type FrameSample, type LongTask, type Resource, type Result, type Window } from './summary.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name: string) => args.includes(`--${name}`);

/** The route, in seconds: stand behind the controls card, walk, pause, resume and walk, stand. 60 s in all. */
export const ROUTE = { card: 5, walk: 20, pause: 10, stand: 5 } as const;
// The weather, the date and the festival are pinned (and the live feeds are not used for the weather), so a run does not wait on the network or change with the day.
const PAGE = `/?t=12:00&weather=clear&date=2026-02-01&tihar=0${process.env.PERF_QUERY ? `&${process.env.PERF_QUERY}` : ''}`; // PERF_QUERY=dynres=0 adds a query (the route without the dynamic resolution's resizes)
// The spec's QA frame (docs/runbooks/look.md): the weather, the date and the festival are pinned, so nothing live changes the picture.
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
const TILES_GZIPPED = (opt('tile-encoding') ?? 'gzip') !== 'identity';
const onWire = (path: string, ext: string): boolean => COMPRESSED.has(ext) || (TILES_GZIPPED && path.startsWith('/world/tiles/'));
const stripHash = (p: string) => p.replace(/^(\/world\/(?:tiles|heroes)\/[^/]+)\/[0-9a-f]{64}\//, '$1/');
/** What the hosts say about caching: a file named by its hash (the game's code, a tile, a hero) never changes; the page and the manifest are asked again every time. */
const cacheControl = (path: string): string => (/\/assets\/|\/[0-9a-f]{64}\//.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');

function serve(dist: string, world: string): { url: string; stop: () => void } {
  const gz = new Map<string, Uint8Array>();
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const path = decodeURIComponent(new URL(req.url).pathname);
      if (path.startsWith('/world/') && opt('world-url')) {
        // Tiles and the manifest from a published bucket: forwarded, then compressed the way a local file would be.
        // `--world-cache <dir>` keeps what the bucket sent (the bucket rate-limits a run that repeats itself; a kept file also takes the internet out of the figures).
        const ext = extname(path);
        const keep = opt('world-cache') ? join(resolve(opt('world-cache')!), path.replace(/[^\w.-]/g, '_')) : undefined;
        let raw: Uint8Array<ArrayBuffer>, encoded: boolean;
        if (keep && existsSync(keep)) {
          raw = new Uint8Array(readFileSync(keep)); encoded = existsSync(`${keep}.gz`);
        } else {
          const up = await fetch(`${opt('world-url')!.replace(/\/+$/, '')}${path.slice('/world'.length)}`, { headers: { 'Accept-Encoding': 'gzip' } });
          if (!up.ok) return new Response(null, { status: up.status });
          raw = new Uint8Array(await up.arrayBuffer());
          encoded = up.headers.get('content-encoding') === 'gzip';
          if (keep) { mkdirSync(dirname(keep), { recursive: true }); writeFileSync(keep, raw); if (encoded) writeFileSync(`${keep}.gz`, ''); }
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
  const P = window.__perf = { frames: [], long: [], loaf: [], ready: null, marks: {}, draws: 0, errors: [] };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const o = C.prototype[m];
      if (o) C.prototype[m] = function () { P.draws++; return o.apply(this, arguments); };
    }
  }
  let seen = 0;
  // GL calls that stalled the main thread (a buffer or texture upload, a program link): what they were and how long they took.
  P.gl = [];
  for (const C of [window.WebGL2RenderingContext]) {
    if (!C) continue;
    for (const m of ['bufferData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'generateMipmap', 'linkProgram', 'getProgramInfoLog', 'getShaderInfoLog', 'compileShader']) {
      const o = C.prototype[m];
      if (!o) continue;
      C.prototype[m] = function () {
        const t = performance.now(); const r = o.apply(this, arguments); const d = performance.now() - t;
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
  const loop = (t) => { P.frames.push({ t, draws: P.draws - seen }); seen = P.draws; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push({ start: e.startTime, duration: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch (e) { P.errors.push(String(e)); }
  // Long animation frames name the scripts that ran in them (with --readable the build keeps its function names).
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.loaf.push({ start: e.startTime, duration: e.duration, block: e.blockingDuration, scripts: (e.scripts || []).map((s) => ({ d: s.duration, f: s.sourceFunctionName, u: (s.sourceURL || '').split('/').pop(), c: s.sourceCharPosition, inv: s.invoker, t: s.invokerType })) }); }).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) { P.errors.push(String(e)); }
  let ready;
  Object.defineProperty(window, '__ktmReady', { configurable: true, get: () => ready, set: (v) => { ready = v; if (v && P.ready === null) P.ready = performance.now(); } });
  P.mark = (name) => { P.marks[name] = performance.now(); return P.marks[name]; };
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
interface Dump { frames: FrameSample[]; long: LongTask[]; loaf: Loaf[]; builds?: { t: number; what: string; keys?: string[]; matched?: boolean }[]; gl: { m: string; t: number; d: number; bytes: number; w: number; at: string }[]; ready: number | null; marks: Record<string, number>; errors: string[]; geoMax: number; tiles: Record<string, TileRecord> }
const dump = (page: Page) => page.evaluate(() => (window as unknown as { __perf: Dump }).__perf);
const mark = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { __perf: { mark(n: string): number } }).__perf.mark(n), name);
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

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

    // The controls card is up and the world stands behind it.
    await mark(page, 'card0');
    await sleep(ROUTE.card);
    // Walk: W held, a short D tap every 3 s so the path bends. The first move key also dismisses the card.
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
  await page.goto(`${url}${PAGE}`, { waitUntil: 'commit' });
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
    await page.goto(`${url}${PAGE}`, { waitUntil: 'commit' });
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

    // The controls card stands in front of the first view: put it away, as a player does, then cross the valley.
    await page.keyboard.press('Escape');
    await sleep(1);
    await mark(page, 'explore0');
    // every shader program that appears from here on, and the meshes that use it (verbose reports them next to the GL stalls):
    // each frame, a new entry in the renderer's program list is matched to the visible meshes whose material runs it
    await page.evaluate(() => {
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
    }
    await mark(page, 'explore1');

    const switches: { t0: number; ms: number }[] = [];
    const toWalk = await timedSwitch(page, 'walk'); switches.push(toWalk);
    await sleep(SWITCH_SETTLE_MS / 1000);
    await mark(page, 'walk0');
    await page.keyboard.down('w');
    const end = Date.now() + VALLEY.walk * 1000;
    while (Date.now() < end) { await sleep(2.6); await page.keyboard.down('d'); await sleep(0.4); await page.keyboard.up('d'); }
    await page.keyboard.up('w');
    await mark(page, 'walk1');
    const toExplore = await timedSwitch(page, 'explore'); switches.push(toExplore);
    await sleep(VALLEY.rest);
    const toDrive = await timedSwitch(page, 'drive'); switches.push(toDrive);
    await page.keyboard.down('w'); await sleep(VALLEY.drive); await page.keyboard.up('w');
    await mark(page, 'end');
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
    const callsMedian = (() => { const c = d.frames.filter((f) => f.t > frame + 500).map((f) => f.draws).sort((a, b) => a - b); return c.length ? c[Math.floor(c.length / 2)]! : 0; })();
    const longestInSwitch = Math.max(0, ...switches.map((s) => (s.ms < 0 ? 0 : longestIn(d.long, s.t0, s.t0 + s.ms + SWITCH_SETTLE_MS))));
    if (errors.length || d.errors.length) console.warn('page errors:', [...errors, ...d.errors]);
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
      bytesBeforeFirstFrame: all.bytes, coreJsBeforeFirstFrame: js.bytes, worldBeforeFirstFrame: world.bytes, requestsBeforeFirstFrame: all.requests,
      exploreFps: ex.fps, walkFps: wk.fps, worstFrameMs: gap.worstMs, slowFrames: gap.slow,
      longTasks: lt.count, longTaskWorstMs: lt.worstMs, longTaskMs: lt.totalMs,
      heapMb, heapAfterGcMb, geometries: gl.geometries, textures: gl.textures, maxGeometries: d.geoMax,
      switchWalkMs: toWalk.ms, switchExploreMs: toExplore.ms, switchDriveMs: toDrive.ms, switchLongTaskMs: longestInSwitch,
      bytesTotal: total.bytes,
      tileDrawsLod0: Math.max(0, ...drawn[0]!.calls), tileDrawsLod1: Math.max(0, ...drawn[1]!.calls), tileDrawsLod2: Math.max(0, ...drawn[2]!.calls),
      drawsPerFrame: callsMedian,
      lateAt: late.at, lateWorstS: lateAfterScreen.worstS,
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
      for (let attempt = 0; attempt < 2 && !r; attempt++) {
        try { r = await valleyRoute(url, profile); } catch (e) { console.warn(`${profile} run failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}${attempt === 0 ? '; trying again' : ''}`); }
      }
      if (!r) throw new Error(`the ${profile} route did not complete`);
      all.push(r);
      console.log(`${profile} run ${i + 1}/${runs}: first frame ${r.firstFrameS.toFixed(2)} s, explore ${r.exploreFps.toFixed(1)} fps, walk ${r.walkFps.toFixed(1)} fps, worst ${r.worstFrameMs.toFixed(0)} ms, long tasks ${r.longTasks}, heap ${r.heapMb.toFixed(0)} MB, before first frame ${(r.bytesBeforeFirstFrame / 1024).toFixed(0)} KB`);
    }
    out.push(medianValley(all));
  }
  return out;
}

// ---- same-view frames --------------------------------------------------------------------------------------------------
/** The two review frames at 1920x1080: Explore over the core (Basantapur) and Walk in Asan, as a player sees them after the world has settled. */
async function frames(url: string, dir: string): Promise<void> {
  const browser = await launch(flag('headless'));
  try {
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
    const at = lonLatToLocal(85.3103, 27.7066); // Asan
    await page.goto(`${url}${PAGE}&freeze=1#-6169,-463,300,45,20`); // the clock frozen at 12:00: the sun does not move while the world settles
    await page.waitForFunction(() => (window as unknown as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 300_000 });
    await page.keyboard.press('Escape'); // the controls card
    await sleep(Number(opt('settle') ?? 25)); // the ring, the props and the paper rise have all had time to arrive
    mkdirSync(resolve(dir), { recursive: true });
    await page.screenshot({ path: join(resolve(dir), 'explore-core.png') });
    // Walk where the street is open (Basantapur Durbar Square); a spot in Asan's alleys puts the chase camera inside a wall by a metre or two, run to run
    void at;
    await page.evaluate(([x, z]) => (window as unknown as { __ktm: KtmHandle }).__ktm.director.flyTo({ x, z, dist: 120, tilt: 45, heading: 20 }, 0.5), [-6169, -463] as const);
    await sleep(2);
    await page.evaluate(() => (window as unknown as { __ktm: KtmHandle }).__ktm.toWalk());
    await sleep(3);
    await sleep(Number(opt('settle') ?? 25) / 2);
    console.log(await page.evaluate(() => { const k = (window as unknown as { __ktm: { player: { position: { x: number; y: number; z: number } }; streamer: { loaded(): Map<string, { lod: number }> }; camera: { position: { x: number; y: number; z: number } } } }).__ktm; const lod0 = [...k.streamer.loaded()].filter(([, t]) => t.lod === 0).map(([id]) => id).join(' '); const f = (p: { x: number; y: number; z: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`; return `hero ${f(k.player.position)} camera ${f(k.camera.position)} lod0 tiles: ${lod0}`; }));
    await page.screenshot({ path: join(resolve(dir), 'walk-core.png') });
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
    await page.keyboard.press('Escape'); // the controls card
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
    await page.keyboard.press('Escape'); // the controls card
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
