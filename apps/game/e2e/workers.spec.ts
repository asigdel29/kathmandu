import { expect, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { workers?: { prints: { jobs: number; failed: number }; tiles: { jobs: number; failed: number } } };
}

// CI turns the print worker off for tests and captures (every print is then drawn on the spot), so none of the other
// specs touch the worker path players run. `?workers` puts it on here: the tile's dressing and the prints are made in
// workers, and none of them may fail (a failure falls back to the main thread silently, which is the thing to catch).
test('the worker path makes the tile dressing and the prints without a failure', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto('/?tile=x14_y17&workers=1&traffic=0');
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
  await page.waitForFunction(() => {
    const w = (window as unknown as KtmWindow).__ktmDebug?.workers;
    return !!w && w.prints.jobs > 0;
  }, null, { timeout: 90_000 });
  const w = await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug!.workers!);
  console.log(`workers ${JSON.stringify(w)}`);
  expect(w.prints.jobs, 'prints made in a worker').toBeGreaterThan(0);
  expect(w.prints.failed, 'print jobs that failed').toBe(0);
  expect(w.tiles.failed, 'tile jobs that failed').toBe(0);
  expect(errors, 'page errors').toEqual([]);
});
