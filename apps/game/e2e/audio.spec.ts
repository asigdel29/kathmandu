import { expect, test } from '@playwright/test';

interface AudioState { started: boolean; muted: boolean; loaded: number; night: number; flaps: number; steps: number; notes: number; bells: number; wings: number; rumble: number }
interface KtmWindow { __ktmReady?: boolean; __ktmDebug?: { audio?: AudioState; temples: number } }

test('sound starts on the first key press, plays no recorded loop, and N toggles mute', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  const audioRequests: string[] = [];
  page.on('requestfinished', (r) => { if (/\/audio\/[^/]+\.mp3/.test(r.url())) audioRequests.push(r.url()); });

  await page.goto('/?tile=x14_y17&vehicle=taxi&traffic=0');
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');

  const before = await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.audio);
  expect(before?.started, 'silent before any gesture').toBe(false);
  expect(audioRequests, 'no audio fetched before a gesture').toEqual([]);

  await page.keyboard.press('KeyH');
  await page.waitForFunction(() => (window as unknown as KtmWindow).__ktmDebug?.audio?.started === true, null, { timeout: 30_000 });
  const started = await page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug);
  console.log(`audio ${JSON.stringify(started?.audio)} temples=${started?.temples}`);
  expect(started?.audio?.loaded).toBe(1); // the horn is the only recording; everything else is synthesised
  expect(audioRequests.map((u) => u.split('/').pop())).toEqual(['horn.mp3']);
  // the piano is scheduled ahead of the audio clock: a few seconds in, notes have been placed (a sparse line, so not many)
  await page.waitForFunction(() => ((window as unknown as KtmWindow).__ktmDebug?.audio?.notes ?? 0) > 0, null, { timeout: 15_000 });

  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => (window as unknown as KtmWindow).__ktmDebug?.audio?.muted === true, null, { timeout: 10_000 });
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => (window as unknown as KtmWindow).__ktmDebug?.audio?.muted === false, null, { timeout: 10_000 });
  expect(errors, 'page errors').toEqual([]);
});
