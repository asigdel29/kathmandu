/**
 * The jump on foot, end to end with the keyboard: a held key gives the full jump, and a tap gives a short hop. The timing
 * rules (coyote time, the jump buffer) are held step by step in `src/player/jumpFeel.test.ts`.
 */
import { expect, type Page, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { driving: string | null };
  __ktm?: { player: { position: { y: number }; isGrounded: boolean } };
}

// the game starts slowly on a software renderer
test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);
// Ambient traffic and people stay off so nothing pushes the walker.
const START = '/?tile=x14_y17&vehicle=taxi&traffic=0&peds=0&weather=clear';

const grounded = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktm!.player.isGrounded);
const height = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktm!.player.position.y);

/**
 * Presses Space and returns how far the walker rose above where he stood, m (the highest of every frame until he lands).
 * A `hold` keeps the key down until he is on the way down, however slow the frames of this runner are; a `tap` lets go between two frames.
 */
async function jump(page: Page, kind: 'hold' | 'tap'): Promise<number> {
  await expect.poll(() => grounded(page), { timeout: 20_000 }).toBe(true);
  const floor = await height(page);
  await page.evaluate(() => {
    const w = window as unknown as KtmWindow & { __top?: number };
    w.__top = -Infinity;
    const look = (): void => { w.__top = Math.max(w.__top!, w.__ktm!.player.position.y); requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  const top = () => page.evaluate(() => (window as unknown as { __top: number }).__top);
  if (kind === 'hold') {
    await page.keyboard.down('Space');
    await expect.poll(async () => (await top()) - (await height(page)), { timeout: 30_000 }).toBeGreaterThan(0.05);
    await page.keyboard.up('Space');
  } else {
    // down and up in one task of the page, as a quick finger gives them: two messages from the test can be far apart on a busy runner
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    });
  }
  await expect.poll(async () => (await top()) - floor, { timeout: 20_000 }).toBeGreaterThan(0.1);
  await expect.poll(async () => (await height(page)) - floor, { timeout: 30_000 }).toBeLessThan(0.02);
  return (await top()) - floor;
}

test('a held Space is the full jump and a tap is a short hop', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto(START);
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: READY_MS });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
  await page.keyboard.press('Escape'); // the first-load controls card
  await page.keyboard.press('KeyE'); // leave the taxi
  await expect.poll(() => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null)).toBeNull();

  const full = await jump(page, 'hold');
  const hop = await jump(page, 'tap');
  expect(full, 'a held key reaches the full height').toBeGreaterThan(1.2);
  expect(hop, 'a tap leaves the ground').toBeGreaterThan(0.15);
  expect(hop, 'a tap is lower than 60 % of a hold').toBeLessThan(0.6 * full);
  expect(errors, 'page errors').toEqual([]);
});
