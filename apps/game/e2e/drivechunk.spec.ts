// The driving code does not download, then does: the player is told, and the next press of Drive brings it in (#784).
import { expect, test } from '@playwright/test';

test('a failed download of the driving code is said, and the next press of Drive asks again', async ({ page }) => {
  test.setTimeout(420_000); // the late parts are slow on a software renderer
  await page.addInitScript(() => {
    // A player, not a test run: the driving code is then a late part, not something the start waits for. The page's first
    // script still reads a test run, so there is no loading screen to wait for.
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => !document.documentElement?.classList.contains('no-boot') });
    // The notice leaves by itself, so it is noted when it arrives.
    new MutationObserver(() => {
      const n = document.querySelector('.drive-failed');
      if (n) (window as { __said?: string }).__said = n.textContent ?? '';
    }).observe(document, { childList: true, subtree: true });
  });
  let blocked = true;
  await page.route(/\/driveKit[^/]*\.(ts|js)(\?.*)?$/, (route) => (blocked ? route.abort() : route.continue()));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?traffic=0&peds=0');
  await page.waitForFunction(() => (window as { __said?: string }).__said, null, { timeout: 300_000 });
  expect(await page.evaluate(() => (window as { __said?: string }).__said)).toBe('Driving did not load. Press Drive to try again, or reload.Reload');

  blocked = false;
  await page.locator('#modebar [data-mode="drive"]').click();
  await expect(page.getByRole('button', { name: /start driving/i })).toBeVisible({ timeout: 180_000 });
  await expect(page.locator('.drive-failed')).toHaveCount(0);
  expect(errors).toEqual([]);
});
