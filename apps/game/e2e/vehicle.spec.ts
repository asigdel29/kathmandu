import { expect, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { speed: number; speedKmh: number; driving: string | null; vehicles: number };
}

test('taxi drives off under autodrive', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });

  // A physics test: ambient traffic stays off so nothing else is on the road.
  await page.goto('/?tile=x14_y17&vehicle=taxi&autodrive=1&traffic=0');
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
  expect(errors, 'page errors before ready').toEqual([]);

  // Poll for up to 20 s (a loaded CI runner stalls the first frames for several seconds), logging the debug state and HUD each time so a CI failure shows how far the taxi got.
  const start = Date.now();
  let debug: KtmWindow['__ktmDebug'];
  for (;;) {
    debug = await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug);
    const hudNow = await page.locator('#hud').textContent();
    console.log(`t=${((Date.now() - start) / 1000).toFixed(1)}s speed=${debug?.speed.toFixed(2)} m/s hud="${hudNow}"`);
    if ((debug?.speed ?? 0) >= 10 || Date.now() - start > 20_000) break;
    await page.waitForTimeout(250);
  }
  expect(debug?.speed ?? 0, 'taxi speed (m/s) within 20 s of ready').toBeGreaterThanOrEqual(10);
  expect(debug?.driving).toBe('taxi');
  expect(errors, 'page errors').toEqual([]);
});

test('Drive from the map camera: the taxi stands on the road and the player has the wheel', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  type Handle = {
    director: { mode: string; flying: boolean; view: { x: number; z: number } };
    drive: { relocate(type: string, at: { x: number; z: number }): Promise<unknown> };
    vehicles: { occupied: boolean; hasBody: boolean; group: { position: { x: number; y: number; z: number } } }[];
    physics: { isReady: boolean };
  };
  await page.goto('/?tile=x14_y17&traffic=0');
  await page.waitForFunction(() => (window as unknown as KtmWindow).__ktmReady === true, null, { timeout: 120_000 });
  await page.keyboard.press('Escape'); // the controls card
  await page.waitForFunction(() => Boolean((window as unknown as { __ktm?: Partial<Handle> }).__ktm?.drive), null, { timeout: 60_000 });
  const start = await page.evaluate(async () => {
    const k = (window as unknown as { __ktm: Handle }).__ktm;
    const from = k.director.mode;
    await k.drive.relocate('taxi', { x: k.director.view.x, z: k.director.view.z });
    const car = k.vehicles.find((v) => v.occupied);
    return { from, mode: k.director.mode, physics: k.physics.isReady, body: car?.hasBody ?? false, y: car?.group.position.y ?? NaN };
  });
  expect(start.from).toBe('explore');
  expect(start.mode).toBe('walk'); // the hero is on the ground; the camera may still be on its way to him
  expect(start.physics).toBe(true);
  expect(start.body).toBe(true);
  await page.waitForFunction(() => (window as unknown as KtmWindow).__ktmDebug?.driving === 'taxi', null, { timeout: 20_000 });
  // the ground round the taxi was built before it was stood on it: three seconds on, it has not fallen through the page
  await page.waitForTimeout(3000);
  const later = await page.evaluate(() => {
    const k = (window as unknown as { __ktm: Handle }).__ktm;
    const car = k.vehicles.find((v) => v.occupied);
    return { y: car?.group.position.y ?? NaN, flying: k.director.flying };
  });
  expect(Math.abs(later.y - start.y)).toBeLessThan(1.5);
  expect(later.flying).toBe(false);
  expect(errors, 'page errors').toEqual([]);
});
