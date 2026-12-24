/**
 * The release smoke check (#213 item 4): open the two pages of the checklist in each browser, wait for the game,
 * and check that it draws a picture with no page error. `bun run smoke` runs it in Chromium, WebKit (the engine of
 * Safari) and Firefox; `playwright.smoke.config.ts` says where. Each page writes its figures to
 * `dist/smoke/<browser>-<page>.json` and a screenshot beside it; `bun apps/game/smoke/report.ts` prints the table.
 * `KTM_SMOKE_MANIFEST=<file>` serves that manifest in place of the world's: the check of a publish before it goes live.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { frameStats, frameVerdict, type SmokeResult } from './frame.ts';

const OUT = new URL('../../../dist/smoke/', import.meta.url);
const MANIFEST = process.env.KTM_SMOKE_MANIFEST && resolve(process.env.INIT_CWD ?? process.cwd(), process.env.KTM_SMOKE_MANIFEST);

// The weather and the date are pinned so a run does not wait on the live feed or change with the season; the tile
// page also pins noon, because without `t` the game runs on the real time of Kathmandu.
const PIN = 'weather=clear&date=2026-02-01&tihar=0';
const PAGES = [
  { page: 'tile', url: `/?tile=x14_y17&t=12:00&${PIN}`, clock: 12 },
  { page: 'night', url: `/?view=iso&t=20:00&${PIN}`, clock: 20 },
] as const;

interface ProbeWindow {
  __ktmReady?: boolean;
  __ktm?: { clock?: { time: number } };
  __papercraft?: { step(sec: number): number };
}

for (const p of PAGES) {
  test(`${p.page}: ${p.url} loads and draws`, async ({ page, browserName, browser }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => { errors.push(String(e.message ?? e).split('\n')[0]!); });
    if (MANIFEST) {
      expect(existsSync(MANIFEST), `KTM_SMOKE_MANIFEST ${MANIFEST}`).toBe(true); // a wrong path must not pass on the live manifest
      await page.route('**/manifest.json*', (r) => r.fulfill({ path: MANIFEST, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }));
    }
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
