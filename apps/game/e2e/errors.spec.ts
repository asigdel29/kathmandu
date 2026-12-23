import { expect, type Page, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktm?: {
    player: { position: { x: number; y: number; z: number }; teleport(x: number, y: number, z: number): void };
    look: { renderer: { getContext(): WebGL2RenderingContext } };
    clock: { time: number };
  };
  __ktmErrors?: { log: { total: number; list(): { kind: string; message: string }[] }; reporter: { sent: number; dropped: number } };
}
interface Save { x: number; z: number }

const KEY = 'ktm.save.v1';

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

const position = (page: Page) => page.evaluate(() => { const p = (window as unknown as KtmWindow).__ktm!.player.position; return { x: p.x, z: p.z }; });

test('a lost drawing context shows the card, and a reload resumes at the saved place', async ({ page }) => {
  // On foot from the start, so the reload stands the player on the saved spot (an Explore start centres the view on it instead).
  await page.goto('/?traffic=0&freeze=1&mode=walk');
  await ready(page);
  // Stand somewhere the start does not put the player: 12 m east and 9 m south of the spawn.
  const moved = await page.evaluate(() => {
    const k = (window as unknown as KtmWindow).__ktm!; const p = k.player.position;
    k.player.teleport(p.x + 12, p.y + 0.5, p.z + 9);
    return { x: p.x, z: p.z };
  });
  await page.waitForTimeout(300); // a few frames: the player settles on the ground
  const before = await position(page);
  expect(Math.hypot(before.x - moved.x, before.z - moved.z)).toBeLessThan(1);

  await page.evaluate(() => (window as unknown as KtmWindow).__ktm!.look.renderer.getContext().getExtension('WEBGL_lose_context')!.loseContext());
  const card = page.locator('#picture-stopped');
  await expect(card).toBeVisible({ timeout: 20_000 }); // its code loads when the context is lost
  await expect(card).toContainText('The picture stopped. Reload to continue.');
  // the game was saved before the card showed
  const saved = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY)) ?? 'null') as Save | null;
  expect(saved, 'a save').not.toBeNull();
  expect(Math.hypot(saved!.x - before.x, saved!.z - before.z), 'saved spot to the place the picture stopped (m)').toBeLessThan(1);
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmErrors!.log.list().map((e) => e.kind))).toContain('context');

  await card.getByRole('button', { name: 'Reload' }).click();
  await page.waitForFunction(() => !(window as unknown as KtmWindow).__ktmReady, null, { timeout: 30_000 }).catch(() => undefined);
  await ready(page);
  await expect(page.locator('#picture-stopped')).toHaveCount(0);
  const after = await position(page);
  expect(Math.hypot(after.x - saved!.x, after.z - saved!.z), 'resumed spot to the saved one (m)').toBeLessThan(1);
});

test('an error in a late part leaves the game running and sends one report', async ({ page }) => {
  const reports: string[] = [];
  await page.route('**/api/report', async (route) => { reports.push(route.request().postData() ?? ''); await route.fulfill({ status: 204 }); });
  await page.goto('/?traffic=0');
  await ready(page);
  // The missions are a late part (they load after the first frame); their tick runs in every frame. Make it throw once.
  await page.waitForFunction(() => Boolean((window as unknown as { __ktm?: { missions?: unknown } }).__ktm?.missions), null, { timeout: 60_000 });
  expect(reports).toHaveLength(0);
  const t0 = await page.evaluate(() => (window as unknown as KtmWindow).__ktm!.clock.time);
  const frames = () => page.evaluate(() => (window as unknown as { __ktm: { look: { renderer: { info: { render: { frame: number } } } } } }).__ktm.look.renderer.info.render.frame);
  await page.evaluate(() => {
    const m = (window as unknown as { __ktm: { missions: { tick(...a: unknown[]): unknown } } }).__ktm.missions;
    const real = m.tick.bind(m); let once = true;
    m.tick = (...a: unknown[]) => { if (once) { once = false; throw new Error('e2e: a late part failed'); } return real(...a); };
  });
  await expect.poll(() => reports.length, { timeout: 15_000 }).toBe(1);
  // the game goes on: frames are still drawn after the one that threw
  const f0 = await frames();
  await expect.poll(frames, { timeout: 15_000 }).toBeGreaterThan(f0 + 5);
  // a second error inside the minute is kept, not sent
  await page.evaluate(() => { setTimeout(() => { throw new Error('e2e: a second error'); }, 0); });
  await expect.poll(() => page.evaluate(() => (window as unknown as KtmWindow).__ktmErrors!.log.total)).toBe(2);
  await page.waitForTimeout(500);
  expect(reports).toHaveLength(1);

  const r = JSON.parse(reports[0]!) as Record<string, unknown>;
  expect(r.message).toBe('frame: e2e: a late part failed');
  expect(r.kind).toBe('error');
  expect(String(r.stack)).toContain('e2e: a late part failed');
  expect(Object.keys(r).sort()).toEqual(['build', 'kind', 'message', 'mode', 'stack', 'tile']);
  expect(r.tile).toBe('x14_y17');
  expect(r.mode).toBe('walk');
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktm!.clock.time), 'the clock runs').not.toBe(t0);
  await expect(page.locator('#picture-stopped')).toHaveCount(0);
});

test('a storage in which every method throws does not stop the game', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.addInitScript(() => {
    const no = (): never => { throw new DOMException('denied', 'SecurityError'); };
    for (const name of ['getItem', 'setItem', 'removeItem', 'clear', 'key'] as const) Object.defineProperty(Storage.prototype, name, { value: no });
  });
  await page.goto('/?traffic=0');
  await ready(page);
  await page.waitForTimeout(2000); // the late parts have read their settings
  expect(errors.map((e) => e.message), 'page errors').toEqual([]);
});
