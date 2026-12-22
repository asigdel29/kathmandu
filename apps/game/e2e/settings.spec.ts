import { expect, type Page, test } from '@playwright/test';

interface KtmWindow { __ktmReady?: boolean }

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

/** The HUD's cards that are on show, and every pair of them that lies one on the other. */
const overlaps = (page: Page) => page.evaluate(() => {
  const sel = ['#hud .hud-tl .tag.place', '#hud .ex-counter', '#hud .hud-tr .tag.clock', '#hud .hud-tr > button', '#modebar', '#hud .hud-cam .compass', '#hud .hud-cam .cam-row',
    '#minimap', '#mission .idle', '#mission .prompt-wrap', '#hud .hud-br .tag.speed', '#layers-btn', '#waypoint'];
  const boxes: { s: string; i: number; l: number; t: number; r: number; b: number }[] = [];
  for (const s of sel) for (const e of document.querySelectorAll<HTMLElement>(s)) {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (r.width && r.height && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[hidden]') && !e.closest('[data-open="false"]')) boxes.push({ s, i: boxes.length, l: r.left, t: r.top, r: r.right, b: r.bottom });
  }
  const hits: string[] = [];
  for (const a of boxes) for (const b of boxes) if (a.i < b.i && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) hits.push(`${a.s} on ${b.s}`);
  const out = boxes.filter((x) => x.l < -1 || x.r > innerWidth + 1 || x.t < -1).map((x) => `${x.s} off the screen`);
  return { count: boxes.length, bad: [...hits, ...out] };
});

test.describe('at 390x844 with the largest text', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('no HUD card lies on another, in Explore or on foot', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('ktm.settings', JSON.stringify({ v: 1, text: 1.5 })); });
    for (const url of ['/?traffic=0&peds=0&freeze=1&reset=1', '/?traffic=0&peds=0&freeze=1&reset=1&mode=walk']) {
      await page.goto(url);
      await ready(page);
      await expect(page.locator('html')).toHaveAttribute('data-text', '1.5');
      await page.keyboard.press('Escape'); // the first-load controls card
      const r = await overlaps(page);
      expect(r.count, url).toBeGreaterThan(6);
      expect(r.bad, url).toEqual([]);
    }
  });
});

test('the settings card works with the keyboard alone, and a changed key shows on the controls card', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await page.keyboard.press('Escape'); // the controls card
  await page.keyboard.press('Escape'); // pause
  const pause = page.locator('[data-card="pause"]');
  await expect(pause).toHaveAttribute('data-open', 'true');
  await expect(pause.getByRole('button', { name: 'Settings' })).toBeAttached();

  const tabTo = async (pick: string): Promise<void> => {
    for (let i = 0; i < 40; i++) {
      if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, pick)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reached ${pick}`);
  };
  const focusRing = () => page.evaluate(() => { const cs = getComputedStyle(document.activeElement!); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0; });

  await tabTo('[data-card="pause"] .menu .btn:last-child');
  await expect(page.locator(':focus')).toHaveText(/Settings/);
  expect(await focusRing(), 'focus ring on the Settings button').toBe(true);
  await page.keyboard.press('Enter');
  const card = page.locator('[data-card="settings"]');
  await expect(card).toHaveAttribute('data-open', 'true');

  // text size by key
  await tabTo('[data-card="settings"] [data-text="1.25"]');
  expect(await focusRing(), 'focus ring on a size button').toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-text', '1.25');

  // interface motion off by key
  await tabTo('[data-card="settings"] [data-motion="ui"]');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-ui-motion', 'off');

  // a key: H is the horn's (refused), K is free
  await tabTo('[data-card="settings"] [data-action="jump"]');
  expect(await focusRing(), 'focus ring on a key row').toBe(true);
  await page.keyboard.press('Enter');
  await page.keyboard.press('h');
  await expect(card.locator('.set-note')).toHaveText(/Horn/);
  await expect(card.locator('[data-action="jump"] .key')).toHaveText('Space');
  await page.keyboard.press('Enter');
  await page.keyboard.press('k');
  await expect(card.locator('[data-action="jump"] .key')).toHaveText('K');

  // Esc closes the card and leaves the pause menu; the controls card prints the new key
  await page.keyboard.press('Escape');
  await expect(card).toHaveAttribute('data-open', 'false');
  await expect(pause).toHaveAttribute('data-open', 'true');
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('ktm.settings') ?? 'null'));
  expect(kept).toMatchObject({ v: 1, text: 1.25, motion: { ui: false }, keys: { jump: 'KeyK' } });
  await pause.getByRole('button', { name: /Controls/ }).click();
  const grid = page.locator('[data-card="controls"] .grid').nth(1); // the walk grid
  await expect(grid.locator('kbd', { hasText: /^K$/ })).toHaveCount(1);
  await expect(grid.locator('kbd', { hasText: /^Space$/ })).toHaveCount(0);

  // a new visit keeps the settings (the save's reset does not touch them)
  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-text', '1.25');
  await expect(page.locator('[data-card="controls"] .grid').nth(1).locator('kbd', { hasText: /^K$/ })).toHaveCount(1);
  expect(errors, 'page errors').toEqual([]);
});
