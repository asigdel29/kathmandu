# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: apps/game/e2e/ui.spec.ts >> the controls card shows on first load, a key dismisses it at once, and the save remembers
- Location: apps/game/e2e/ui.spec.ts:20:1

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/?traffic=0&peds=0&freeze=1", waiting until "load"

```

# Test source

```ts
  1  | import { expect, type Page, test } from '@playwright/test';
  2  | 
  3  | interface KtmWindow { __ktmReady?: boolean }
  4  | const KEY = 'ktm.save.v1';
  5  | 
  6  | async function ready(page: Page): Promise<void> {
  7  |   await page.waitForFunction(() => {
  8  |     const w = window as unknown as KtmWindow;
  9  |     return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  10 |   }, null, { timeout: 120_000 });
  11 |   const hud = await page.locator('#hud').textContent();
  12 |   expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
  13 | }
  14 | 
  15 | const controlsCard = (page: Page) => page.locator('[aria-label="Controls"]');
  16 | const pauseCard = (page: Page) => page.locator('[aria-label="Paused"]');
  17 | const running = (page: Page) => page.evaluate(() => document.getAnimations().length);
  18 | const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { controlsSeen?: boolean } | null, KEY);
  19 | 
  20 | test('the controls card shows on first load, a key dismisses it at once, and the save remembers', async ({ page }) => {
  21 |   const errors: Error[] = [];
  22 |   page.on('pageerror', (e) => { errors.push(e); });
  23 | 
> 24 |   await page.goto('/?traffic=0&peds=0&freeze=1');
     |              ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  25 |   await ready(page);
  26 |   await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
  27 |   await expect(controlsCard(page)).toHaveAttribute('data-motion', 'rise');
  28 |   expect((await saved(page))?.controlsSeen).toBeUndefined();
  29 |   for (const text of ['W', 'A', 'S', 'D', 'E', 'M', 'P', 'N']) await expect(controlsCard(page).locator('kbd', { hasText: new RegExp(`^${text}$`) }).first()).toBeAttached();
  30 | 
  31 |   // Escape is a key press: the card is gone in the same frame, with no transition running.
  32 |   await page.keyboard.press('Escape');
  33 |   await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  34 |   await expect(controlsCard(page)).toHaveAttribute('data-motion', 'instant');
  35 |   expect(await running(page), 'transitions running after a key dismissal').toBe(0);
  36 |   await expect.poll(async () => (await saved(page))?.controlsSeen).toBe(true);
  37 | 
  38 |   // Reloading does not show it again; reset=1 forgets the flag and does.
  39 |   await page.reload();
  40 |   await ready(page);
  41 |   await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  42 |   await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  43 |   await ready(page);
  44 |   await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
  45 |   expect(errors, 'page errors').toEqual([]);
  46 | });
  47 | 
  48 | test('the Got it button dismisses the card with a hinge tilt, not a rise', async ({ page }) => {
  49 |   await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  50 |   await ready(page);
  51 |   await controlsCard(page).getByRole('button', { name: /got it/i }).click();
  52 |   await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  53 |   await expect(controlsCard(page)).toHaveAttribute('data-motion', 'tilt');
  54 |   await expect.poll(async () => (await saved(page))?.controlsSeen).toBe(true);
  55 | });
  56 | 
  57 | test('pause by key is instant; pause by the button tilts; the place tag names the ground in two scripts', async ({ page }) => {
  58 |   await page.goto('/?traffic=0&peds=0&reset=1');
  59 |   await ready(page);
  60 |   await page.keyboard.press('Escape'); // dismiss the controls card (a key: instant)
  61 |   await expect(page.locator('#hud .tag.place .dev')).toHaveText(/[\u0900-\u097F]/);
  62 |   await expect(page.locator('#hud .tag.place .latin')).toHaveText(/[A-Za-z]/);
  63 |   await expect(page.locator('#hud .tag.clock .time')).toHaveText(/^\d\d:\d\d$/);
  64 | 
  65 |   // Escape with nothing open pauses; the card is open and no animation is running.
  66 |   await page.keyboard.press('Escape');
  67 |   await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
  68 |   await expect(pauseCard(page)).toHaveAttribute('data-motion', 'instant');
  69 |   expect(await running(page), 'transitions running after a key pause').toBe(0);
  70 |   // P resumes (also a key).
  71 |   await page.keyboard.press('p');
  72 |   await expect(pauseCard(page)).toHaveAttribute('data-open', 'false');
  73 | 
  74 |   // The pause button is a pointer press: the card tilts in.
  75 |   await page.locator('#hud .hud-tr button').first().click();
  76 |   await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
  77 |   await expect(pauseCard(page)).toHaveAttribute('data-motion', 'tilt');
  78 |   await pauseCard(page).getByRole('button', { name: /resume/i }).click();
  79 |   await expect(pauseCard(page)).toHaveAttribute('data-open', 'false');
  80 | });
  81 | 
  82 | test.describe('reduced motion', () => {
  83 |   test.use({ reducedMotion: 'reduce' });
  84 | 
  85 |   test('cards fade and never move: a pointer press and the first-load card both use the fade', async ({ page }) => {
  86 |     await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  87 |     await ready(page);
  88 |     await expect(controlsCard(page)).toHaveAttribute('data-open', 'true');
  89 |     await expect(controlsCard(page)).toHaveAttribute('data-motion', 'fade');
  90 |     await controlsCard(page).getByRole('button', { name: /got it/i }).click();
  91 |     await page.locator('#hud .hud-tr button').first().click();
  92 |     await expect(pauseCard(page)).toHaveAttribute('data-open', 'true');
  93 |     await expect(pauseCard(page)).toHaveAttribute('data-motion', 'fade');
  94 |     const transforms = await page.evaluate(() => [...document.querySelectorAll('.card')].flatMap((c) => [getComputedStyle(c).transform, getComputedStyle(c.querySelector('.hinge')!).transform]));
  95 |     expect(new Set(transforms), 'every card and hinge transform').toEqual(new Set(['none']));
  96 |   });
  97 | });
  98 | 
```