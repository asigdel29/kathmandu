/**
 * The release smoke check (#213 item 4): open the two pages of the checklist in each browser, wait for the game,
 * and check that it draws a picture with no page error. `bun run smoke` runs it in Chromium, WebKit (the engine of
 * Safari) and Firefox; `playwright.smoke.config.ts` says where. Each page writes its figures to
 * `dist/smoke/<browser>-<page>.json` and a screenshot beside it; `bun apps/game/smoke/report.ts` prints the table.
 * `KTM_SMOKE_MANIFEST=<file>` serves that manifest in place of the world's: the check of a publish before it goes live.
 * The tile page also waits until every landmark of its tile is drawn: they are built after the game is ready.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { frameStats, frameVerdict, type SmokeResult } from './frame.ts';

const OUT = new URL('../../../dist/smoke/', import.meta.url);
const MANIFEST = process.env.KTM_SMOKE_MANIFEST && resolve(process.env.INIT_CWD ?? process.cwd(), process.env.KTM_SMOKE_MANIFEST);

// The weather and the date are pinned so a run does not wait on the live feed or change with the season; the tile
// page also pins noon, because without `t` the game runs on the real time of Kathmandu.
const PIN = 'weather=clear&date=2026-02-01&tihar=0';
const PAGES = [
  { page: 'tile', url: `/?tile=x14_y17&t=12:00&${PIN}`, clock: 12, landmarksOf: 'x14_y17' },
  { page: 'night', url: `/?view=iso&t=20:00&${PIN}`, clock: 20, landmarksOf: undefined },
] as const;

/** The files of the world host that the game asks for again; the search list is `places.json` outside `tiles/`. */
const WORLD_FILE = /\/(tiles|heroes)\/|\/(manifest\.json|places\.json|range\.bin\.gz|peaks\.json)$/;
const SEARCH_LIST = /^(?!.*\/tiles\/).*\/places\.json$/;

interface ProbeWindow {
  __ktmReady?: boolean;
  __ktm?: { clock?: { time: number }; heroes?: { groups(): ReadonlyMap<string, unknown> } };
  __papercraft?: { step(sec: number): number };
}

for (const p of PAGES) {
  test(`${p.page}: ${p.url} loads and draws`, async ({ page, browserName, browser }) => {
    const errors: string[] = [];
    // WebKit reports a refused request as a page error, also when a later try gets the file. A file of the world host
    // fails the check only when it never gets an answer (200 or 404). `places` is the status of the search list.
    const refused = new Set<string>(), answered = new Set<string>();
    let places: number | undefined;
    let world: string | undefined; // where the game read the manifest from
    page.on('response', (r) => {
      if (/\/manifest(\.v2)?\.json$/.test(new URL(r.url()).pathname)) world = r.url();
      if (r.status() !== 200 && r.status() !== 404) return;
      const { host, pathname } = new URL(r.url());
      answered.add(`/${host}${pathname}`);
      if (SEARCH_LIST.test(pathname)) places = r.status();
    });
    page.on('pageerror', (e) => {
      const line = String(e.message ?? e).split('\n')[0]!;
      // the address in this line is not always whole (WebKit drops `https:/`), so it is matched by its end: host and path
      const url = /(\S+) due to access control checks/.exec(line)?.[1];
      if (url && WORLD_FILE.test(url)) refused.add(url); else errors.push(line);
    });
    const lost = () => [...refused].filter((f) => ![...answered].some((a) => f.endsWith(a)));
    if (MANIFEST) {
      expect(existsSync(MANIFEST), `KTM_SMOKE_MANIFEST ${MANIFEST}`).toBe(true); // a wrong path must not pass on the live manifest
      const headers = { 'access-control-allow-origin': '*' };
      await page.route('**/manifest.json*', (r) => r.fulfill({ path: MANIFEST, contentType: 'application/json', headers }));
      // the game asks for the compact file first: the one the pipeline wrote beside the manifest, or none
      const compact = join(dirname(MANIFEST), 'manifest.v2.json');
      await page.route('**/manifest.v2.json*', (r) => r.fulfill(existsSync(compact) ? { path: compact, contentType: 'application/json', headers } : { status: 404, headers }));
    }
    const manifest = page.waitForResponse((r) => r.ok() && /\/manifest(\.v2)?\.json$/.test(new URL(r.url()).pathname), { timeout: 240_000 })
      .then(async (r) => (MANIFEST ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : await r.json()) as { heroes?: Record<string, { tile: string }> });
    manifest.catch(() => undefined); // a page that fails earlier reports that, not this
    const t0 = Date.now();
    await page.goto(p.url);
    await page.waitForFunction(() => {
      const w = window as unknown as ProbeWindow;
      return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
    }, null, { timeout: 240_000 });
    const readyS = (Date.now() - t0) / 1000;
    const hud = (await page.locator('#hud').textContent()) ?? '';
    if (hud.startsWith('error:')) errors.push(hud);

    // One fixed step draws a frame; the frame is read back in the same task, before the browser clears the canvas.
    const probe = await page.evaluate(() => {
      const w = window as unknown as ProbeWindow;
      w.__papercraft?.step(0.5);
      const canvas = document.querySelector('body > canvas') as HTMLCanvasElement | null;
      if (!canvas) return { rgba: [] as number[], clock: w.__ktm?.clock?.time ?? -1 };
      const small = document.createElement('canvas');
      small.width = 160; small.height = 90;
      const g = small.getContext('2d')!;
      g.drawImage(canvas, 0, 0, small.width, small.height);
      return { rgba: Array.from(g.getImageData(0, 0, small.width, small.height).data), clock: w.__ktm?.clock?.time ?? -1 };
    });
    const stats = frameStats(probe.rgba);
    const verdict = frameVerdict(stats);
    if (verdict) errors.push(verdict);

    // after the frame and the clock are read: the landmarks can take minutes without a GPU, and the game's clock runs on
    if (p.landmarksOf && !hud.startsWith('error:')) {
      const slugs = Object.entries((await manifest).heroes ?? {}).filter(([, h]) => h.tile === p.landmarksOf).map(([slug]) => slug);
      await page.waitForFunction((want) => {
        const drawn = (window as unknown as ProbeWindow).__ktm?.heroes?.groups();
        return want.every((slug) => drawn?.has(slug));
      }, slugs, { timeout: 240_000 }).catch(() => errors.push(`landmarks of ${p.landmarksOf} not drawn: ${slugs.join(', ')}`));
    }

    const until = Date.now() + 30_000;
    while ((lost().length > 0 || places === undefined) && Date.now() < until) await page.waitForTimeout(500);
    errors.push(...lost().map((f) => `${f}: refused and never answered`));
    // the world is published with its search list: without it the search finds only the landmarks of the tour
    if (places !== 200) errors.push(`places.json: ${places ?? 'no answer'}`);

    // the game reads the compact file first, so one left from another publish would answer for the world
    const file = async (name: string): Promise<Buffer | undefined> => {
      if (MANIFEST) {
        const path = name === 'manifest.json' ? MANIFEST : join(dirname(MANIFEST), name);
        return existsSync(path) ? readFileSync(path) : undefined;
      }
      // a busy host answers with an error page: ask again, then report the status and not a file that cannot be read
      for (let n = 1; ; n++) {
        const r = await page.request.get(new URL(name, world).href);
        if (r.status() === 404) return undefined;
        if (r.ok()) return r.body();
        if (n === 4) throw new Error(`${name}: HTTP ${r.status()}`);
        await page.waitForTimeout(2000 * n);
      }
    };
    const [full, compact] = [await file('manifest.json'), await file('manifest.v2.json')];
    if (compact && (!full || (JSON.parse(compact.toString()) as { of?: string }).of !== createHash('sha256').update(full).digest('hex'))) errors.push('manifest.v2.json: not made from this manifest.json');

    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: new URL(`${browserName}-${p.page}.png`, OUT).pathname });
    const result: SmokeResult = {
      browser: browserName, version: browser.version(), page: p.page, url: p.url, readyS,
      mean: stats.mean, spread: stats.spread, clock: probe.clock, errors, pass: errors.length === 0 && Math.abs(probe.clock - p.clock) < 0.5,
    };
    writeFileSync(new URL(`${browserName}-${p.page}.json`, OUT), `${JSON.stringify(result, null, 2)}\n`);

    expect(errors, 'page errors and frame checks').toEqual([]);
    expect(Math.abs(probe.clock - p.clock), `clock ${probe.clock}`).toBeLessThan(0.5);
  });
}
