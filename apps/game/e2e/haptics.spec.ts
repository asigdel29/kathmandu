/**
 * Haptics end to end: a stub gamepad with a rumble actuator records the pulses the game sends. A wall is stood across the
 * road ahead of the taxi, which is driven into it with the trigger: one crash gives one `playEffect` call. The taxi and then
 * the walker are lifted and let fall: one landing gives one call. With reduced motion they give none.
 */
import { expect, type Page, test } from '@playwright/test';

interface Rumble { type: string; params: { duration: number; strongMagnitude: number; weakMagnitude: number; startDelay: number } }
interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { speed: number; driving: string | null };
  /** The stub pad the page's `navigator.getGamepads` returns, and the rumbles its actuator was asked for. */
  __pad?: { axes: number[]; buttons: { pressed: boolean; value: number }[] };
  __rumbles?: Rumble[];
}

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

/** A pad with the standard layout, at rest, whose actuator records each rumble. */
async function stubPad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const rumbles: unknown[] = [];
    const pad = {
      id: 'stub pad', index: 0, connected: true, mapping: 'standard', timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      vibrationActuator: { type: 'dual-rumble', playEffect: (type: string, params: unknown) => { rumbles.push({ type, params }); return Promise.resolve('complete'); } },
    };
    Object.assign(window, { __pad: pad, __rumbles: rumbles });
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
  });
}

const button = (page: Page, index: number, value: number) => page.evaluate(([i, v]) => {
  const b = (window as unknown as KtmWindow).__pad!.buttons[i!]!;
  b.value = v!;
  b.pressed = v! > 0.5;
}, [index, value]);
/** Press and let go of a button, held until the game has read it. */
async function tap(page: Page, index: number): Promise<void> {
  await button(page, index, 1);
  await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
  await page.waitForTimeout(100);
  await button(page, index, 0);
}
const rumbles = (page: Page): Promise<Rumble[]> => page.evaluate(() => [...(window as unknown as KtmWindow).__rumbles!]);
const speed = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.speed ?? 0);

/** How far the taxi runs up to the wall, m: room to pass 5 m/s on the trigger. */
const RUN_UP_M = 25;

/**
 * Stand a wall across the road `RUN_UP_M` ahead of the taxi: a box of the physics the traffic uses (kinematic, so it does
 * not give way). It also starts a record of the taxi's highest speed (`__peak`).
 */
function putWall(page: Page): Promise<void> {
  return page.evaluate((runUp) => {
    type Boxes = { put(id: number, x: number, y: number, z: number, yaw: number, hw: number, hh: number, hl: number): void };
    type Car = { occupied: boolean; speedMs: number; yaw: number; position: { x: number; y: number; z: number } };
    const k = (window as unknown as { __ktm: { physics: { boxes: Boxes }; vehicles: Car[] } }).__ktm;
    const car = k.vehicles.find((v) => v.occupied)!;
    const p = car.position, yaw = car.yaw;
    k.physics.boxes.put(9_999_999, p.x + Math.sin(yaw) * runUp, p.y, p.z + Math.cos(yaw) * runUp, yaw, 8, 3, 0.5);
    const w = window as unknown as { __peak: number };
    w.__peak = 0;
    const watch = (): void => { w.__peak = Math.max(w.__peak, Math.abs(car.speedMs)); requestAnimationFrame(watch); };
    requestAnimationFrame(watch);
  }, RUN_UP_M);
}

const peak = (page: Page) => page.evaluate(() => (window as unknown as { __peak: number }).__peak);

/** Start in the taxi with the pad. */
async function start(page: Page): Promise<void> {
  await page.goto(START);
  await ready(page);
  await page.evaluate(() => { window.dispatchEvent(new Event('gamepadconnected')); });
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving)).toBe('taxi');
  // the haptics load once a pad is there, and only note the state in their first frames: a fall before that is not felt
  await expect(page.locator('[data-haptics]')).toBeAttached();
  await page.evaluate(() => new Promise<void>((done) => { let n = 20; const f = () => { if (--n) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); }));
  expect(await rumbles(page), 'a start in the taxi is no door').toEqual([]);
}

/** Start, stand a wall ahead, and hold the throttle until the taxi has hit it and stands. */
async function driveIntoWall(page: Page): Promise<void> {
  await start(page);
  await putWall(page);
  await button(page, 7, 1); // right trigger: throttle
  await expect.poll(() => peak(page), { timeout: 60_000 }).toBeGreaterThan(5);
  // the wall stops it: the speed falls back to a crawl with the trigger still held
  await expect.poll(() => speed(page), { timeout: 60_000 }).toBeLessThan(2);
  await button(page, 7, 0);
  await page.waitForTimeout(1000); // the bounce off the wall is the same crash
}

test('a crash into a wall gives one rumble on the gamepad', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await stubPad(page);
  await driveIntoWall(page);
  const got = await rumbles(page);
  expect(got, 'one playEffect call for one crash').toHaveLength(1);
  expect(got[0]!.type).toBe('dual-rumble');
  expect(got[0]!.params.strongMagnitude).toBeGreaterThan(0);
  expect(got[0]!.params.duration).toBeGreaterThanOrEqual(60);
  // getting out is a short tick
  await tap(page, 0);
  await expect.poll(() => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null)).toBeNull();
  await expect.poll(async () => (await rumbles(page)).length).toBe(2);
  expect((await rumbles(page))[1]!.params).toMatchObject({ duration: 30, strongMagnitude: 0 });
  expect(errors, 'page errors').toEqual([]);
});

test('with reduced motion the same crash gives no rumble', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stubPad(page);
  await driveIntoWall(page);
  await tap(page, 0); // and getting out
  await expect.poll(() => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null)).toBeNull();
  expect(await rumbles(page)).toEqual([]);
  expect(errors, 'page errors').toEqual([]);
});

/** How high the taxi and the walker are lifted before they fall, m: about 7.7 m/s down at the ground, a clear landing. */
const DROP_M = 3;

type Lift = { pose0(): { p: { y: number } }; place(pose: unknown): void; occupied: boolean };
type Walker = { position: { x: number; y: number; z: number }; teleport(x: number, y: number, z: number): void };

/** Lift the driven taxi `DROP_M` and let it fall on its wheels. */
const dropTaxi = (page: Page) => page.evaluate((up) => {
  const k = (window as unknown as { __ktm: { vehicles: Lift[] } }).__ktm;
  const car = k.vehicles.find((v) => v.occupied)!;
  const pose = car.pose0();
  pose.p.y += up;
  car.place(pose);
}, DROP_M);

/** Lift the walker `DROP_M` and let him fall. */
const dropWalker = (page: Page) => page.evaluate((up) => {
  const p = (window as unknown as { __ktm: { player: Walker } }).__ktm.player;
  p.teleport(p.position.x, p.position.y + up, p.position.z);
}, DROP_M);

const driving = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null);

test('a landing gives one rumble on the gamepad, in the taxi and on foot', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await stubPad(page);
  await start(page);
  await page.waitForTimeout(500);
  expect(await rumbles(page), 'the taxi standing gives nothing').toEqual([]);
  await dropTaxi(page);
  await expect.poll(async () => (await rumbles(page)).length, { timeout: 30_000 }).toBe(1);
  await page.waitForTimeout(1500); // the springs bounce: still the same landing
  let got = await rumbles(page);
  expect(got, 'one playEffect call for one landing').toHaveLength(1);
  expect(got[0]!.type).toBe('dual-rumble');
  expect(got[0]!.params.strongMagnitude).toBeGreaterThan(0);
  expect(got[0]!.params.duration).toBeGreaterThanOrEqual(50);
  // out of the taxi (a tick), then the walker falls
  await tap(page, 0);
  await expect.poll(() => driving(page)).toBeNull();
  await expect.poll(async () => (await rumbles(page)).length).toBe(2);
  await page.waitForTimeout(1000);
  expect(await rumbles(page), 'getting out is a door, no landing').toHaveLength(2);
  await dropWalker(page);
  await expect.poll(async () => (await rumbles(page)).length, { timeout: 30_000 }).toBe(3);
  await page.waitForTimeout(1000);
  got = await rumbles(page);
  expect(got).toHaveLength(3);
  expect(got[2]!.params.strongMagnitude).toBeGreaterThan(0);
  expect(errors, 'page errors').toEqual([]);
});

test('with reduced motion a landing gives no rumble', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stubPad(page);
  await start(page);
  await dropTaxi(page);
  await page.waitForTimeout(2500);
  expect(await rumbles(page)).toEqual([]);
  expect(errors, 'page errors').toEqual([]);
});
