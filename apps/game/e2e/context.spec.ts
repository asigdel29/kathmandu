import { expect, type Page, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { frames: number; contextLost: boolean };
  __ktm?: { player: { position: { x: number; y: number; z: number }; teleport(x: number, y: number, z: number): void } };
  __ktmErrors?: () => { kind: string; message: string }[];
  __lose?: { loseContext(): void; restoreContext(): void };
  __samePage?: boolean;
}
interface Save { x: number; z: number; savedAt: number }

const KEY = 'ktm.save.v1';
const card = (page: Page) => page.locator('[aria-label="Picture stopped"]');
const frames = (page: Page) => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug!.frames);

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

/** Takes the drawing context away, as a phone does when it needs the memory. */
const loseContext = (page: Page) => page.evaluate(() => {
  const w = window as unknown as KtmWindow;
  const gl = document.querySelector('canvas')!.getContext('webgl2')!;
  w.__lose = gl.getExtension('WEBGL_lose_context')!;
  w.__lose.loseContext();
});

test('a lost context stops the loop, saves and shows the card; a restored one draws again without a reload', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto('/?traffic=0&freeze=1&mode=walk');
  await ready(page);
  await page.evaluate(() => { (window as unknown as KtmWindow).__samePage = true; });
  await expect.poll(() => frames(page)).toBeGreaterThan(0);
  const before = Date.now();

  await loseContext(page);
  await expect(card(page)).toHaveAttribute('data-open', 'true', { timeout: 30_000 });
  await expect(card(page)).toContainText('The picture stopped. Reload to continue.');
  const save = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY)) ?? 'null') as Save | null;
  expect(save?.savedAt ?? 0, 'saved when the context went').toBeGreaterThanOrEqual(before);
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug!.contextLost)).toBe(true);
  // the loop is stopped: no frame runs while the context is gone
  const held = await frames(page);
  await page.waitForTimeout(600);
  expect(await frames(page), 'frames while the context is lost').toBe(held);

  await page.evaluate(() => (window as unknown as KtmWindow).__lose!.restoreContext());
  await expect.poll(() => frames(page), { timeout: 60_000 }).toBeGreaterThan(held + 5);
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug!.contextLost)).toBe(false);
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__samePage), 'the page was not reloaded').toBe(true);
  // the card either goes, or (when some paper gave its CPU copy back) offers a reload beside Continue
  const cont = card(page).getByRole('button', { name: /Continue/ });
  if (await card(page).getAttribute('data-open') === 'true') {
    await expect(card(page)).toContainText('The picture is back.');
    await cont.click();
  }
  await expect(card(page)).toHaveAttribute('data-open', 'false');
  // a frame drawn after the restore throws nothing
  await page.waitForTimeout(500);
  expect((await page.evaluate(() => (window as unknown as KtmWindow).__ktmErrors!())).map((e) => `${e.kind}: ${e.message}`)).toEqual([]);
  expect(errors, 'page errors').toEqual([]);
});

test('after a lost context, Reload resumes at the place saved when the context went', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto('/?traffic=0&freeze=1&mode=walk');
  await ready(page);
  // stand 12 m east, then lose the context before the 5 s autosave can write it
  const spot = await page.evaluate(() => {
    const p = (window as unknown as KtmWindow).__ktm!.player;
    const x = p.position.x + 12, z = p.position.z;
    p.teleport(x, p.position.y + 1, z);
    return { x, z };
  });
  await loseContext(page);
  await expect(card(page)).toHaveAttribute('data-open', 'true', { timeout: 30_000 });
  const save = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY)) ?? 'null') as Save;
  expect(Math.hypot(save.x - spot.x, save.z - spot.z), 'saved spot (m)').toBeLessThan(1);

  await Promise.all([page.waitForEvent('load'), card(page).getByRole('button', { name: /Reload/ }).click()]);
  await ready(page);
  const at = await page.evaluate(() => (window as unknown as KtmWindow).__ktm!.player.position);
  expect(Math.hypot(at.x - spot.x, at.z - spot.z), 'distance from the saved spot after the reload (m)').toBeLessThan(1);
  expect(errors, 'page errors').toEqual([]);
});
