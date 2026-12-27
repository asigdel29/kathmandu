/**
 * A link that starts a ride: `?sail=` and `?fly=`, with `capture` (the review frames' start) as the capture hook opens them.
 * The start ride runs before the game says it is ready, so a part of the start that it needs and that is not made yet stops
 * the whole start with an error on the HUD.
 */
import { expect, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { mode: string };
}

// the game starts slowly on a software renderer
test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);

for (const [ride, mode] of [['sail=dunga', 'walk|sail'], ['fly=pigeon', 'fly']] as const) {
  test(`?${ride}&capture starts with no error`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => { errors.push(e.message); });
    await page.goto(`/?tile=x14_y17&${ride}&capture&traffic=0&peds=0&weather=clear`);
    await page.waitForFunction(() => {
      const w = window as unknown as KtmWindow;
      return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
    }, null, { timeout: READY_MS });
    const hud = await page.locator('#hud').textContent();
    expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
    expect(errors, 'page errors').toEqual([]);
    // the fixture tile has no river: a boat finds no water and the hero stays on foot; the pigeon flies from where he stands
    expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.mode)).toMatch(new RegExp(`^(${mode})$`));
  });
}

// The launches are far from the usual start: their tiles must not wait for the loading screen, which waits for the ride.
for (const ride of ['sail=dunga', 'fly=glider']) {
  test(`a player's link ?${ride} gets past the loading screen`, async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    await page.goto(`/?${ride}&traffic=0&peds=0&weather=clear`);
    await page.waitForFunction(() => (window as { __ktmLoaded?: boolean }).__ktmLoaded === true, null, { timeout: READY_MS });
  });
}
