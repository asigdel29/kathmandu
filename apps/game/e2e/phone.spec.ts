// A phone, upright and on its side: every screen opens and closes by touch, controls are big enough, stay on the screen and do not cover each other.
import { expect, type Page, test } from '@playwright/test';

const QUERY = '/?tile=x14_y17&vehicle=taxi&traffic=0&peds=0&weather=clear&reset=1';
/** The smallest side of a target a thumb can hit (CSS pixels, with a pixel of rounding). */
const MIN_TARGET = 43.5;

async function load(page: Page): Promise<void> {
  await page.goto(QUERY);
  await page.waitForFunction(() => (window as unknown as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 150_000 });
  await expect(page.locator('#minimap')).toBeVisible();
  await expect(page.locator('#touch')).toBeVisible();
}

/** The buttons on show that are too small or reach past the screen. A button in a scrolling panel may be below its fold. */
function badTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => [...document.querySelectorAll<HTMLElement>('button')].flatMap((b) => {
    if (!b.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || b.closest('[inert]')) return [];
    const r = b.getBoundingClientRect();
    const name = b.textContent?.trim().slice(0, 20) || b.getAttribute('aria-label') || b.className;
    const scrolls = b.closest('.sheet.front, .set-body, .cr-body, .ex-results, .ex-landmarks');
    if (r.width < min || r.height < min) return [`small ${name} ${Math.round(r.width)}x${Math.round(r.height)}`];
    if (!scrolls && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) return [`off screen ${name}`];
    return [];
  }), MIN_TARGET);
}

/** The pairs of parts on show that lie on each other. */
function overlaps(page: Page, selectors: string[]): Promise<string[]> {
  return page.evaluate((list) => {
    const boxes = list.flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)]
      .filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('[inert]'))
      .map((e) => ({ s, r: e.getBoundingClientRect() })));
    return boxes.flatMap((a, i) => boxes.slice(i + 1)
      .filter((b) => a.s !== b.s && a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1)
      .map((b) => `${a.s} on ${b.s}`));
  }, selectors);
}

const HUD = ['#hud .tag.place', '#hud .tag.clock', '.hud-tr .btn', '.hud-cam', '#modebar', '#layers-btn', '#mission .tag.idle', '#minimap', '.hud-br .tag', '.touch-btn', '.touch-stick-hint'];

/** A panel fits the screen; whatever it cannot show, a finger can scroll to. */
async function fits(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y, `${selector} top`).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height, `${selector} bottom`).toBeLessThanOrEqual(vp.height + 1);
}

/** Two fingers moving apart on the open map draw it at a larger scale: the picture changes and the page does not zoom. */
async function pinchOpen(page: Page): Promise<void> {
  const vp = page.viewportSize()!;
  const picture = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('#map-screen canvas')!.toDataURL());
  const before = await picture();
  const cdp = await page.context().newCDPSession(page);
  const fingers = (gap: number) => [-1, 1].map((side, id) => ({ x: vp.width / 2 + side * gap, y: vp.height / 2, id }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(20) });
  for (const gap of [40, 70, 110]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(gap) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(picture).not.toBe(before);
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
  await expect(page.locator('.map-pop')).toHaveAttribute('data-open', 'false');
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test.describe(`phone ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('every screen works by touch', async ({ page }) => {
      test.setTimeout(420_000);
      const errors: Error[] = [];
      page.on('pageerror', (e) => { errors.push(e); });
      await load(page);
      const dismiss = page.locator('[data-card="controls"] button');
      if (await dismiss.isVisible()) await dismiss.tap();
      expect(await badTargets(page), 'driving').toEqual([]);
      expect(await overlaps(page, HUD), 'driving').toEqual([]);

      // the map: opened by the minimap, zoomed with two fingers, closed by its button
      await page.locator('#minimap').tap();
      await expect(page.locator('#map-screen')).toBeVisible();
      await pinchOpen(page);
      await page.locator('#map-screen .map-close').tap();
      await expect(page.locator('#map-screen')).toBeHidden();

      // on foot, the missions list: opened by its tag, closed by its button
      await page.locator('.touch-door').tap();
      await expect(page.locator('#mission .tag.idle')).toBeVisible();
      expect(await overlaps(page, HUD), 'on foot').toEqual([]);
      await page.locator('#mission .tag.idle').tap();
      await expect(page.locator('#missions')).toHaveAttribute('data-open', 'true');
      expect(await badTargets(page), 'missions').toEqual([]);
      await fits(page, '#missions .sheet.front');
      await expect(page.locator('#missions .list-close')).toBeInViewport({ ratio: 1 });
      await page.locator('#missions .list-close').tap();
      await expect(page.locator('#missions')).toHaveAttribute('data-open', 'false');

      // the Drive picker: the start button is on the screen without a scroll
      await page.locator('.touch-pick').tap();
      await expect(page.locator('#drive-picker')).toHaveAttribute('data-open', 'true');
      expect(await badTargets(page), 'drive picker').toEqual([]);
      await fits(page, '#drive-picker .sheet.front');
      await expect(page.locator('#drive-picker .pk-go')).toBeInViewport({ ratio: 1 });
      await page.locator('#drive-picker .pk-close').tap();
      await expect(page.locator('#drive-picker')).toHaveAttribute('data-open', 'false');

      // pause and settings fit the screen
      await page.locator('.hud-tr button[aria-label^="Pause"]').tap();
      await fits(page, '[data-card="pause"] .sheet.front');
      expect(await badTargets(page), 'pause').toEqual([]);
      // the controls card has no part cut off at the side
      await page.locator('[data-card="pause"] button', { hasText: 'Controls' }).tap();
      const cut = () => page.locator('[data-card="controls"] .sheet.front').evaluate((e) => e.scrollWidth - e.clientWidth);
      await expect.poll(cut).toBeLessThanOrEqual(0);
      await page.locator('[data-card="controls"] .foot button').tap();
      await page.locator('[data-card="pause"] button', { hasText: 'Settings' }).tap();
      await fits(page, '[data-card="settings"] .sheet.front');
      expect(await badTargets(page), 'settings').toEqual([]);
      await page.locator('[data-card="settings"] .foot button').tap();
      await page.locator('[data-card="pause"] button', { hasText: 'Resume' }).tap();

      // search and landmarks close by touch
      for (const [open, card] of [['button[aria-label^="Search"]', 'Search'], ['button[aria-label^="Landmarks"]', 'Landmarks']] as const) {
        await page.locator(open).tap();
        const dialog = page.locator(`.center[role="dialog"][aria-label*="${card}" i]`);
        await expect(dialog).toHaveAttribute('data-open', 'true');
        await dialog.locator('.touch-close').tap();
        await expect(dialog).toHaveAttribute('data-open', 'false');
      }
      expect(await page.evaluate(() => [scrollX, scrollY, visualViewport!.scale])).toEqual([0, 0, 1]);
      expect(errors, 'page errors').toEqual([]);
    });
  });
}
