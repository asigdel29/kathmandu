// A phone, upright and on its side: every screen opens and closes by touch, controls are big enough, stay on the screen and do not cover each other.
import { expect as expectSoon, type Page, test } from '@playwright/test';

/** A software renderer draws few frames, fewer on a shared runner: the game gets time to answer. */
const expect = expectSoon.configure({ timeout: 30_000 });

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

/** The pairs of parts on show that lie on each other: any two elements, also two that one selector finds. */
function overlaps(page: Page, selectors: string[]): Promise<string[]> {
  return page.evaluate((list) => {
    const boxes = list.flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)]
      .filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('[inert]'))
      .map((e) => ({ s, e, r: e.getBoundingClientRect() })));
    return boxes.flatMap((a, i) => boxes.slice(i + 1)
      .filter((b) => !a.e.contains(b.e) && !b.e.contains(a.e) && a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1)
      .map((b) => `${a.s} on ${b.s}`));
  }, selectors);
}

const HUD = ['#hud .tag.place', '#hud .tag.clock', '.hud-tr .btn', '.hud-cam .btn', '.ex-counter', '#modebar', '#layers-btn', '#mission .tag.idle', '#mission .tag.prompt', '#minimap', '#waypoint .tag', '.hud-br .tag', '.hud-bc .tag', '.tag.activity', '.banner-stack .sheet.front', '.touch-btn', '.touch-stick-hint'];

/** A panel fits the screen; whatever it cannot show, a finger can scroll to. */
async function fits(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y, `${selector} top`).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height, `${selector} bottom`).toBeLessThanOrEqual(vp.height + 1);
}

/** Whether the part reaches into the middle of the screen, where the walker stands. */
const overWalker = (page: Page, selector: string) => page.evaluate((s) => {
  const e = document.querySelector(s)!, r = e.getBoundingClientRect();
  return e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && r.left < innerWidth / 2 + 30 && r.right > innerWidth / 2 - 30 && r.top < innerHeight / 2 + 40 && r.bottom > innerHeight / 2 - 40;
}, selector);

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
      await expect.poll(() => badTargets(page), { message: 'driving', timeout: 20_000 }).toEqual([]); // a card is smaller while it rises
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
      await expect.poll(() => badTargets(page), { message: 'missions', timeout: 20_000 }).toEqual([]); // a card is smaller while it rises
      await fits(page, '#missions .sheet.front');
      await expect(page.locator('#missions .list-close')).toBeInViewport({ ratio: 1 });
      await page.locator('#missions .list-close').tap();
      await expect(page.locator('#missions')).toHaveAttribute('data-open', 'false');

      // the Drive picker: the start button is on the screen without a scroll
      await page.locator('.touch-pick').tap();
      await expect(page.locator('#drive-picker')).toHaveAttribute('data-open', 'true');
      await expect.poll(() => badTargets(page), { message: 'drive picker', timeout: 20_000 }).toEqual([]); // a card is smaller while it rises
      await fits(page, '#drive-picker .sheet.front');
      await expect(page.locator('#drive-picker .pk-go')).toBeInViewport({ ratio: 1 });
      await page.locator('#drive-picker .pk-close').tap();
      await expect(page.locator('#drive-picker')).toHaveAttribute('data-open', 'false');

      // pause and settings fit the screen
      await page.locator('.hud-tr button[aria-label^="Pause"]').tap();
      await fits(page, '[data-card="pause"] .sheet.front');
      await expect.poll(() => badTargets(page), { message: 'pause', timeout: 20_000 }).toEqual([]); // a card is smaller while it rises
      // the controls card has no part cut off at the side
      await page.locator('[data-card="pause"] button', { hasText: 'Controls' }).tap();
      const cut = () => page.locator('[data-card="controls"] .sheet.front').evaluate((e) => e.scrollWidth - e.clientWidth);
      await expect.poll(cut).toBeLessThanOrEqual(0);
      await page.locator('[data-card="controls"] .foot button').tap();
      await page.locator('[data-card="pause"] button', { hasText: 'Settings' }).tap();
      await fits(page, '[data-card="settings"] .sheet.front');
      await expect.poll(() => badTargets(page), { message: 'settings', timeout: 20_000 }).toEqual([]); // a card is smaller while it rises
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

    test('on a first visit, toasts and the step tag cover nothing, and a paused game keeps its map shut', async ({ page }) => {
      test.setTimeout(420_000);
      await load(page);
      await page.locator('.touch-door').tap(); // leave the taxi: the first step shows
      const step = page.locator('#hud .tag.step');
      await expect(step).toBeVisible();

      await page.evaluate(() => { (window as unknown as { __ktm: { drive: { toaster: { show(t: object): void } } } }).__ktm.drive.toaster.show({ id: 1, tone: 'plain', text: 'A toast long enough to take a second line on a phone screen, as a fare does' }); });
      await expect(page.locator('#toasts .toast')).toBeVisible();
      await page.waitForTimeout(1000); // its rise is over: a tag measured on the way up is not where it rests
      const around = ['#toasts .toast', '#hud .tag.step', ...HUD];
      await expect.poll(async () => (await overlaps(page, around)).filter((p) => p.includes('.toast') || p.includes('.tag.step'))).toEqual([]);
      for (const part of ['#toasts .toast', '#hud .tag.step']) expect(await overWalker(page, part), `${part} is over the walker`).toBe(false);

      // the mission list stays in reach while the steps show
      await page.locator('#mission .tag.idle').tap();
      await expect(page.locator('#missions')).toHaveAttribute('data-open', 'true');
      await page.locator('#missions .list-close').tap();

      // on the map camera the camera buttons leave the step's words clear
      await page.locator('.touch-view').tap();
      await expect(page.locator('#touch')).toHaveAttribute('data-mode', 'explore');
      await expect(step).toBeVisible({ timeout: 30_000 }); // no step while the camera flies up
      await expect.poll(async () => (await overlaps(page, ['#hud .tag.step', '.hud-cam .btn', ...HUD])).filter((p) => p.includes('.tag.step'))).toEqual([]);

      // paused: a tap where the minimap is does not open the map
      await page.locator('.hud-tr button[aria-label^="Pause"]').tap();
      await expect(page.locator('[data-card="pause"]')).toHaveAttribute('data-open', 'true');
      const box = (await page.locator('#minimap').boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(1000);
      await expect(page.locator('#map-screen')).toBeHidden();
    });

    test('no walk or drive control stays on after a lost touch, a blur or a rotation', async ({ page }) => {
      test.setTimeout(420_000);
      await page.addInitScript(() => {
        const held = new Set<string>();
        (window as unknown as { __held: Set<string> }).__held = held;
        window.addEventListener('keydown', (e) => held.add(e.code), true);
        window.addEventListener('keyup', (e) => held.delete(e.code), true);
      });
      await load(page);
      const cdp = await page.context().newCDPSession(page);
      const finger = (type: 'touchStart' | 'touchMove' | 'touchCancel' | 'touchEnd', x = 0, y = 0) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' || type === 'touchMove' ? [{ x, y, id: 1 }] : [] });
      const held = () => page.evaluate(() => [...(window as unknown as { __held: Set<string> }).__held]);
      const touch = page.locator('#touch');
      const losses: [string, () => Promise<unknown>][] = [
        ['a lost touch', () => finger('touchCancel')],
        ['a blur', () => page.evaluate(() => { dispatchEvent(new Event('blur')); })],
        ['a rotation', () => page.setViewportSize({ width: page.viewportSize()!.height, height: page.viewportSize()!.width })],
      ];
      /** Put a finger on the control, take it away in the way named, and see that the control is let go. */
      const lose = async (x: () => Promise<{ x: number; y: number }>, on: () => Promise<void>, off: () => Promise<void>) => {
        for (const [name, loss] of losses) {
          const at = await x();
          await finger('touchStart', at.x, at.y);
          await finger('touchMove', at.x, at.y - 30);
          await on();
          await loss();
          await off().catch((e: unknown) => { throw new Error(`still on after ${name}: ${String(e)}`); });
          await finger('touchEnd').catch(() => {}); // a cancelled touch is over already
          await page.setViewportSize(viewport);
        }
      };

      // driving: the forward button
      await lose(async () => { const b = (await touch.locator('.touch-go').boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 + 15 }; },
        () => expect.poll(held).toContain('KeyW'), () => expect.poll(held).not.toContain('KeyW'));

      // on foot: the stick
      await touch.locator('.touch-door').tap();
      await expect(touch).toHaveAttribute('data-mode', 'walk');
      await lose(async () => ({ x: 90, y: page.viewportSize()!.height - 80 }),
        () => expect(touch).toHaveAttribute('data-stick', 'on'), () => expect(touch).toHaveAttribute('data-stick', 'off'));
    });
  });
}

/** The game's toasts, as the page has them. */
interface ToastWindow { __ktm: { drive: { toaster: { show(t: object): void; tick(ms: number): void } } } }

/** A taxi ride under way at night, with a long destination: the tallest and widest the fare's tag gets on a ride. */
const FARE = { kind: 'taxi', meter: false, night: true, phase: 'ride', fare: 240, total: 1240, rides: 3, destination: { name: 'Tribhuvan International Airport', nameNe: 'त्रिभुवन अन्तर्राष्ट्रिय विमानस्थल', distanceM: 4800 } };

/** A momo delivery under way: the activity's tag with a bar of its own, while a mission's clock runs. */
const MOMO = { kind: 'momo', phase: 'deliver', heat: 0.6, secondsLeft: 200, total: 900, deliveries: 2, destination: FARE.destination };

/** Set up an activity, a mission (its prompt on the clock, or its end banner) and a waypoint, held as long as the test measures them. */
function stage(page: Page, what: { activity?: 'fare' | 'momo'; mission?: 'prompt' | 'banner'; waypoint?: boolean }): Promise<void> {
  return page.evaluate(([on, activities]) => {
    const { drive, missions, waypoint, player } = (window as unknown as { __ktm: {
      drive: { hud: { update(v: object): void } };
      missions: { banner?: object | undefined; fsm?: object | undefined; accept(which: number): boolean };
      waypoint: { set(x: number, z: number): void; clear(): void };
      player: { position: { x: number; z: number } };
    } }).__ktm;
    const { hud } = drive;
    delete (hud as Partial<typeof hud>).update;
    hud.update(on.activity ? activities[on.activity] : { kind: 'none' });
    if (on.activity) hud.update = () => {};
    missions.fsm = undefined;
    missions.banner = on.mission === 'banner' ? { view: { tone: 'failed', title: 'Airport pickup to Thamel', detail: 'Out of time' }, left: 1e9 } : undefined;
    if (on.mission === 'prompt') missions.accept(0);
    if (on.waypoint) waypoint.set(player.position.x + 400, player.position.z + 300); else waypoint.clear();
  }, [what, { fare: FARE, momo: MOMO }] as const);
}

/** The safe-area insets of a phone with a notch, on its side and upright. */
const SIDE = { left: 47, right: 47, bottom: 21 };
const UPRIGHT = { top: 47, bottom: 34 };
/** A page size, and the insets of the phone that gives it. */
type Size = readonly [width: number, height: number, insets?: typeof SIDE | typeof UPRIGHT];
/** The sizes a phone gives the page, with and without the browser's bars. */
const SIZES: readonly Size[] = [[360, 640], [375, 667], [390, 664], [360, 780], [390, 844, UPRIGHT], [412, 915], [667, 375], [740, 360], [844, 390, SIDE], [932, 430], [568, 320], [667, 250], [667, 280], [844, 280, SIDE]];
/** Touch screens too large for a phone's rows: they keep the wide layout. */
const TABLETS: readonly Size[] = [[768, 1024], [800, 600], [1024, 768], [1280, 800]];
/** Give the page a size and the insets that go with it. */
async function resize(page: Page, [width, height, insets]: Size): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as 'Emulation.setEmulatedMedia', { insets: insets ?? {} } as object);
  await page.setViewportSize({ width, height });
}
/** A toast of two lines, a text and its detail, as a ride's end shows. */
const TOAST_NE = { id: 1, tone: 'narrative', text: 'धेरै महँगो भयो: उनी हिँडेर गए।', detail: 'भाडा तिरियो · रु १२०' };
/** The longest of the first-run steps in Nepali: the most words a message has to hold. */
const LONG_NE = 'दृश्य घुमाउन: स्क्रिनको दायाँ भागमा औंला तान्नुहोस्';

test.describe('every phone size', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  // the sweep below reads Nepali; English words are wider on the buttons and on the speed tag
  test('with English words, the prompt stays clear of Layers, and the missions tag of the speed tag in Fly', async ({ page }) => {
    test.setTimeout(600_000);
    await load(page);
    await page.waitForFunction(() => Boolean((window as unknown as { __ktm: { missions?: object } }).__ktm.missions));
    for (const size of [[390, 844, UPRIGHT], [375, 667]] as const) {
      await resize(page, size);
      await stage(page, { activity: 'fare', mission: 'prompt' });
      await expect(page.locator('#mission .tag.prompt')).toBeVisible();
      await expect.soft(page.locator('.tag.activity .ah-biglabel'), 'a fixed fare says so').toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(1200); // tags that rise have come to rest
      expect.soft(await overlaps(page, HUD), `${size[0]}x${size[1]}`).toEqual([]);
    }
    await stage(page, {});
    await resize(page, [844, 390, SIDE]);
    await page.locator('#modebar .mode-btn').nth(3).tap();
    await page.locator('[data-open="true"] button.row:not([aria-pressed])').first().tap(); // the first flyer of the picker
    await expect(page.locator('#touch')).toHaveAttribute('data-mode', 'fly');
    await expect(page.locator('.tag.speed .extra')).toBeVisible();
    await expect(page.locator('#mission .tag.idle')).toBeVisible();
    await page.waitForTimeout(1200);
    expect.soft(await overlaps(page, HUD), 'Fly').toEqual([]);
  });

  test('every part of the HUD keeps clear of every other and of the walker, at every size', async ({ page }, info) => {
    test.setTimeout(2_400_000); // some hundred layouts on a software renderer
    await page.goto(`${QUERY}&lang=ne`);
    await page.waitForFunction(() => (window as unknown as { __ktmReady?: boolean }).__ktmReady === true, null, { timeout: 150_000 });
    const parts = [...HUD, '#toasts .toast', '#hud .tag.step'];
    const bad: string[] = [];
    const cdp = await page.context().newCDPSession(page);
    let notch = '';
    const fit = async ([width, height, insets]: Size) => {
      notch = insets ? ' with a notch' : '';
      await cdp.send('Emulation.setSafeAreaInsetsOverride' as 'Emulation.setEmulatedMedia', { insets: insets ?? {} } as object);
      await page.setViewportSize({ width, height });
    };
    const measure = async (label: string) => {
      await page.waitForTimeout(1200); // tags that rise have come to rest
      const at = `${label} ${page.viewportSize()!.width}x${page.viewportSize()!.height}${notch}`;
      const before = bad.length;
      for (const pair of await overlaps(page, parts)) bad.push(`${at}: ${pair}`);
      for (const target of await badTargets(page)) bad.push(`${at}: ${target}`);
      for (const part of ['#toasts .toast', '#hud .tag.step', '#mission .tag.idle', '#mission .tag.prompt', '.tag.activity', '.banner-stack .sheet.front']) {
        if (await page.locator(part).first().isVisible() && await overWalker(page, part)) bad.push(`${at}: ${part} on the walker`);
      }
      // a picture of a layout only where it fails: a software renderer takes long over each one
      if (bad.length > before) await page.screenshot({ path: info.outputPath(`${at.replace(/ /g, '-')}.png`), timeout: 120_000 });
    };
    const sweep = async (mode: 'drive' | 'walk' | 'mission', sizes: readonly Size[] = SIZES) => {
      for (const size of sizes) {
        await fit(size);
        if (mode === 'walk') {
          await expect(page.locator('#hud .tag.step')).toBeVisible();
          await page.evaluate((words) => { document.querySelector('#hud .tag.step .what')!.textContent = words; }, LONG_NE);
          await measure('walk step');
        } else await measure(mode);
        // the toast's clock stands still while it is measured: a slow renderer takes longer than a toast stays
        await page.evaluate((toast) => {
          const { toaster } = (window as unknown as ToastWindow).__ktm.drive;
          toaster.tick = () => {};
          toaster.show(toast);
        }, TOAST_NE);
        for (const line of ['.toast-text', '.toast-detail']) await expect(page.locator(`#toasts ${line}`), 'the toast has two lines').toBeVisible();
        await measure(`${mode} toast`);
        await expect(page.locator('#toasts .toast'), 'the toast was there to be measured').toHaveCount(1);
        await page.evaluate(() => {
          const { toaster } = (window as unknown as ToastWindow).__ktm.drive;
          delete (toaster as Partial<typeof toaster>).tick;
          toaster.tick(60_000);
        });
        await expect(page.locator('#toasts .toast')).toHaveCount(0);
      }
    };
    const all = [...SIZES, ...TABLETS];
    // the step goes for good after three minutes of play, and this sweep can take longer: it is held away, or on show
    const hold = (hidden: boolean) => page.locator('#hud .tag.step').evaluate((tag, value) => {
      tag.toggleAttribute('hidden', value);
      Object.defineProperty(tag, 'hidden', { get: () => value, set: () => {}, configurable: true });
    }, hidden);
    /**
     * In the car, with a waypoint: a night fare; a mission's end banner over it, while a first-run step waits; and a delivery
     * beside a mission on the clock. A part that must be there and is not is a fault too.
     */
    const busy = async () => {
      for (const size of all) {
        await fit(size);
        const [width, height] = size;
        const oneRow = width > height && height < 700; // no second row: the mission's prompt wins
        for (const [state, what, shown] of [
          ['fare', { activity: 'fare' }, ['.tag.activity']],
          ['banner', { activity: 'fare', mission: 'banner' }, ['.banner-stack .sheet.front']],
          ['delivery', { activity: 'momo', mission: 'prompt' }, oneRow ? ['#mission .tag.prompt'] : ['#mission .tag.prompt', '.tag.activity']],
        ] as const) {
          await hold(state !== 'banner'); // a step on show has the row to itself, but for a banner
          await stage(page, { ...what, waypoint: true });
          // a slow renderer draws the new state late: the last banner can still hide a part
          for (const part of [...shown, '#waypoint .tag']) {
            await page.locator(part).waitFor({ timeout: 30_000 }).catch(() => bad.push(`${state} ${width}x${height}${notch}: ${part} is not there`));
          }
          await measure(state);
        }
      }
      await stage(page, {});
    };
    await page.waitForFunction(() => Boolean((window as unknown as { __ktm: { missions?: object } }).__ktm.missions));
    await busy();
    // in the car the step is the game's to show again
    await page.locator('#hud .tag.step').evaluate((tag) => { delete (tag as Partial<HTMLElement>).hidden; tag.removeAttribute('hidden'); });
    await sweep('drive', all);
    await fit([390, 844]);
    await page.locator('.touch-door').tap();
    await expect(page.locator('#hud .tag.step')).toBeVisible();
    await hold(true);
    for (const size of all) {
      await fit(size);
      await measure('walk');
    }
    await hold(false);
    await sweep('walk');
    await sweep('walk', TABLETS);
    await page.evaluate(() => { (window as unknown as { __ktm: { missions: { accept(which: number): boolean } } }).__ktm.missions.accept(0); });
    await expect(page.locator('#mission .tag.prompt')).toBeVisible();
    await sweep('mission', all);
    // the notice of a failed download (ui/loadFailed.ts), upright and on its side: it lies on nothing that is on show
    const module = '/src/ui/loadFailed.ts';
    for (const [width, height] of [[390, 844], [667, 375]] as const) {
      await fit([width, height]);
      await page.evaluate(async (url) => { (await import(url)).showLoadFailed(document.getElementById('paper-ui')!, 'drive.failed', () => {}, true); }, module);
      await page.waitForTimeout(1200);
      for (const pair of await overlaps(page, ['.load-failed .tag', '#toasts .toast', '#hud .tag.step', '#mission .tag.prompt', ...HUD])) if (pair.includes('.load-failed')) bad.push(`${width}x${height}: ${pair}`);
    }
    // a mission's end banner stands in that row for a moment: it shows, and the notice waits for it
    await stage(page, { mission: 'banner' });
    await expect(page.locator('.banner-stack .sheet.front')).toBeVisible();
    await expect(page.locator('.load-failed')).toHaveCount(1);
    await expect(page.locator('.load-failed')).toBeHidden();
    expect(bad).toEqual([]);
  });

  test('a second toast waits for the first and then has its full time', async ({ page }) => {
    test.setTimeout(420_000);
    await load(page);
    await page.evaluate(() => {
      const { toaster } = (window as unknown as ToastWindow).__ktm.drive;
      const tick = toaster.tick.bind(toaster);
      toaster.tick = () => {}; // the test keeps the time
      (window as unknown as { __pass(ms: number): void }).__pass = tick;
      toaster.show({ id: 1, tone: 'plain', text: 'first' });
      toaster.show({ id: 2, tone: 'plain', text: 'second' });
    });
    const pass = (ms: number) => page.evaluate((t) => { (window as unknown as { __pass(ms: number): void }).__pass(t); }, ms);
    const toast = (text: string) => page.locator('#toasts .toast', { hasText: text });
    await expect(toast('first')).toBeVisible();
    await expect(toast('second')).toBeHidden();
    await pass(2_900); // past the time of one
    await expect(toast('first')).toHaveCount(0);
    await expect(toast('second')).toBeVisible();
    await pass(2_000);
    await expect(toast('second'), 'it kept its time while it waited').toBeVisible();
    await pass(1_000);
    await expect(toast('second')).toHaveCount(0);
  });

  test('a plain toast is cut before the narrative ones, and one cut while it waits leaves at once', async ({ page }) => {
    test.setTimeout(420_000);
    await load(page);
    await page.evaluate(() => {
      const { toaster } = (window as unknown as ToastWindow).__ktm.drive;
      toaster.tick = () => {};
      toaster.show({ id: 1, tone: 'narrative', text: 'toast 1' });
    });
    await expect(page.locator('#toasts .toast')).toBeVisible();
    // read in the same task as the fourth show: a card that waits has no transition, so nothing may be left to wait for
    const left = await page.evaluate(() => {
      const { toaster } = (window as unknown as ToastWindow).__ktm.drive;
      for (const [id, tone] of [[2, 'plain'], [3, 'narrative'], [4, 'narrative']] as const) toaster.show({ id, tone, text: `toast ${id}` });
      return [...document.querySelectorAll('#toasts .toast-text')].map((e) => e.textContent);
    });
    expect(left).toEqual(['toast 1', 'toast 3', 'toast 4']);
  });

  test('where memory is short, no spare tile is kept and the airfield lets its prints go sooner', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 4 }));
    await load(page);
    await expect.poll(() => page.evaluate(() => {
      const { streamer, air } = (window as unknown as { __ktm: { streamer: { spareTiles: number }; air?: { airfield: { shortMemory: boolean } } } }).__ktm;
      return [streamer.spareTiles, air?.airfield.shortMemory];
    })).toEqual([0, true]);
  });

  test('no key is named on a touch screen, and at a short height the mode bar still picks a vehicle', async ({ page }) => {
    test.setTimeout(420_000);
    await page.setViewportSize({ width: 568, height: 320 });
    await page.route('**/api/flights', (r) => r.fulfill({ status: 502, json: {} }));
    await load(page);
    await page.keyboard.press('Shift'); // a key the browser trusts, as from a paired or an on-screen keyboard
    await page.waitForTimeout(1000);
    await expect(page.locator('#hud .tag.reach')).toBeHidden();
    // with no feed of the aircraft nothing on the screen says so, but the layers card does
    await page.evaluate(() => { (window as unknown as { __ktm: { air: { flights: { failures: number } } } }).__ktm.air.flights.failures = 2; });
    await page.waitForFunction(() => document.body.classList.contains('air-down'));
    expect(await page.evaluate(() => /no live data|feed down/i.test(document.body.innerText))).toBe(false);
    await page.locator('#layers-btn').tap();
    await expect(page.locator('#layers-panel .feed-note')).toBeVisible();
    await page.locator('#layers-btn').tap();
    await page.locator('#modebar .mode-btn').nth(1).tap();
    await expect(page.locator('#drive-picker')).toHaveAttribute('data-open', 'true');
    await page.locator('#drive-picker .pk-close').tap();
    await page.locator('.hud-tr button[aria-label^="Pause"]').tap();
    await page.locator('[data-card="pause"] button', { hasText: 'Controls' }).tap();
    await expect(page.locator('[data-card="controls"] .grid.touch > div').first()).toBeVisible();
    await expect(page.locator('[data-card="controls"] .key:visible')).toHaveCount(0);
    await page.locator('[data-card="controls"] .foot button').tap();
    await page.locator('[data-card="pause"] button', { hasText: 'Resume' }).tap();
    // photo mode says what the fingers do. The tap starts the flight to the map camera, which is slow on a software renderer
    await page.locator('button[aria-label^="Photo"]').tap();
    await expect(page.locator('#photo-ui .ex-note')).toContainText('pinch', { timeout: 120_000 });
    await expect(page.locator('#photo-ui .ex-note')).not.toContainText(/wheel|WASD/);
  });
});
