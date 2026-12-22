import { expect, test, type Page } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { mapOpen: boolean; waypoint: { x: number; z: number } | null };
  __ktm?: { routeGuide?: { tracker: { searches: number; searchMs: number; route?: { points: unknown[]; length: number } } } };
}

test('minimap, map screen and waypoint', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });

  await page.goto('/?tile=x14_y17&traffic=1');
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');

  const vp = page.viewportSize()!;
  const minimap = page.locator('#minimap');
  await expect(minimap).toBeVisible();
  const box = (await minimap.boundingBox())!;
  expect(box.width).toBe(200);
  expect(box.height).toBe(200);
  expect(box.x).toBeLessThan(20);
  expect(box.y + box.height).toBeGreaterThan(vp.height - 20);

  const debug = () => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug!);
  // no route yet: no marigold line on the minimap
  expect(await marigoldPixels(page)).toBeLessThan(40);
  await page.keyboard.press('m');
  await expect(page.locator('#map-screen')).toBeVisible();
  await expect.poll(async () => (await debug()).mapOpen).toBe(true);

  // A click west of the player (map centre) sets a waypoint; the HUD shows its distance. The fixture's one road runs
  // 100 m west from the player, and the waypoint is about 125 m west (the map opens at 0.12 px per metre).
  await page.mouse.click(vp.width / 2 - 15, vp.height / 2);
  await expect.poll(async () => (await debug()).waypoint).not.toBeNull();
  await expect(page.locator('#waypoint')).toBeVisible();
  await expect(page.locator('#waypoint')).toContainText(' m');

  await page.keyboard.press('m');
  await expect(page.locator('#map-screen')).toBeHidden();
  await expect.poll(async () => (await debug()).mapOpen).toBe(false);

  // The route to the waypoint runs along the road, and the minimap draws it as a marigold line.
  await expect.poll(() => page.evaluate(() => (window as unknown as KtmWindow).__ktm?.routeGuide?.tracker.route?.points.length ?? 0), { timeout: 20_000 }).toBeGreaterThan(1);
  const route = await page.evaluate(() => { const t = (window as unknown as KtmWindow).__ktm!.routeGuide!.tracker; return { searches: t.searches, ms: t.searchMs, length: t.route!.length }; });
  console.log(`route: ${Math.round(route.length)} m, ${route.searches} search(es), last ${route.ms.toFixed(2)} ms`);
  await expect.poll(() => marigoldPixels(page), { timeout: 20_000 }).toBeGreaterThan(150);
  expect(errors, 'page errors').toEqual([]);
});

/** Minimap pixels of the route's marigold (#E8902B), within a small tolerance. */
function marigoldPixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.getElementById('minimap') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]! - 0xe8) + Math.abs(d[i + 1]! - 0x90) + Math.abs(d[i + 2]! - 0x2b) < 12) n++;
    return n;
  });
}
