/**
 * The prompt for the action in reach, end to end: it names the way out of a ride and the vehicle in reach on foot, it shows
 * and goes in the same frame as the reach itself, it never animates, and it shows the control of the device used last.
 */
import { expect, type Page, test } from '@playwright/test';

interface Xz { x: number; z: number }
interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { driving: string | null; nearVehicle: boolean };
  __ktm?: { player: { position: Xz }; vehicles: { position: Xz }[] };
  /** The mocked pad the page's `navigator.getGamepads` returns. */
  __pad?: { buttons: { pressed: boolean; value: number }[] };
  /** What the watch of this test saw: frames looked at, and frames in which the tag and the reach did not agree. */
  __watch?: { frames: number; wrong: number; shown: number; hidden: number; animations: number };
}

test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);
/** The reach of the enter action, m (`ENTER_RADIUS_M` in `main.ts`). */
const REACH_M = 3;
// Ambient traffic and people stay off so the taxi is the only vehicle.
const START = '/?tile=x14_y17&vehicle=taxi&traffic=0&peds=0&weather=clear&t=12:00';

const prompt = (page: Page) => page.locator('#action-prompt');
const driving = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null);
/** Wait for a real start, not a failed load that left the prompt absent. */
async function ready(page: Page): Promise<void> {
  await page.goto(START);
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: READY_MS });
  await expect(page.locator('#hud')).not.toHaveText(/^error:/);
  await expect(page.locator('[aria-label="Controls"]')).toHaveAttribute('data-open', 'true');
  await expect(prompt(page)).toBeAttached();
  await expect(prompt(page)).toBeHidden();
}
/** How far the walker is from the nearest vehicle, m. */
const gap = (page: Page) => page.evaluate(() => {
  const k = (window as unknown as KtmWindow).__ktm!;
  return Math.min(...k.vehicles.map((v) => Math.hypot(v.position.x - k.player.position.x, v.position.z - k.player.position.z)));
});

test.use({ viewport: { width: 960, height: 540 } });

test('the prompt names the action in reach, in the frame the reach changes, with the control of the device used last', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  // a pad with the standard layout, at rest
  await page.addInitScript(() => {
    const pad = { id: 'mock pad', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as unknown as KtmWindow).__pad = pad;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
  });
  await ready(page);
  await page.keyboard.press('Escape'); // the first-load controls card

  // in the taxi: the way out, with the key
  await expect(prompt(page)).toBeVisible();
  await expect(prompt(page).locator('.key')).toHaveText('E');
  await expect(prompt(page).locator('.words')).toHaveText('Step out');
  await page.keyboard.press('KeyP');
  await expect(prompt(page)).toBeHidden();
  await page.keyboard.press('KeyP');
  await expect(prompt(page)).toBeVisible();

  await page.keyboard.press('KeyE');
  await expect.poll(() => driving(page)).toBeNull();
  // on foot beside it: the taxi by its name
  await expect(prompt(page).locator('.words')).toHaveText('Enter taxi');
  await expect(prompt(page)).toHaveAttribute('data-device', 'keys');

  // from here on, each frame: the tag shows exactly while the taxi is in reach
  await page.evaluate((reach) => {
    const w = window as unknown as KtmWindow;
    const tag = document.getElementById('action-prompt')!;
    const watch = { frames: 0, wrong: 0, shown: 0, hidden: 0, animations: 0 };
    w.__watch = watch;
    const look = (): void => {
      if (!w.__watch) return;
      const k = w.__ktm!;
      const near = k.vehicles.some((v) => (v.position.x - k.player.position.x) ** 2 + (v.position.z - k.player.position.z) ** 2 <= reach * reach);
      watch.frames++;
      if (near !== w.__ktmDebug!.nearVehicle || near === tag.hidden) watch.wrong++;
      for (const animation of document.getAnimations()) {
        const target = (animation.effect as KeyframeEffect | null)?.target;
        if (target instanceof Element && tag.contains(target)) watch.animations++;
      }
      if (tag.hidden) watch.hidden++; else watch.shown++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, REACH_M);

  // walk away until the taxi is out of reach, by the first of the four ways that is open
  const before = await gap(page);
  let away: string | undefined;
  for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) {
    await page.keyboard.down(code);
    const left = await expect.poll(() => gap(page), { timeout: 15_000 }).toBeGreaterThan(REACH_M + 1).then(() => true, () => false);
    await page.keyboard.up(code);
    if (left) { away = code; break; }
  }
  expect(away, `a way out of reach (the gap was ${before.toFixed(1)} m)`).toBeDefined();
  await expect(prompt(page)).toBeHidden();

  // and back: the opposite key
  const back = { KeyW: 'KeyS', KeyS: 'KeyW', KeyA: 'KeyD', KeyD: 'KeyA' }[away!]!;
  await page.keyboard.down(back);
  await expect.poll(() => gap(page), { timeout: 15_000 }).toBeLessThan(REACH_M - 0.5);
  await page.keyboard.up(back);
  await expect(prompt(page)).toBeVisible();
  await expect(prompt(page).locator('.words')).toHaveText('Enter taxi');
  const style = await prompt(page).evaluate((el) => { const s = getComputedStyle(el); return { transition: s.transitionDuration, animation: s.animationName }; });
  expect(style).toEqual({ transition: '0s', animation: 'none' });

  const watch = await page.evaluate(() => {
    const w = window as unknown as KtmWindow;
    const result = w.__watch!;
    delete w.__watch;
    return result;
  });
  expect(watch.animations, 'animations on the prompt or its children').toBe(0);
  expect(watch.shown, 'frames with the prompt').toBeGreaterThan(0);
  expect(watch.hidden, 'frames without the prompt').toBeGreaterThan(0);
  expect(watch.wrong, `frames in which the prompt and the reach did not agree, of ${watch.frames}`).toBe(0);

  // the gamepad: its A button enters, and the prompt then shows that button
  await page.evaluate(() => { const b = (window as unknown as KtmWindow).__pad!.buttons[0]!; b.value = 1; b.pressed = true; });
  await expect.poll(() => driving(page), { timeout: 20_000 }).toBe('taxi');
  await expect(prompt(page)).toHaveAttribute('data-device', 'pad');
  await expect(prompt(page).locator('.key')).toHaveText('A');
  await expect(prompt(page).locator('.words')).toHaveText('Step out');
  await page.screenshot({ path: test.info().outputPath('prompt-pad.png') });

  // A is still held: only a new button press should change the prompt back to the pad.
  await page.keyboard.press('KeyH');
  await expect(prompt(page).locator('.key')).toHaveText('E');
  await page.keyboard.press('KeyE');
  await expect.poll(() => driving(page)).toBeNull();
  await expect(prompt(page).locator('.words')).toHaveText('Enter taxi');
  await page.evaluate(() => { const b = (window as unknown as KtmWindow).__pad!.buttons[0]!; b.value = 0; b.pressed = false; });
  await page.screenshot({ path: test.info().outputPath('prompt-keys.png') });
  expect(errors, 'page errors').toEqual([]);
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a finger gets no prompt and the door changes in the first frame on foot', async ({ page }) => {
    await ready(page);
    await page.locator('[aria-label="Controls"]').getByRole('button', { name: /got it/i }).tap();
    const door = page.locator('#touch .touch-door');
    await expect(door).toBeVisible();
    await expect(door).toHaveText('Exit');
    await expect(door).toHaveAccessibleName('Exit vehicle');
    await expect(prompt(page)).toBeHidden();
    await page.evaluate(() => {
      const w = window as unknown as KtmWindow & { firstDoor?: string };
      const onFoot = (): void => {
        if (w.__ktmDebug?.driving) requestAnimationFrame(onFoot);
        else w.firstDoor = document.getElementById('touch')!.dataset.door;
      };
      requestAnimationFrame(onFoot);
    });
    await door.tap();
    await expect(door).toHaveText('Enter');
    await expect(door).toHaveAccessibleName('Enter vehicle');
    expect(await page.evaluate(() => (window as unknown as { firstDoor: string }).firstDoor)).toBe('enter');
    await expect(prompt(page)).toBeHidden();
    await page.keyboard.press('KeyH');
    await expect(prompt(page).locator('.words')).toHaveText('Enter taxi');
    await door.tap();
    await expect(door).toHaveText('Exit');
    await expect(door).toHaveAccessibleName('Exit vehicle');
    await expect(prompt(page)).toBeHidden();
  });
});
