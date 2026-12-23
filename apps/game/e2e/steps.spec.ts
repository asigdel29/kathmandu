/**
 * The first-run steps (move, look, enter a vehicle), end to end: on a phone-sized touch screen a first visit does the three
 * steps with fingers and no step names a keyboard key; a save that has seen the controls shows none; on a desktop the step,
 * the prompt for the action in reach and a toast do not cover each other.
 */
import { type CDPSession, expect, type Page, test } from '@playwright/test';

interface Xz { x: number; y: number; z: number }
interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { driving: string | null };
  __ktm?: { player: { position: Xz; teleport(x: number, y: number, z: number): void }; drive?: { toaster: { show(t: { id: number; tone: 'plain'; text: string }): void } } };
}

test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);
// Ambient traffic and people stay off so nothing pushes the walker.
const START = '/?tile=x14_y17&vehicle=taxi&traffic=0&peds=0&weather=clear';
const SAVE_KEY = 'ktm.save.v1';
/** A name of a keyboard key, as a step would print it. */
const KEY_NAME = /\b(W|A|S|D|E|G|Q|WASD|Enter|Esc|Shift|Space)\b|↵/;

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: READY_MS });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

const step = (page: Page) => page.locator('#hud .tag.step');
const driving = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null);
const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { controlsSeen?: boolean; firstStep?: string } | null, SAVE_KEY);
/** The pairs of these elements that cover each other, among those that show. */
const covering = (page: Page, selectors: string[]) => page.evaluate((list) => {
  const boxes = list.flatMap((s) => [...document.querySelectorAll(s)].map((el) => ({ s, r: el.getBoundingClientRect() }))).filter((b) => b.r.width > 0 && b.r.height > 0);
  return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom).map((b) => `${a.s} / ${b.s}`));
}, selectors);
const toast = (page: Page) => page.evaluate(() => { (window as unknown as KtmWindow).__ktm!.drive!.toaster.show({ id: 1, tone: 'plain', text: 'A toast to measure' }); });

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a first visit does move, look and enter by touch, and no step names a key', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (e) => { errors.push(e); });
    await page.goto(START);
    await ready(page);
    const cdp: CDPSession = await page.context().newCDPSession(page);
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const noKey = async () => expect(await step(page).innerText()).not.toMatch(KEY_NAME);
    const touch = page.locator('#touch');
    await expect(page.locator('[data-card="controls"]')).toHaveAttribute('data-open', 'false');
    await expect(step(page), 'no step in a vehicle').toBeHidden();

    await touch.locator('.touch-door').tap({ timeout: 20_000 }); // leave the taxi
    await expect.poll(() => driving(page)).toBeNull();
    await expect(step(page)).toContainText('1/3');
    await noKey();
    const from = await page.evaluate(() => { const p = (window as unknown as KtmWindow).__ktm!.player.position; return { x: p.x, y: p.y, z: p.z }; });

    await finger('touchStart', 90, 700);
    await finger('touchMove', 90, 670);
    await expect(step(page)).toContainText('2/3', { timeout: 30_000 });
    await finger('touchEnd');
    await noKey();
    expect((await saved(page))?.firstStep).toBe('look');

    await finger('touchStart', 300, 420);
    await finger('touchMove', 180, 420);
    await finger('touchEnd');
    await expect(step(page)).toContainText('3/3', { timeout: 20_000 });
    await noKey();
    await toast(page);
    expect(await covering(page, ['#hud .tag.step', '#toasts .toast', '#touch .touch-btn', '#touch .touch-stick-hint', '#minimap'])).not.toContainEqual(expect.stringContaining('.tag.step'));
    expect(await covering(page, ['#hud .tag.step', '#toasts .toast'])).toEqual([]);

    await page.evaluate((p) => { (window as unknown as KtmWindow).__ktm!.player.teleport(p.x, p.y, p.z); }, from); // back beside the taxi
    await expect(touch).toHaveAttribute('data-door', 'enter');
    await noKey();
    await touch.locator('.touch-door').tap({ timeout: 20_000 });
    await expect.poll(() => driving(page), { timeout: 20_000 }).toBe('taxi');
    await expect(step(page)).toBeHidden();
    await expect.poll(async () => (await saved(page))?.controlsSeen).toBe(true);
    expect(errors, 'page errors').toEqual([]);
  });
});

test('a save that has seen the controls shows no step', async ({ page }) => {
  await page.addInitScript((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, x: 0, y: 0, z: 0, heading: 0, timeOfDay: 12, vehicle: null, savedAt: 1, controlsSeen: true }));
  }, SAVE_KEY);
  await page.goto('/?tile=x14_y17&mode=walk&traffic=0&peds=0&weather=clear');
  await ready(page);
  await page.waitForTimeout(1000); // the interface's late part is in and has run some frames
  await page.keyboard.down('w');
  await page.waitForTimeout(500);
  await page.keyboard.up('w');
  await expect(step(page)).toBeHidden();
});

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('the step shows the key, resumes where it was, and neither the prompt nor a toast covers it', async ({ page }) => {
    await page.goto(START);
    await ready(page);
    await page.keyboard.press('KeyE'); // leave the taxi: the prompt to enter it shows too
    await expect.poll(() => driving(page)).toBeNull();
    await expect(step(page)).toHaveText(/1\/3\s*W A S D/);
    await toast(page);
    await expect(page.locator('#hud .tag.reach')).toBeVisible();
    expect(await covering(page, ['#hud .tag.step', '#hud .tag.reach', '#toasts .toast'])).toEqual([]);
    await page.keyboard.down('s');
    await expect(step(page)).toContainText('2/3', { timeout: 30_000 });
    await page.keyboard.up('s');
    await page.reload();
    await ready(page);
    await page.keyboard.press('KeyE');
    await expect(step(page)).toContainText('2/3');
  });
});
