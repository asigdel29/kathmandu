import { expect, type Page, test } from '@playwright/test';

interface KtmWindow { __ktmReady?: boolean }
const KEY = 'ktm.save.v1';

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

const controlsCard = (page: Page) => page.locator('[aria-label="Controls"]');
const pauseCard = (page: Page) => page.locator('[aria-label="Paused"]');
const running = (page: Page) => page.evaluate(() => document.getAnimations().length);
const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { controlsSeen?: boolean; controlsStep?: string } | null, KEY);

test('first steps resume after a reload; pause and camera hand-offs do not teach an action', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });

  await page.goto('/?traffic=0&peds=0&weather=clear');
  await ready(page);
  const hint = page.locator('#first-step');
  await expect(hint).toHaveAttribute('data-step', 'move');
  await expect(hint).toContainText('WASD');
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  expect((await saved(page))?.controlsSeen).toBeUndefined();
  await page.keyboard.press('Escape');
  await expect(hint).toBeHidden();
  await page.keyboard.press('w');
  await page.keyboard.press('Escape');
  await expect(hint).toHaveAttribute('data-step', 'move');
  await page.keyboard.down('ArrowRight');
  await expect(hint).toContainText(/\bQ\b/);
  await page.keyboard.up('ArrowRight');
  expect((await saved(page))?.controlsStep).toBe('look');
  await page.reload();
  await ready(page);
  await expect(hint).toHaveAttribute('data-step', 'look');
  await page.keyboard.press('v');
  await expect(hint).toBeHidden();
  await expect(hint).toBeVisible({ timeout: 20_000 });
  await expect(hint).toHaveAttribute('data-step', 'look');
  await page.keyboard.down('q');
  await expect(hint).toHaveAttribute('data-step', 'enter');
  await page.keyboard.up('q');
  await hint.getByRole('button', { name: /skip/i }).click();
  await expect(hint).toBeHidden();
  expect((await saved(page))?.controlsSeen).toBe(true);
  expect((await saved(page))?.controlsStep).toBeUndefined();
  expect(errors, 'page errors').toEqual([]);
});

test('a save from the old controls card hides every step until reset', async ({ page }) => {
  await page.goto('/world/manifest.json');
  await page.evaluate((key) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, x: -6204, y: 51, z: -702, heading: 0, timeOfDay: 12, vehicle: null, savedAt: Date.now(), controlsSeen: true }));
  }, KEY);
  await page.goto('/?traffic=0&peds=0&weather=clear');
  await ready(page);
  await expect(page.locator('#action-prompt')).toBeAttached();
  await expect(page.locator('#first-step')).toBeHidden();
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  await page.goto('/?traffic=0&peds=0&weather=clear&reset=1');
  await ready(page);
  await expect(page.locator('#first-step')).toHaveAttribute('data-step', 'move');
});

test('Pause keeps the full keyboard controls; Got it returns to pause without skipping a step', async ({ page }) => {
  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await page.keyboard.press('Escape');
  const open = pauseCard(page).getByRole('button', { name: 'Controls' });
  await open.click();
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
  await expect(controlsCard(page)).toHaveAttribute('data-motion', 'tilt');
  for (const text of ['W', 'A', 'S', 'D', 'E', 'M', 'P', 'N']) await expect(controlsCard(page).locator('kbd', { hasText: new RegExp(`^${text}$`) }).first()).toBeVisible();
  // A short display needs keyboard access to the scrollable list without moving focus into the game.
  await page.keyboard.press('Tab');
  const rows = controlsCard(page).getByRole('region', { name: /controls/i });
  await expect(rows).toBeFocused();
  await page.keyboard.press('End');
  await expect(rows.locator('.row').last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Shift+Tab');
  await expect(controlsCard(page).getByRole('button', { name: /got it/i })).toBeFocused();
  await page.keyboard.press('p');
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
  await controlsCard(page).getByRole('button', { name: /got it/i }).click();
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  await expect(controlsCard(page)).toHaveAttribute('data-motion', 'tilt');
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(controlsCard(page)).toHaveAttribute('data-motion', 'instant');
  await page.keyboard.press('Escape');
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  await expect(open).toBeFocused();
  await page.keyboard.press('p');
  await expect(page.locator('#first-step')).toBeVisible();
  expect((await saved(page))?.controlsSeen).toBeUndefined();
});

test('pause by key is instant; pause by the button tilts; the place tag names the ground in two scripts', async ({ page }) => {
  await page.goto('/?traffic=0&peds=0&reset=1');
  await ready(page);
  await expect(page.locator('#hud .tag.place .dev')).toHaveText(/[\u0900-\u097F]/);
  await expect(page.locator('#hud .tag.place .latin')).toHaveText(/[A-Za-z]/);
  await expect(page.locator('#hud .tag.clock .time')).toHaveText(/^\d\d:\d\d$/);

  // Escape with nothing open pauses; the card is open and no animation is running.
  await page.keyboard.press('Escape');
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
  await expect(pauseCard(page)).toHaveAttribute('data-motion', 'instant');
  expect(await running(page), 'transitions running after a key pause').toBe(0);
  // P resumes (also a key).
  await page.keyboard.press('p');
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'false');

  // The pause button is a pointer press: the card tilts in.
  await page.locator('#hud .hud-tr button').first().click();
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
  await expect(pauseCard(page)).toHaveAttribute('data-motion', 'tilt');
  await pauseCard(page).getByRole('button', { name: /resume/i }).click();
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'false');
});

const creditsCard = (page: Page) => page.locator('[aria-label="Credits"]');

test('the credits open from the pause menu, list the attributions, and keep the pause while they are open', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto('/?traffic=0&peds=0&reset=1');
  await ready(page);
  await page.keyboard.press('Escape'); // pause
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');

  // A pointer press on the button the late chunk added: the card tilts in over the pause menu.
  const open = pauseCard(page).getByRole('button', { name: /credits/i });
  await open.click();
  await expect(creditsCard(page)).toHaveAttribute('data-open', 'true');
  await expect(creditsCard(page)).toHaveAttribute('data-motion', 'tilt');
  await expect(pauseCard(page)).toBeHidden();
  for (const text of ['OpenStreetMap contributors', 'Overture Maps Foundation', 'Mapzen/AWS Terrain Tiles', 'Open-Meteo.com', 'adsb.lol', 'DeVern', 'Georgia']) {
    await expect(creditsCard(page).getByText(text).first()).toBeVisible();
  }
  await expect(creditsCard(page).getByRole('link', { name: /OpenStreetMap contributors/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');

  // P does not resume a game the player cannot see; Esc (a key) closes the card at once and the pause menu is back.
  await page.keyboard.press('p');
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
  // the pointer leaves the place of the button, so no hover of a button moves when the pause menu is back; the tilt ends first
  await page.mouse.move(2, 2);
  await expect.poll(() => running(page)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(creditsCard(page)).toHaveAttribute('data-open', 'false');
  await expect(creditsCard(page)).toHaveAttribute('data-motion', 'instant');
  expect(await running(page), 'transitions running after a key close').toBe(0);
  await expect(pauseCard(page)).toBeVisible();
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');

  // The keyboard opens it too (no animation), and the close button closes it.
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(creditsCard(page)).toHaveAttribute('data-open', 'true');
  await expect(creditsCard(page)).toHaveAttribute('data-motion', 'instant');
  await creditsCard(page).getByRole('button', { name: /close/i }).click();
  await expect(creditsCard(page)).toHaveAttribute('data-open', 'false');
  await page.keyboard.press('p');
  await expect(pauseCard(page)).toHaveAttribute('data-open', 'false');
  expect(errors.map((e) => e.message)).toEqual([]);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the credits fade and never move', async ({ page }) => {
    await page.goto('/?traffic=0&peds=0&reset=1');
    await ready(page);
    await page.keyboard.press('Escape');
    await pauseCard(page).getByRole('button', { name: /credits/i }).click();
    await expect(creditsCard(page)).toHaveAttribute('data-open', 'true');
    await expect(creditsCard(page)).toHaveAttribute('data-motion', 'fade');
    expect(await creditsCard(page).locator('.hinge').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  });

  test('pause and controls fade and never move', async ({ page }) => {
    await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
    await ready(page);
    await page.locator('#hud .hud-tr button').first().click();
    await pauseCard(page).getByRole('button', { name: 'Controls' }).click();
    await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
    await expect(controlsCard(page)).toHaveAttribute('data-motion', 'fade');
    await controlsCard(page).getByRole('button', { name: /got it/i }).click();
    await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
    await expect(pauseCard(page)).toHaveAttribute('data-motion', 'fade');
    const transforms = await page.evaluate(() => [...document.querySelectorAll('.card')].flatMap((c) => [getComputedStyle(c).transform, getComputedStyle(c.querySelector('.hinge')!).transform]));
    expect(new Set(transforms), 'every card and hinge transform').toEqual(new Set(['none']));
  });
});
