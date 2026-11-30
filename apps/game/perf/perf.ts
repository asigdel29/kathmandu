// `bun run perf`: build the game, serve it, drive it in a real (GPU) browser along a fixed 60 s route and print one table.
//
//   bun run perf                       measure this checkout, label "run"
//   bun run perf -- --label before     ... and keep dist/perf/before.json
//   bun run perf -- --compare dist/perf/before.json dist/perf/after.json
//   bun run perf -- --shot dist/perf/x14_y17-after.png     a 1920x1080 frame of x14_y17 (restart(); step(3.2)), no route
//
// Options: --root <repo> (measure another checkout, e.g. a worktree of main), --world <dir> (tiles and manifest, default
// KTM_WORLD_DIR, else <repo>/dist, else the one-tile fixture), --size 1280x720, --no-build, --headless.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { bytesBefore, compare, drawRate, isWorld, longTaskTotals, median, SETTLE_S, table, walkStats, type FrameSample, type LongTask, type Resource, type Result, type Window } from './summary.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name: string) => args.includes(`--${name}`);

/** The route, in seconds: stand behind the controls card, walk, pause, resume and walk, stand. 60 s in all. */
export const ROUTE = { card: 5, walk: 20, pause: 10, stand: 5 } as const;
// The weather, the date and the festival are pinned (and the live feeds are not used for the weather), so a run does not wait on the network or change with the day.
const PAGE = '/?t=12:00&weather=clear&date=2026-02-01&tihar=0';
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
  const r = Bun.spawnSync(['bun', 'run', 'build:app'], { cwd: root, stdout: 'ignore', stderr: 'inherit', env });
  if (r.exitCode !== 0) throw new Error('build failed');
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary', '.f32': 'application/octet-stream', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.map': 'application/json' };
/** What a CDN compresses on the way out; models, images and audio go as they are. */
const COMPRESSED = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.wasm', '.map']);
const stripHash = (p: string) => p.replace(/^(\/world\/(?:tiles|heroes)\/[^/]+)\/[0-9a-f]{64}\//, '$1/');

function serve(dist: string, world: string): { url: string; stop: () => void } {
  const gz = new Map<string, Uint8Array>();
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const path = decodeURIComponent(new URL(req.url).pathname);
      let base = dist, rel = path;
      if (path.startsWith('/world/')) { base = world; rel = stripHash(path).slice('/world'.length); }
      if (rel.endsWith('/')) rel += 'index.html';
      const file = normalize(join(base, rel));
      if (!file.startsWith(base + sep)) return new Response(null, { status: 403 });
      let size: number;
      try { const s = statSync(file); if (!s.isFile()) throw new Error(); size = s.size; } catch { return new Response(null, { status: 404 }); }
      const ext = extname(file);
      const headers: Record<string, string> = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' };
      let body: Uint8Array | undefined;
      if (COMPRESSED.has(ext)) {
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
  const P = window.__perf = { frames: [], long: [], ready: null, marks: {}, draws: 0, errors: [] };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const o = C.prototype[m];
      if (o) C.prototype[m] = function () { P.draws++; return o.apply(this, arguments); };
    }
  }
  let seen = 0;
  const loop = (t) => { P.frames.push({ t, draws: P.draws - seen }); seen = P.draws; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push({ start: e.startTime, duration: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch (e) { P.errors.push(String(e)); }
  let ready;
  Object.defineProperty(window, '__ktmReady', { configurable: true, get: () => ready, set: (v) => { ready = v; if (v && P.ready === null) P.ready = performance.now(); } });
  P.mark = (name) => { P.marks[name] = performance.now(); return P.marks[name]; };
  addEventListener('error', (e) => P.errors.push(String(e.message)));
})();`;

interface Dump { frames: FrameSample[]; long: LongTask[]; ready: number | null; marks: Record<string, number>; errors: string[] }
const dump = (page: Page) => page.evaluate(() => (window as unknown as { __perf: Dump }).__perf);
const mark = (page: Page, name: string) => page.evaluate((n) => (window as unknown as { __perf: { mark(n: string): number } }).__perf.mark(n), name);
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

async function launch(headless: boolean) {
  return chromium.launch({ headless, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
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
async function route(url: string): Promise<Result> {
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

// ---- main ------------------------------------------------------------------------------------------------------------
if (!flag('no-build')) build();
const dist = join(root, 'apps/game/dist');
if (!existsSync(join(dist, 'index.html'))) throw new Error(`no build at ${dist}`);
const world = worldDir();
console.log(`world: ${world}`);
const server = serve(dist, world);
try {
  const shotOut = opt('shot');
  if (shotOut) await shot(server.url, shotOut);
  else {
    const runs = Number(opt('runs') ?? 1);
    const all: Result[] = [];
    for (let i = 0; i < runs; i++) {
      if (runs > 1) console.log(`\nrun ${i + 1} of ${runs}`);
      let r: Result | undefined;
      // A browser that dies mid-route (a closed window on a shared desktop) costs one retry, not the whole series.
      for (let attempt = 0; attempt < 2 && !r; attempt++) {
        try { r = await route(server.url); } catch (e) { console.warn(`run failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}${attempt === 0 ? '; trying again' : ''}`); }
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
