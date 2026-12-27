// Game code that does not download: the player is told and has a way back (#784, #787).
import { expect, type Page, test } from '@playwright/test';

test('a failed download of the driving code is said; Reload keeps a walker in place, and the next press of Drive asks again', async ({ page }) => {
  test.setTimeout(900_000); // the late parts are slow on a software renderer
  await page.addInitScript(() => {
    // A player, not a test run: the driving code is then a late part, not something the start waits for. The page's first
    // script still reads a test run, so there is no loading screen to wait for.
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => !document.documentElement?.classList.contains('no-boot') });
    // The notice leaves by itself, so it is noted when it arrives.
    new MutationObserver(() => {
      const n = document.querySelector('.load-failed');
      if (n) (window as { __said?: string }).__said = n.textContent ?? '';
    }).observe(document, { childList: true, subtree: true });
  });
  let blocked = true;
  await page.route(/\/driveKit[^/]*\.(ts|js)(\?.*)?$/, (route) => (blocked ? route.abort() : route.continue()));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?traffic=0&peds=0');
  const said = () => page.waitForFunction(() => (window as { __said?: string }).__said, null, { timeout: 300_000 });
  await said();
  expect(await page.evaluate(() => (window as { __said?: string }).__said)).toBe('Driving did not load. Press Drive again, or reload.Reload');

  // Explore, then Walk, 13 m on: Reload comes back to that place, on foot.
  type Game = { __ktm: { director: { mode: string; flying: boolean }; player: { position: { x: number; y: number; z: number }; teleport(x: number, y: number, z: number): void } } };
  const walking = () => page.waitForFunction(() => { const d = (window as unknown as Partial<Game>).__ktm?.director; return d?.mode === 'walk' && !d.flying; }, null, { timeout: 180_000 });
  const spot = () => page.evaluate(() => { const p = (window as unknown as Game).__ktm.player.position; return { x: p.x, z: p.z }; });
  await page.locator('#modebar [data-mode="walk"]').click();
  await walking();
  await page.evaluate(() => { const { player } = (window as unknown as Game).__ktm; const p = player.position; player.teleport(p.x + 13, p.y + 1, p.z); });
  await page.waitForTimeout(3000); // down on the ground
  const before = await spot();
  await page.locator('#modebar [data-mode="drive"]').click(); // asks again, fails, says so again
  await Promise.all([page.waitForEvent('load'), page.locator('.load-failed button').click()]);
  await said();
  await walking();
  const after = await spot();
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(1);

  // The browser's own reload keeps the walker in place too (#788): the address says Walk.
  await page.evaluate(() => { const { player } = (window as unknown as Game).__ktm; const p = player.position; player.teleport(p.x - 8, p.y + 1, p.z); });
  await page.waitForTimeout(3000);
  const manual = await spot();
  await page.reload();
  await said();
  await walking();
  const back = await spot();
  expect(Math.hypot(back.x - manual.x, back.z - manual.z)).toBeLessThan(1);

  blocked = false;
  await page.locator('#modebar [data-mode="drive"]').click();
  await expect(page.getByRole('button', { name: /start driving/i })).toBeVisible({ timeout: 180_000 });
  await expect(page.locator('.load-failed')).toHaveCount(0);
  expect(errors).toEqual([]);
});

/** A player's start with one file of the game's code blocked one time. */
const blockOnce = async (page: Page, file: RegExp, url: string): Promise<void> => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => !document.documentElement?.classList.contains('no-boot') });
  });
  await page.route(file, (route) => route.abort(), { times: 1 });
  await page.goto(url);
};
const notice = (page: Page) => page.locator('.load-failed');

for (const [what, file, url] of [
  ['on foot, the walker', /\/puppet\.(ts|js)(\?.*)?$/, '/?traffic=0&peds=0&mode=walk'],
  ['in a vehicle, the driving code', /\/driveKit[^/]*\.(ts|js)(\?.*)?$/, '/?traffic=0&peds=0&vehicle=taxi'],
] as const) {
  test(`a start ${what} not downloaded, says so and Reload starts the game`, async ({ page }) => {
    test.setTimeout(420_000);
    await blockOnce(page, file, url);
    await expect(notice(page)).toContainText('did not load', { timeout: 300_000 });
    await Promise.all([page.waitForEvent('load'), notice(page).locator('button').click()]);
    await page.waitForFunction(() => (window as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 300_000 });
  });
}

test('a late part that does not download is said, with Reload', async ({ page }) => {
  test.setTimeout(420_000);
  await blockOnce(page, /\/uiKit[^/]*\.(ts|js)(\?.*)?$/, '/?traffic=0&peds=0');
  await expect(notice(page)).toContainText('Part of the game did not load', { timeout: 300_000 });
  await expect(notice(page).locator('button')).toBeVisible();
});

test('the Nepali words not downloaded, before the game is up, is said once it is', async ({ page }) => {
  test.setTimeout(420_000);
  await blockOnce(page, /\/strings\.ne[^/]*\.(ts|js)(\?.*)?$/, '/?traffic=0&peds=0&lang=ne');
  await expect(notice(page)).toContainText('did not load', { timeout: 300_000 });
});

/** A player's start, loading screen too, with the files that match never downloaded. Returns how many times the page was loaded. */
const neverLoads = async (page: Page, file: RegExp): Promise<() => number> => {
  let loads = 0;
  page.on('request', (r) => { if (r.isNavigationRequest()) loads++; });
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await page.route(file, (route) => route.abort());
  return () => loads;
};
const ENTRY = /\/src\/boot\/entry\.ts/, GAME = /\/src\/main\.ts/;

for (const [what, file] of [['the entry script', ENTRY], ['the game', GAME]] as const) {
  test(`${what} not downloaded at the start: one reload by itself, then a text and a button (#807)`, async ({ page }) => {
    test.setTimeout(420_000);
    const loads = await neverLoads(page, file);
    await page.goto('/?traffic=0&peds=0');
    const button = page.locator('#boot button');
    await expect(button).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#boot')).toContainText('The game did not load');
    await page.waitForTimeout(3000);
    expect(loads(), 'page loads').toBe(2);
    // the button starts the game once the file can be had
    await page.unroute(file);
    await button.click();
    await page.waitForFunction(() => (window as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 300_000 });
  });
}

test('without a session storage a start that did not download is said at once, with no reload (#807)', async ({ page }) => {
  const loads = await neverLoads(page, GAME);
  await page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get: () => { throw new DOMException('denied', 'SecurityError'); } }));
  await page.goto('/?traffic=0&peds=0');
  await expect(page.locator('#boot button')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  expect(loads(), 'page loads').toBe(1);
});

test('a connection that drops while the game is on its way is said at once, on the page (#807)', async ({ page, context }) => {
  let loads = 0;
  page.on('request', (r) => { if (r.isNavigationRequest()) loads++; });
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await page.route(GAME, async (route) => { await context.setOffline(true); await route.abort(); });
  await page.goto('/?traffic=0&peds=0');
  await expect(page.locator('#boot button')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#boot')).toContainText('The game did not load');
  expect(loads, 'page loads').toBe(1);
});
