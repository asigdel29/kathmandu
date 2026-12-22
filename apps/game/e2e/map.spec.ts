import { expect, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { mapOpen: boolean; waypoint: { x: number; z: number } | null };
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
  await page.keyboard.press('m');
  await expect(page.locator('#map-screen')).toBeVisible();
  await expect.poll(async () => (await debug()).mapOpen).toBe(true);

  // A click east of the player (map centre) sets a waypoint; the HUD shows its distance.
  await page.mouse.click(vp.width / 2 + 40, vp.height / 2);
  await expect.poll(async () => (await debug()).waypoint).not.toBeNull();
  await expect(page.locator('#waypoint')).toBeVisible();
  await expect(page.locator('#waypoint')).toContainText(' m');

  await page.keyboard.press('m');
  await expect(page.locator('#map-screen')).toBeHidden();
  await expect.poll(async () => (await debug()).mapOpen).toBe(false);
  expect(errors, 'page errors').toEqual([]);
});

interface RouteWindow {
  __ktmReady?: boolean;
  __ktm: {
    graph: { nodes(): Iterable<{ x: number; z: number }> };
    player: { position: { x: number; z: number } };
    route?: { searches: number; route?: { length: number; points: unknown[] } };
  };
}

/** Pixels of the minimap's backing store within a few steps of the route's marigold (#E8902B). */
const marigoldPixels = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const c = document.getElementById('minimap') as HTMLCanvasElement;
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]! - 0xe8) <= 6 && Math.abs(d[i + 1]! - 0x90) <= 6 && Math.abs(d[i + 2]! - 0x2b) <= 6 && d[i + 3]! > 250) n++;
  return n;
});

test('a waypoint set on the map draws a marigold route on the minimap', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto('/?tile=x14_y17&traffic=0');
  await page.waitForFunction(() => (window as unknown as RouteWindow).__ktmReady === true, null, { timeout: 120_000 });
  await expect(page.locator('#minimap')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as RouteWindow).__ktm.route))).toBe(true);
  const before = await marigoldPixels(page);

  // The road node furthest from the player within 300 m (the fixture tile has one short road), and a point 60 m south of it,
  // so the route runs along the road and then straight on to the waypoint.
  const aim = await page.evaluate(() => {
    const k = (window as unknown as RouteWindow).__ktm; const p = k.player.position;
    let best: { x: number; z: number; d: number } | undefined;
    for (const n of k.graph.nodes()) {
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d <= 300 && (!best || d > best.d)) best = { x: n.x, z: n.z, d };
    }
    return best && best.d > 50 ? { dx: best.x - p.x, dz: best.z - p.z + 60 } : undefined;
  });
  expect(aim, 'a road node near the player').toBeDefined();

  const vp = page.viewportSize()!;
  await page.keyboard.press('m');
  await expect(page.locator('#map-screen')).toBeVisible();
  // The map opens centred on the player at 0.12 CSS px per metre (MAP_DEFAULT_PX_PER_M), north up.
  await page.mouse.click(vp.width / 2 + aim!.dx * 0.12, vp.height / 2 + aim!.dz * 0.12);
  await expect.poll(() => page.evaluate(() => (window as unknown as RouteWindow).__ktm.route?.route?.points.length ?? 0)).toBeGreaterThan(1);
  await page.keyboard.press('m');
  await expect(page.locator('#map-screen')).toBeHidden();

  await expect.poll(() => marigoldPixels(page), { timeout: 10_000 }).toBeGreaterThan(before + 150);
  const searches = await page.evaluate(() => (window as unknown as RouteWindow).__ktm.route!.searches);
  await page.waitForTimeout(1500);
  // standing still, the route is not searched again in each frame
  expect(await page.evaluate(() => (window as unknown as RouteWindow).__ktm.route!.searches)).toBeLessThanOrEqual(searches + 1);
  expect(errors, 'page errors').toEqual([]);
});
