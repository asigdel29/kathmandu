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
const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { controlsSeen?: boolean } | null, KEY);

test('the controls card shows on first load, a key dismisses it at once, and the save remembers', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });

  await page.goto('/?traffic=0&peds=0&freeze=1');
  await ready(page);
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
  await expect(controlsCard(page)).toHaveAttribute('data-motion', 'rise');
  expect((await saved(page))?.controlsSeen).toBeUndefined();
  for (const text of ['W', 'A', 'S', 'D', 'E', 'M', 'P', 'N']) await expect(controlsCard(page).locator('kbd', { hasText: new RegExp(`^${text}$`) }).first()).toBeAttached();

  // Escape is a key press: the card is gone in the same frame, with no transition running.
  await page.keyboard.press('Escape');
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  await expect(controlsCard(page)).toHaveAttribute('data-motion', 'instant');
  expect(await running(page), 'transitions running after a key dismissal').toBe(0);
  await expect.poll(async () => (await saved(page))?.controlsSeen).toBe(true);

  // Reloading does not show it again; reset=1 forgets the flag and does.
  await page.reload();
  await ready(page);
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
  expect(errors, 'page errors').toEqual([]);
});

test('the Got it button dismisses the card with a hinge tilt, not a rise', async ({ page }) => {
  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await controlsCard(page).getByRole('button', { name: /got it/i }).click();
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  await expect(controlsCard(page)).toHaveAttribute('data-motion', 'tilt');
  await expect.poll(async () => (await saved(page))?.controlsSeen).toBe(true);
});

test('pause by key is instant; pause by the button tilts; the place tag names the ground in two scripts', async ({ page }) => {
  await page.goto('/?traffic=0&peds=0&reset=1');
  await ready(page);
  await page.keyboard.press('Escape'); // dismiss the controls card (a key: instant)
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

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('cards fade and never move: a pointer press and the first-load card both use the fade', async ({ page }) => {
    await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
    await ready(page);
    await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
    await expect(controlsCard(page)).toHaveAttribute('data-motion', 'fade');
    await controlsCard(page).getByRole('button', { name: /got it/i }).click();
    await page.locator('#hud .hud-tr button').first().click();
    await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
    await expect(pauseCard(page)).toHaveAttribute('data-motion', 'fade');
    const transforms = await page.evaluate(() => [...document.querySelectorAll('.card')].flatMap((c) => [getComputedStyle(c).transform, getComputedStyle(c.querySelector('.hinge')!).transform]));
    expect(new Set(transforms), 'every card and hinge transform').toEqual(new Set(['none']));
  });
});
