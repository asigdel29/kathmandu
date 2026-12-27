import { expect, type Page, test } from '@playwright/test';

interface View { x: number; z: number; dist: number; tilt: number; heading: number }
interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { cameraMode?: string };
  __ktm?: { director: { view: View; flying: boolean; mode: string }; player: { position: { x: number; z: number } } };
}

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}
const view = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktm!.director.view);
const mode = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktm!.director.mode);
const settled = (page: Page) => page.waitForFunction(() => !(window as unknown as KtmWindow).__ktm!.director.flying);

const URL = '/?traffic=0&peds=0&freeze=1&reset=1';

test('Explore is the default; the hash is the camera and a link restores exactly that view', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });

  await page.goto(`${URL}#3876,-2140,345,30.0,73.5`);
  await ready(page);
  expect(await mode(page)).toBe('explore');
  expect(await view(page)).toEqual({ x: 3876, z: -2140, dist: 345, tilt: 30, heading: 73.5 });
  // the page is the camera: nothing rewrote the link the first second
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => location.hash)).toBe('#3876,-2140,345,30.0,73.5');

  // move it: Q turns, R zooms in, PageDown tilts (each key is held until the view answers; software rendering is slow)
  const hold = async (code: string, changed: (v: View) => boolean) => {
    await page.keyboard.down(code);
    await expect.poll(async () => changed(await view(page)), { timeout: 20_000 }).toBe(true);
    await page.keyboard.up(code);
  };
  await hold('KeyQ', (v) => v.heading !== 73.5);
  await hold('KeyR', (v) => v.dist < 345);
  await hold('PageDown', (v) => v.tilt > 30);
  await expect.poll(() => page.evaluate(() => location.hash)).not.toBe('#3876,-2140,345,30.0,73.5');
  await page.waitForTimeout(400); // the last write lands within a quarter second
  const hash = await page.evaluate(() => location.hash);
  expect(hash).toMatch(/^#-?\d+,-?\d+,\d+,\d{1,2}\.\d,\d{1,3}\.\d$/);
  const moved = await view(page);
  expect(moved.dist).toBeLessThan(345); expect(moved.tilt).toBeGreaterThan(30); expect(moved.heading).not.toBe(73.5);

  // the round trip: open that link in a fresh load and land on the same view (to the precision the hash carries)
  await page.goto('about:blank');
  await page.goto(`${URL}${hash}`);
  await ready(page);
  const [x, z, dist, tilt, heading] = hash.slice(1).split(',').map(Number);
  expect(await view(page)).toEqual({ x, z, dist, tilt, heading });
  expect(errors, 'page errors').toEqual([]);
});

test('a link beyond the limits is clamped, and a link pasted into the running page moves the camera', async ({ page }) => {
  await page.goto(`${URL}#0,0,999999,1.0,725.0`);
  await ready(page);
  const v = await view(page);
  expect(v.dist).toBe(18000); expect(v.tilt).toBe(3); expect(v.heading).toBe(5); // the Explore floor, where the horizon is allowed
  await page.evaluate(() => { location.hash = '#-6169,-463,300,45.0,0.0'; });
  await settled(page);
  await expect.poll(async () => (await view(page)).dist).toBeCloseTo(300, 0);
  expect((await view(page)).x).toBeCloseTo(-6169, 0);
});

test('V hops out to Walk and V again returns to Explore at the same place and heading, without a cut', async ({ page }) => {
  // The hand-off is 600 ms of game time and the game clamps each frame to 50 ms, so a software renderer (CI: a few
  // frames a second) takes seconds of wall time to land it. Wait for it to land rather than for a fixed wall time.
  const SLOW = 60_000;
  await page.goto(`${URL}#0,0,400,50.0,120.0`);
  await ready(page);
  await settled(page);
  const before = await view(page);
  await page.keyboard.press('v');
  await expect.poll(() => mode(page), { timeout: SLOW }).toBe('walk');
  await expect.poll(() => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.cameraMode), { timeout: SLOW }).toBe('walk');
  await page.waitForFunction(() => !(window as unknown as KtmWindow).__ktm!.director.flying, null, { timeout: SLOW });
  // the hero is dropped on the ground under the centre of the screen (the view target)
  const hero = await page.evaluate(() => (window as unknown as KtmWindow).__ktm!.player.position);
  expect(Math.hypot(hero.x - before.x, hero.z - before.z)).toBeLessThan(25);
  await page.keyboard.press('v');
  await expect.poll(() => mode(page), { timeout: SLOW }).toBe('explore');
  await page.waitForFunction(() => !(window as unknown as KtmWindow).__ktm!.director.flying, null, { timeout: SLOW });
  const after = await view(page);
  expect(Math.hypot(after.x - hero.x, after.z - hero.z)).toBeLessThan(25);
  expect(Math.abs(after.heading - 120)).toBeLessThan(5);
  expect(after.dist).toBeGreaterThan(100);
});

test('the Walk button and the compass are on screen and work by pointer', async ({ page }) => {
  await page.goto(`${URL}#0,0,400,50.0,120.0`);
  await ready(page);
  const walk = page.getByRole('button', { name: /walk here/i });
  await expect(walk).toBeVisible();
  await walk.click();
  await expect.poll(() => mode(page), { timeout: 30_000 }).toBe('walk');
  await page.getByRole('button', { name: /back to the map camera/i }).click();
  await expect.poll(() => mode(page), { timeout: 30_000 }).toBe('explore');
  await page.getByRole('button', { name: /north/i }).click();
  await expect.poll(async () => (await view(page)).heading, { timeout: 30_000 }).toBeLessThan(1); // 300 ms of game time; software rendering is slow
});

/** A slow device: each frame comes 0.7 s late, and the flight between Walk and the map camera needs at least 12 of them. */
const slowFrames = (page: Page) => page.evaluate(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => window.setTimeout(() => raf(f), 700);
});

test('Photo pressed on foot opens photo mode, also when the flight to the map camera takes longer than 5 s (#779)', async ({ page }) => {
  await page.goto('/?traffic=0&peds=0&reset=1&mode=walk');
  await ready(page);
  await expect(page.locator('button[aria-label^="Photo"]')).toBeVisible({ timeout: 60_000 });
  await slowFrames(page);
  const t0 = Date.now();
  await page.locator('button[aria-label^="Photo"]').click();
  await expect.poll(() => mode(page), { timeout: 60_000 }).toBe('explore');
  await page.waitForFunction(() => !(window as unknown as KtmWindow).__ktm!.director.flying, null, { timeout: 120_000 });
  expect(Date.now() - t0, 'the flight was slow').toBeGreaterThan(5000);
  await expect(page.locator('#photo-ui .ex-note')).toBeVisible({ timeout: 20_000 });
});

/** The page's own handles to what waits for the map camera. */
interface ExploreWindow { __ktm: { explore: { ui?: { photoOn: boolean; handlers: { photo(on: boolean): void; tourStart(): void; go(e: object): void } }; tour?: { active: boolean } } } }

for (const what of ['photo mode', 'the tour', 'a search'] as const) {
  test(`${what} asked for on foot is forgotten when the player goes back on foot before it opens (#779)`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.goto('/?traffic=0&peds=0&reset=1&mode=walk');
    await ready(page);
    await page.waitForFunction(() => Boolean((window as unknown as ExploreWindow).__ktm.explore.ui), null, { timeout: 60_000 });
    await slowFrames(page);
    const far = { x: -6000, z: -300 };
    await page.evaluate(([w, at]) => {
      const { handlers } = (window as unknown as ExploreWindow).__ktm.explore.ui!;
      if (w === 'photo mode') handlers.photo(true); else if (w === 'the tour') handlers.tourStart(); else handlers.go({ kind: 'place', name: 'far', ...(at as object) });
    }, [what, far] as const);
    await expect.poll(() => mode(page), { timeout: 60_000 }).toBe('explore');
    await page.keyboard.press('v');
    await expect.poll(() => mode(page), { timeout: 60_000 }).toBe('walk');
    await page.waitForFunction(() => !(window as unknown as KtmWindow).__ktm!.director.flying, null, { timeout: 120_000 });
    await page.waitForTimeout(3000);
    await page.keyboard.press('v');
    await expect.poll(() => mode(page), { timeout: 60_000 }).toBe('explore');
    await page.waitForFunction(() => !(window as unknown as KtmWindow).__ktm!.director.flying, null, { timeout: 120_000 });
    await page.waitForTimeout(3000); // some frames: what still waited would run now
    const v = await view(page);
    expect(await page.evaluate(() => { const e = (window as unknown as ExploreWindow).__ktm.explore; return { photo: e.ui!.photoOn, tour: e.tour!.active }; })).toEqual({ photo: false, tour: false });
    expect(Math.hypot(v.x - far.x, v.z - far.z), 'the view stays where the walker is, not at the place searched for (m)').toBeGreaterThan(100);
  });
}
