import { expect, type Page, test } from '@playwright/test';

interface Stop { slug: string; x: number; z: number; tour: boolean }
interface KtmWindow {
  __ktmReady?: boolean;
  __ktm?: { player: { position: { x: number; y: number; z: number }; teleport(x: number, y: number, z: number): void }; explore: { stops: Stop[] } };
}

const DEVANAGARI = /[\u0900-\u097F]/;

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

test('in Nepali the controls card, the pause menu and a toast are written in Devanagari', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto('/?traffic=0&peds=0&reset=1&mode=walk&lang=ne');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ne');

  // The controls card, from the pause menu: its rows and its button are Nepali; the key caps stay keys.
  await page.keyboard.press('Escape');
  await page.locator('[data-card="pause"]').getByRole('button', { name: /नियन्त्रण/ }).click();
  const controls = page.locator('[data-card="controls"]');
  await expect(controls).toHaveAttribute('data-open', 'true');
  await expect(controls.locator('.what').first()).toHaveText(DEVANAGARI);
  await expect(controls.getByRole('button', { name: 'बुझेँ' })).toBeAttached();
  await expect(controls.locator('kbd', { hasText: /^W$/ }).first()).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(controls).toHaveAttribute('data-open', 'false');

  // The pause menu, back under the card.
  const pause = page.locator('[data-card="pause"]');
  await expect(pause).toHaveAttribute('data-open', 'true');
  await expect(pause).toHaveAttribute('aria-label', 'विराम');
  await expect(pause.getByRole('button', { name: /जारी राख्नुहोस्/ })).toBeAttached();
  await expect(pause.locator('.menu .btn').nth(2)).toHaveText(/आवाज/);
  await page.keyboard.press('p');
  await expect(pause).toHaveAttribute('data-open', 'false');

  // A toast: walking up to a landmark of the tour shows its count, in Nepali digits.
  await page.waitForFunction(() => ((window as unknown as KtmWindow).__ktm?.explore.stops.length ?? 0) > 0);
  await page.evaluate(() => {
    const k = (window as unknown as KtmWindow).__ktm!;
    const s = k.explore.stops.find((x) => x.slug === 'ktm-durbar-square') ?? k.explore.stops.find((x) => x.tour)!;
    k.player.teleport(s.x, k.player.position.y, s.z);
  });
  // A toast stays up for under three seconds and a loaded test machine draws slowly: read it in the page as it shows.
  const detail = await page.waitForFunction(() => [...document.querySelectorAll('#toasts .toast-detail')].map((e) => e.textContent ?? '').find((s) => s.includes('स्थलचिह्न')), null, { timeout: 30_000, polling: 50 });
  expect(await detail.jsonValue()).toMatch(/[०-९]/);
  expect(errors, 'page errors').toEqual([]);
});

test('English stays the language without a setting, and the Nepali table is not loaded', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (r) => { if (/strings\.ne/.test(r.url())) loaded.push(r.url()); });
  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('[data-card="controls"] .what').first()).toHaveText('Pan');
  expect(loaded).toEqual([]);
});
