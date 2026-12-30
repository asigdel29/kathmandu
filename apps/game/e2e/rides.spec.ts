/**
 * A link that starts a ride: `?sail=` and `?fly=`, with `capture` (the review frames' start) as the capture hook opens them.
 * The start ride runs before the game says it is ready, so a part of the start that it needs and that is not made yet stops
 * the whole start with an error on the HUD. A player's link starts behind the loading screen, which waits for the tiles at the launch.
 */
import { expect, test, type Page } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { mode: string };
}

// `openAsPlayer` answers for the map itself: the page's cache worker would ask past it
test.use({ serviceWorkers: 'block' });
// the game starts slowly on a software renderer
test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);

for (const [ride, mode] of [['sail=dunga', 'walk|sail'], ['fly=pigeon', 'fly']] as const) {
  test(`?${ride}&capture starts with no error`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => { errors.push(e.message); });
    await page.goto(`/?tile=x14_y17&${ride}&capture&traffic=0&peds=0&weather=clear`);
    await page.waitForFunction(() => {
      const w = window as unknown as KtmWindow;
      return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
    }, null, { timeout: READY_MS });
    const hud = await page.locator('#hud').textContent();
    expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
    expect(errors, 'page errors').toEqual([]);
    // the fixture tile has no river: a boat finds no water and the hero stays on foot; the pigeon flies from where he stands
    expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.mode)).toMatch(new RegExp(`^(${mode})$`));
  });
}

// A player's link: the launches are far from the usual start, and the page starts at the launch.
/** The fixture's one tile, which stands at the usual start. */
const FIXTURE = 'x14_y17';
/** The tile of each default launch. */
const LAUNCH_TILE = { 'sail=dunga': 'x19_y18', 'fly=glider': 'x01_y12' } as const;

/** What a player's page did behind its loading screen, read by `openAsPlayer`. */
interface Seen { tiles: Set<string>; poses: { x: number; z: number }[] }

/**
 * Opens a link as a player (with the loading screen) and waits until the screen has gone. The launch's tile is a copy of the
 * fixture's, or a copy with water over all of it (its ground model, a second time), or its files are missing.
 */
async function openAsPlayer(page: Page, query: string, launch: string, files: 'there' | 'water' | 'missing' = 'there'): Promise<Seen> {
  const tiles = new Set<string>();
  page.on('request', (r) => { const id = /\/world\/tiles\/(x\d+_y\d+)\//.exec(r.url())?.[1]; if (id) tiles.add(id); });
  await page.route('**/world/manifest.v2.json', (route) => route.fulfill({ status: 404 })); // the page reads the full manifest then
  await page.route('**/world/manifest.json', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.tiles[launch] = body.tiles[FIXTURE];
    await route.fulfill({ response: res, json: body });
  });
  await page.route(`**/world/tiles/${launch}/**`, async (route) => {
    if (files === 'missing') { await route.fulfill({ status: 404 }); return; }
    const url = route.request().url().replace(launch, FIXTURE);
    if (files === 'water' && url.includes('/meta.json')) {
      const res = await route.fetch({ url }), meta = await res.json();
      meta.bytes['water.glb'] = meta.bytes['terrain.glb'];
      await route.fulfill({ response: res, json: meta });
      return;
    }
    await route.fulfill({ response: await route.fetch({ url: files === 'water' ? url.replace('water.glb', 'terrain.glb') : url }) });
  });
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    const w = window as unknown as { __poses: object[]; __papercraft?: { flightNow(): object | null; sailNow(): object | null } };
    w.__poses = [];
    setInterval(() => { const at = w.__papercraft?.flightNow() || w.__papercraft?.sailNow(); if (at && performance.getEntriesByName('ktm:handoff').length === 0) w.__poses.push(at); }, 20);
  });
  await page.goto(`/?${query}&traffic=0&peds=0&weather=clear`);
  await page.waitForFunction(() => (window as { __ktmLoaded?: boolean }).__ktmLoaded === true, null, { timeout: READY_MS });
  return { tiles, poses: await page.evaluate(() => (window as unknown as { __poses: Seen['poses'] }).__poses) };
}

/** True when the ground under the player is loaded. */
const onGround = (page: Page): Promise<boolean> => page.evaluate(() => {
  const { player, streamer } = (window as unknown as { __ktm: { player: { position: { x: number; z: number } }; streamer: { heightAt(x: number, z: number): number | undefined } } }).__ktm;
  return streamer.heightAt(player.position.x, player.position.z) !== undefined;
});

for (const mode of ['', 'mode=explore&']) {
  for (const ride of ['sail=dunga', 'fly=glider'] as const) {
    test(`a player's link ?${mode}${ride} opens at its launch and loads no other place`, async ({ page }) => {
      const { tiles, poses } = await openAsPlayer(page, mode + ride, LAUNCH_TILE[ride]);
      expect([...tiles], 'tiles asked for').toEqual([LAUNCH_TILE[ride]]);
      expect(await onGround(page), 'ground under the player').toBe(true);
      if (ride === 'sail=dunga') return; // the fixture has no river: the player stands at the launch
      expect(poses.length, 'poses seen behind the loading screen').toBeGreaterThan(1);
      expect(poses.at(-1), 'the glider waits for the player').toEqual(poses[0]);
      expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.mode)).toBe('fly');
    });
  }
}

test('a boat on water waits at its launch behind the loading screen', async ({ page }) => {
  // the water made here has no current, so only the oars move the boat: `autodrive` holds "row"
  const { poses } = await openAsPlayer(page, 'sail=dunga&autodrive=1', LAUNCH_TILE['sail=dunga'], 'water');
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.mode)).toBe('sail');
  expect(poses.length, 'poses seen behind the loading screen').toBeGreaterThan(1);
  expect(poses.at(-1), 'the boat waits for the player').toEqual(poses[0]);
});

/** The place on foot of a player who saved before he opened the link: far from each launch. */
const SAVED = { version: 1, x: -6169, y: 40, z: -463, heading: 1, timeOfDay: 12, vehicle: null, savedAt: 1 };

/** What the page saves when it is left. */
const saveOnLeaving = (page: Page) => page.evaluate(() => {
  document.dispatchEvent(new Event('visibilitychange'));
  return JSON.parse(localStorage.getItem('ktm.save.v1')!) as typeof SAVED;
});

for (const [ride, files] of [['sail=dunga', 'water'], ['fly=glider', 'there']] as const) {
  test(`a player's link ?${ride} leaves the saved place alone until he steps off`, async ({ page }) => {
    await page.addInitScript((save) => localStorage.setItem('ktm.save.v1', JSON.stringify(save)), SAVED);
    await openAsPlayer(page, ride, LAUNCH_TILE[ride], files);
    const { x, y, z, heading, vehicle } = SAVED;
    expect(await saveOnLeaving(page)).toMatchObject({ x, y, z, heading, vehicle });
    // another ride ends this one on foot first: from there on the save is where he is
    await page.evaluate(() => (window as unknown as { __papercraft: { ride(a: object): void } }).__papercraft.ride({ kind: 'fly', flight: 'pigeon' }));
    await expect.poll(async () => (await saveOnLeaving(page)).x, { timeout: READY_MS }).not.toBe(x);
  });
}

// `%66` is `f`: the second address names the same ride in code
for (const ride of ['sail=dunga', 'fly=glider', '%66ly=glider'] as const) {
  test(`a player's link ?${ride} whose launch does not load opens at the usual start`, async ({ page }) => {
    const launch = LAUNCH_TILE[decodeURIComponent(ride) as keyof typeof LAUNCH_TILE];
    const { tiles } = await openAsPlayer(page, `tile=${FIXTURE}&mode=walk&${ride}`, launch, 'missing');
    expect([...tiles].sort(), 'tiles asked for').toEqual([FIXTURE, launch].sort());
    expect(await onGround(page), 'ground under the player').toBe(true);
    expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.mode)).toBe('walk');
  });
}
