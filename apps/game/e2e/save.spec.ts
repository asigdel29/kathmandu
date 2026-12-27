import { expect, type Page, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { driving: string | null };
  __ktm?: { player: { position: { x: number; z: number } }; clock: { time: number } };
}
interface Save { version: number; x: number; y: number; z: number; heading: number; timeOfDay: number; vehicle: string | null; savedAt: number; playing?: boolean }

const KEY = 'ktm.save.v1';

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

/**
 * Leaving the game page saves its current state (visibilitychange on unload), so edit the entry from a
 * same-origin page that is not the game, then open the game at `url`.
 */
async function openWithSave(page: Page, save: Save, url: string): Promise<void> {
  await page.goto('/world/manifest.json');
  await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [KEY, JSON.stringify(save)]);
  await page.goto(url);
  await ready(page);
}

const readSave = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);
const state = (page: Page) => page.evaluate(() => {
  const w = window as unknown as KtmWindow;
  return { x: w.__ktm!.player.position.x, z: w.__ktm!.player.position.z, time: w.__ktm!.clock.time, driving: w.__ktmDebug!.driving };
});

test('reload resumes the saved position, time and vehicle', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });

  await page.goto('/?traffic=0&freeze=1');
  await ready(page);
  // A visibility change writes the entry straight away.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const first = JSON.parse((await readSave(page)) ?? 'null') as Save | null;
  expect(first).toMatchObject({ version: 1, vehicle: null });

  // Move the saved spot 15 m east, set the time to 09:00 and put the player in a taxi, then reopen the game.
  const edited: Save = { ...first!, x: first!.x + 15, timeOfDay: 9, vehicle: 'taxi', playing: true };
  await openWithSave(page, edited, '/?traffic=0&freeze=1');
  const resumed = await state(page);
  expect(resumed.driving).toBe('taxi');
  expect(resumed.time).toBeCloseTo(9, 3);

  // On foot, the player stands on the saved spot.
  await openWithSave(page, { ...edited, vehicle: null }, '/?traffic=0&freeze=1');
  const onFoot = await state(page);
  expect(onFoot.driving).toBeNull();
  expect(Math.hypot(onFoot.x - edited.x, onFoot.z - edited.z), 'distance from saved spot (m)').toBeLessThan(1);

  // A plain reload saves on the way out and comes back to the same spot.
  await page.reload();
  await ready(page);
  const reloaded = await state(page);
  expect(Math.hypot(reloaded.x - onFoot.x, reloaded.z - onFoot.z), 'distance after reload (m)').toBeLessThan(1);

  // Explicit parameters win, and reset=1 clears the entry.
  await page.goto('/?traffic=0&freeze=1&t=18:00');
  await ready(page);
  expect((await state(page)).time).toBeCloseTo(18, 3);
  // reset=1 ignores and clears the entry. The 5 s autosave may already have written a fresh one by the time a slow
  // runner has finished loading, so the check is that the planted entry is gone and was not restored, not that none exists.
  const planted: Save = { ...first!, x: first!.x + 400, timeOfDay: 3, vehicle: null };
  await openWithSave(page, planted, '/?traffic=0&freeze=1&reset=1');
  const fresh = await state(page);
  expect(Math.hypot(fresh.x - planted.x, fresh.z - planted.z), 'distance from the planted spot (m)').toBeGreaterThan(100);
  const left = await readSave(page);
  if (left !== null) expect((JSON.parse(left) as Save).x).not.toBeCloseTo(planted.x, 1);
  expect(errors, 'page errors').toEqual([]);
});

test('a reload after a place link comes back to the spot walked to (#804)', async ({ page }) => {
  test.setTimeout(420_000); // the late parts are slow on a software renderer
  // A player, not a test run; the page's first script still reads a test run, so there is no loading screen to wait for.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => !document.documentElement?.classList.contains('no-boot') });
  });
  await page.goto('/?traffic=0&peds=0&place=-6169,-463&mode=walk');
  await ready(page);
  // At the start the address is still the link.
  await page.waitForTimeout(1000);
  expect(new URL(page.url()).searchParams.get('place')).toBe('-6169,-463');

  const linked = await state(page);
  await page.evaluate(() => {
    const { player } = (window as unknown as { __ktm: { player: { position: { x: number; y: number; z: number }; teleport(x: number, y: number, z: number): void } } }).__ktm;
    const p = player.position;
    player.teleport(p.x + 13, p.y + 1, p.z);
  });
  await page.waitForTimeout(3000); // down on the ground
  const walked = await state(page);
  expect(Math.hypot(walked.x - linked.x, walked.z - linked.z)).toBeGreaterThan(10);

  await page.reload();
  await ready(page);
  const back = await state(page);
  expect(Math.hypot(back.x - walked.x, back.z - walked.z), 'distance after reload (m)').toBeLessThan(1);
});
