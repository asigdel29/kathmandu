/**
 * The gamepad and the two-thumb touch controls, end to end on a phone-sized touch screen: leave the taxi, walk, enter it
 * again, drive and leave, once with fingers (synthetic touch events) and once with a gamepad (a mocked `navigator.getGamepads`).
 */
import { type CDPSession, expect, type Locator, type Page, test } from '@playwright/test';

interface Xz { x: number; y: number; z: number }
interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { speed: number; driving: string | null; mode: string };
  __ktm?: { player: { position: Xz; teleport(x: number, y: number, z: number): void } };
  /** The mocked pad the page's `navigator.getGamepads` returns. */
  __pad?: { axes: number[]; buttons: { pressed: boolean; value: number }[] };
}

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
// a phone-sized canvas on a software renderer starts slower than the small canvas of the other tests
test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);

// A physics test: ambient traffic and people stay off so nothing else is on the road.
const START = '/?tile=x14_y17&vehicle=taxi&traffic=0&peds=0&weather=clear';

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: READY_MS });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

const controlsCard = (page: Page) => page.locator('[aria-label="Controls"]');
/** One instruction above the touch controls. */
const hint = (page: Page) => page.locator('#first-step');
/** Progress in the normal save, not the state of the tag. */
const progress = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ktm.save.v1') ?? '{}') as { controlsSeen?: boolean; controlsStep?: string });
const driving = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null);
const speed = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.speed ?? 0);
const walker = (page: Page): Promise<Xz> => page.evaluate(() => {
  const p = (window as unknown as KtmWindow).__ktm!.player.position;
  return { x: p.x, y: p.y, z: p.z };
});
/** Stand the walker where he left the taxi: on a slow runner he walks out of its reach between two looks of the test. */
const putBack = (page: Page, at: Xz) => page.evaluate((p) => { (window as unknown as KtmWindow).__ktm!.player.teleport(p.x, p.y, p.z); }, at);
const moved = (a: Xz, b: Xz): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The centre of an element on the page, CSS pixels. */
async function centre(el: Locator): Promise<{ x: number; y: number }> {
  const box = await el.boundingBox();
  if (!box) throw new Error('element has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** One finger, driven through the browser's own touch input so the page sees real pointer events. */
class Finger {
  constructor(private readonly cdp: CDPSession, private readonly id: number) {}
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }): Promise<unknown> {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: Math.round(at.x), y: Math.round(at.y), id: this.id }] : [] });
  }
  down(at: { x: number; y: number }): Promise<unknown> { return this.send('touchStart', at); }
  move(at: { x: number; y: number }): Promise<unknown> { return this.send('touchMove', at); }
  up(): Promise<unknown> { return this.send('touchEnd'); }
}

test('first visit by touch: pan, turn and drive from Explore without a keyboard', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => errors.push(e));
  await page.goto('/?traffic=0&peds=0&weather=clear&t=12:00#-6204,-702,185,45,0');
  await ready(page);
  const step = hint(page);
  const check = async (name: string, words: RegExp) => {
    await expect(step).toBeVisible();
    await expect(step).toHaveAttribute('data-step', name);
    await expect(step).toContainText(words);
    await expect(step).not.toContainText(/\b(?:WASD|[WASDEQGPV]|Enter|Escape|Esc|Space|Shift|Arrow\w+)\b/);
    await expect(step.locator('kbd')).toHaveCount(0);
    await expect(step).toBeInViewport({ ratio: 1 });
    expect(await step.evaluate((el) => el.getAnimations().length)).toBe(0);
  };
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  await check('move', /drag.*map/i);
  const cdp = await page.context().newCDPSession(page);
  const finger = new Finger(cdp, 1);
  const middle = await centre(page.locator('#touch'));
  await finger.down(middle);
  await finger.up();
  await check('move', /drag/i);
  await finger.down({ x: middle.x - 48, y: middle.y });
  await finger.move({ x: middle.x + 12, y: middle.y });
  await finger.up();
  await check('look', /two fingers/i);
  expect((await progress(page)).controlsStep).toBe('look');

  // Rotate two fingers about the same point. A pinch alone does not turn the view.
  const twist = (dy: number) => [-1, 1].map((side, id) => ({ id, x: middle.x + side * 60, y: middle.y + side * dy }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: twist(0) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: twist(42) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await check('enter', /Drive.*Start driving/);
  await page.getByRole('button', { name: 'Pick a vehicle' }).tap();
  const start = page.getByRole('button', { name: /start driving/i });
  await expect(start).toBeVisible();
  await expect(step).toBeHidden();
  expect(await progress(page)).toMatchObject({ controlsStep: 'enter' });
  expect((await progress(page)).controlsSeen).not.toBe(true);
  await start.tap();
  await expect.poll(() => driving(page), { timeout: 30_000 }).toBe('taxi');
  await expect(page.getByRole('button', { name: 'Exit vehicle' })).toBeVisible();
  await expect(step).toBeHidden();
  expect((await progress(page)).controlsSeen).toBe(true);
  expect((await progress(page)).controlsStep).toBeUndefined();
  expect(errors).toEqual([]);
});

test('phone help fits one column, describes the active camera and returns to pause', async ({ page }) => {
  await page.goto('/?traffic=0&peds=0&weather=clear&reset=1');
  await ready(page);
  const card = controlsCard(page);
  const pause = page.getByRole('dialog', { name: 'Paused' });
  const open = async () => {
    await page.getByRole('button', { name: /^Pause/ }).tap();
    await expect(page.locator('#touch')).toBeHidden();
    await pause.getByRole('button', { name: 'Controls' }).tap();
    await expect(card).toHaveAttribute('data-open', 'true');
    await expect(card).toHaveCSS('opacity', '1');
    await expect(hint(page)).toBeHidden();
    await expect(card.locator('kbd:visible')).toHaveCount(0);
    const done = card.getByRole('button', { name: 'Got it', exact: true });
    await expect(done).toBeInViewport({ ratio: 1 });
    await done.tap({ trial: true });
    const sheet = card.locator('.front');
    expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth), 'horizontal overflow in help').toBe(0);
    const grid = card.locator('.grid');
    expect(await grid.evaluate((el) => el.scrollWidth - el.clientWidth), 'horizontal overflow in the rows').toBe(0);
  };
  const close = async () => {
    await card.getByRole('button', { name: 'Got it', exact: true }).tap();
    await expect(pause).toBeVisible();
    await pause.getByRole('button', { name: /resume/i }).tap();
    await expect(hint(page)).toHaveAttribute('data-step', 'move');
  };
  await open();
  await expect(card).toContainText(/two fingers/i);
  await page.screenshot({ path: test.info().outputPath('help-explore.png') });
  await close();
  await page.locator('#modebar [data-mode="walk"]').tap();
  await expect(page.locator('#touch')).toHaveAttribute('data-mode', 'walk');
  await expect(hint(page)).toContainText(/stick/i);
  // Browser bars can leave less space than a full phone viewport.
  await page.setViewportSize({ width: 390, height: 635 });
  await open();
  await expect(card).toContainText(/stick/i);
  await expect(card).toContainText(/brake/i);
  await expect(card.locator('.row').first()).toBeInViewport({ ratio: 1 });
  await card.locator('.row').last().scrollIntoViewIfNeeded();
  await expect(card.locator('.row').last()).toBeInViewport({ ratio: 1 });
  await expect(card.getByRole('button', { name: 'Got it' })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: test.info().outputPath('help-walk.png') });
  await close();
  expect((await progress(page)).controlsSeen).not.toBe(true);
});

test('touch: leave the taxi, walk with the stick, enter, drive and leave', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto(START);
  await ready(page);
  const touch = page.locator('#touch');
  await expect(touch).toBeVisible();
  await expect(touch).toHaveAttribute('data-mode', 'drive');
  expect(await driving(page)).toBe('taxi');
  const finger = new Finger(await page.context().newCDPSession(page), 1);
  await expect(hint(page)).toBeHidden();
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');
  const door = touch.locator('.touch-door');
  const go = touch.locator('.touch-go');

  // leave: the context button is Exit while driving, and the forward and brake buttons go with the vehicle
  await expect(page.getByText('Exit', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(touch.getByRole('button', { name: /Explore/i })).toBeVisible();
  await expect(door).toHaveText('Exit');
  await door.tap({ timeout: 20_000 });
  await expect.poll(() => driving(page)).toBeNull();
  await expect(touch).toHaveAttribute('data-mode', 'walk');
  await expect(go).toBeHidden();
  await expect(hint(page)).toContainText(/stick/i);

  // walk: a thumb dragged up from where it landed in the lower left moves the walker
  const from = await walker(page);
  const thumb = { x: 90, y: 700 };
  await finger.down(thumb);
  await finger.move({ x: thumb.x, y: thumb.y - 30 });
  await expect(touch).toHaveAttribute('data-stick', 'on');
  await expect.poll(async () => moved(await walker(page), from), { timeout: 20_000 }).toBeGreaterThan(0.4);
  await finger.up();
  await expect(touch).toHaveAttribute('data-stick', 'off');
  await expect(hint(page)).toContainText(/drag.*right/i);
  const stopped = await walker(page);
  await page.waitForTimeout(400);
  expect(moved(await walker(page), stopped), 'the walker stands once the thumb lifts').toBeLessThan(0.3);

  // the camera: a drag on the right side turns it
  const yaw = () => page.evaluate(() => (window as unknown as { __ktm: { follow: { yaw: number } } }).__ktm.follow.yaw);
  const yaw0 = await yaw();
  await finger.down({ x: 300, y: 420 });
  await finger.move({ x: 240, y: 420 });
  await finger.up();
  await expect.poll(async () => Math.abs((await yaw()) - yaw0)).toBeGreaterThan(0.1);

  // enter: beside the taxi the context button offers it
  await putBack(page, from);
  await expect(touch).toHaveAttribute('data-door', 'enter');
  await expect(hint(page)).toHaveAttribute('data-step', 'enter');
  await expect(door).toHaveText('Enter');
  await door.tap({ timeout: 20_000 });
  await expect.poll(() => driving(page), { timeout: 20_000 }).toBe('taxi');

  // drive: a finger held on the forward button
  await expect(go).toBeVisible();
  await finger.down(await centre(go));
  await expect.poll(() => speed(page), { timeout: 30_000 }).toBeGreaterThan(2);
  await finger.up();

  // and leave again
  await door.tap({ timeout: 20_000 });
  await expect.poll(() => driving(page)).toBeNull();
  await expect(hint(page)).toBeHidden();
  expect((await progress(page)).controlsSeen).toBe(true);
  expect(errors, 'page errors').toEqual([]);
});

test('gamepad: leave the taxi, walk with the left stick, enter, drive with the trigger and leave', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  // a pad with the standard layout, at rest; the test moves its sticks and buttons
  await page.addInitScript(() => {
    const pad = {
      id: 'mock pad', index: 0, connected: true, mapping: 'standard', timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    (window as unknown as KtmWindow).__pad = pad;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
  });
  const button = (index: number, value: number) => page.evaluate(([i, v]) => {
    const b = (window as unknown as KtmWindow).__pad!.buttons[i!]!;
    b.value = v!;
    b.pressed = v! > 0.5;
  }, [index, value]);
  const axis = (index: number, value: number) => page.evaluate(([i, v]) => { (window as unknown as KtmWindow).__pad!.axes[i!] = v!; }, [index, value]);
  /** Press and let go of a button, held until the game has read it: two frames of the page, however long a frame is on this runner. */
  const tap = async (index: number): Promise<void> => {
    await button(index, 1);
    await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
    await page.waitForTimeout(100);
    await button(index, 0);
  };

  await page.goto(START);
  await ready(page);
  // plugging the pad in after the game is up (hot-plug) is what the browser's event reports
  await page.evaluate(() => { window.dispatchEvent(new Event('gamepadconnected')); });
  expect(await driving(page)).toBe('taxi');

  // Start pauses and resumes without a modal on first load.
  await tap(9);
  await expect(page.locator('[aria-label="Paused"]')).toHaveAttribute('data-open', 'true');
  await tap(9);
  await expect(page.locator('[aria-label="Paused"]')).toHaveAttribute('data-open', 'false');
  await expect(controlsCard(page)).toHaveAttribute('data-open', 'false');

  await tap(0); // A: leave
  await expect.poll(() => driving(page)).toBeNull();
  await expect(hint(page)).toContainText(/left stick/i);

  const from = await walker(page);
  await axis(1, -0.6); // left stick away from the player: forward
  await expect.poll(async () => moved(await walker(page), from), { timeout: 20_000 }).toBeGreaterThan(0.4);
  await axis(1, 0.1); // inside the dead zone: the walker stands
  await page.waitForTimeout(300);
  const stopped = await walker(page);
  await page.waitForTimeout(400);
  expect(moved(await walker(page), stopped), 'the walker stands inside the dead zone').toBeLessThan(0.3);
  await axis(1, 0);
  await expect(hint(page)).toContainText(/right stick/i);
  await page.keyboard.press('KeyH');
  await expect(hint(page)).toContainText(/\bQ\b/);

  const yaw = () => page.evaluate(() => (window as unknown as { __ktm: { follow: { yaw: number } } }).__ktm.follow.yaw);
  const yaw0 = await yaw();
  await axis(2, 1); // right stick: the camera
  await expect.poll(async () => Math.abs((await yaw()) - yaw0)).toBeGreaterThan(0.1);
  await axis(2, 0);

  await putBack(page, from);
  await tap(0); // A: enter
  await expect.poll(() => driving(page), { timeout: 20_000 }).toBe('taxi');
  await expect(hint(page)).toBeHidden();
  expect((await progress(page)).controlsSeen).toBe(true);

  await button(7, 1); // right trigger: throttle
  await expect.poll(() => speed(page), { timeout: 30_000 }).toBeGreaterThan(2);
  await button(7, 0);

  await tap(0); // A: leave
  await expect.poll(() => driving(page)).toBeNull();

  // pulling the pad out leaves nothing held
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'getGamepads', { value: () => [null, null, null, null], configurable: true });
    window.dispatchEvent(new Event('gamepaddisconnected'));
  });
  expect(errors, 'page errors').toEqual([]);
});
