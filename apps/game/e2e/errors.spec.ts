import { expect, type Page, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { frames: number };
  __ktmErrors?: () => { kind: string; message: string; stack: string }[];
}
interface Report { kind: string; message: string; stack: string; build: string; mode: string; tile: string }

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}
const frames = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug!.frames);
const logged = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmErrors!());

test('a late part that throws: the game goes on, and one report leaves the page', async ({ page }) => {
  const reports: Report[] = [];
  await page.route('**/api/report', async (route) => { reports.push(route.request().postDataJSON() as Report); await route.fulfill({ status: 204 }); });
  // A test run loads every part before the first frame. A player's visit loads the late parts after it: open the game as a player does,
  // and make one late part (the air traffic) throw as its code loads.
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); });
  await page.route(/\/src\/late\/airKit\.ts/, (route) => route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("late part failed");' }));
  const errors: string[] = [];
  page.on('pageerror', (e) => { errors.push(e.message); });
  await page.goto('/?traffic=0&freeze=1&mode=walk');
  await ready(page);

  await expect.poll(() => reports.length, { timeout: 120_000 }).toBe(1);
  const r = reports[0]!;
  expect(r).toMatchObject({ kind: 'late', part: 'air', mode: 'walk', tile: 'x14_y17' });
  expect(r.message).toContain('late part failed');
  expect(typeof r.build).toBe('string');
  expect(r.stack.length).toBeLessThanOrEqual(4096);
  expect(Object.keys(r).sort()).toEqual(['build', 'kind', 'message', 'mode', 'part', 'stack', 'tile']);

  // a second error inside 60 s goes into the log, not out of the page
  await page.evaluate(() => { setTimeout(() => { throw new Error('second failure'); }, 0); });
  await expect.poll(async () => (await logged(page)).length, { timeout: 30_000 }).toBe(2);
  await page.waitForTimeout(1000);
  expect(reports, 'reports sent').toHaveLength(1);
  expect((await logged(page)).map((e) => e.kind)).toEqual(['late', 'error']);

  // the game goes on: the loading screen hands off, and the frames run
  await page.waitForFunction(() => (window as unknown as { __ktmLoaded?: boolean }).__ktmLoaded === true, null, { timeout: 180_000 });
  const f = await frames(page);
  await expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThan(f);
  expect(errors, 'page errors').toEqual(['second failure']);
});

test('?debug shows the last errors on a paper card', async ({ page }) => {
  await page.route('**/api/report', (route) => route.fulfill({ status: 204 }));
  await page.goto('/?traffic=0&freeze=1&mode=walk&debug');
  await ready(page);
  const list = page.locator('[aria-label="Errors"]');
  await page.evaluate(() => { setTimeout(() => { throw new Error('shown on the card'); }, 0); });
  await expect(list).toBeVisible({ timeout: 30_000 });
  await expect(list).toContainText('shown on the card');
});
