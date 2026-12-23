/**
 * The prompt for the action in reach, end to end: out of the taxi the walker stands beside it and the HUD says "E Enter taxi";
 * he walks away and the prompt goes; he walks back and it comes. Frame by frame on the capture hook's fixed clock, the prompt is
 * on the page in exactly the frames in which the game finds a vehicle in reach (`nearVehicle`), and it never animates.
 */
import { expect, test } from '@playwright/test';

interface KtmWindow {
  __ktmReady?: boolean;
  __ktmDebug?: { driving: string | null; nearVehicle?: boolean };
  __ktm?: { player: { position: { x: number; z: number } }; vehicles: { type: string; group: { position: { x: number; z: number } } }[] };
  __papercraft?: { step(sec: number): number; steer(x: number | null, z?: number): void; resume(): void };
}

// the game starts slowly on a software renderer
test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);
// Ambient traffic and people stay off so nothing pushes the walker.
const START = '/?tile=x14_y17&vehicle=taxi&traffic=0&peds=0&weather=clear';

test('the prompt shows in the frame the taxi comes in reach and goes when the walker leaves', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto(START);
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: READY_MS });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
  await page.keyboard.press('Escape'); // the first-load controls card

  const prompt = page.locator('#hud .tag.reach');
  // in the taxi: the prompt is to step out, with the key the player used
  await expect(prompt).toBeVisible({ timeout: 30_000 });
  await expect(prompt).toHaveText('EStep out');
  // the toasts stack up from above the prompt, so both can be read
  expect(await page.evaluate(() => document.querySelector('#toasts')!.getBoundingClientRect().bottom <= document.querySelector('#hud .tag.reach')!.getBoundingClientRect().top), 'toasts are above the prompt').toBe(true);
  await page.keyboard.press('KeyP'); // paused: the key does nothing, so no prompt
  await expect(prompt).toBeHidden();
  await page.keyboard.press('KeyP');
  await expect(prompt).toBeVisible();
  await page.keyboard.press('KeyE'); // leave the taxi
  await expect.poll(() => page.evaluate(() => (window as unknown as KtmWindow).__ktmDebug?.driving ?? null)).toBeNull();
  await expect(prompt).toHaveText('EEnter Taxi');

  // Walk straight away from the taxi, then back to it, one fixed frame at a time; after each frame, the prompt and the
  // game's own reach check must agree.
  const frames = await page.evaluate(() => {
    const w = window as unknown as KtmWindow;
    const hook = w.__papercraft!, k = w.__ktm!;
    const el = document.querySelector<HTMLElement>('#hud .tag.reach')!;
    const p = k.player.position;
    // the taxi he just left: the nearest one
    const dist = (v: { group: { position: { x: number; z: number } } }) => Math.hypot(v.group.position.x - p.x, v.group.position.z - p.z);
    const car = k.vehicles.filter((v) => v.type === 'taxi').sort((a, b) => dist(a) - dist(b))[0]!.group.position;
    const away = { x: p.x - car.x, z: p.z - car.z };
    const out: { near: boolean; shown: boolean; text: string; anims: number; d: number }[] = [];
    const run = (dir: { x: number; z: number }, until: (near: boolean, i: number) => boolean) => {
      hook.steer(dir.x, dir.z);
      let outFor = 0;
      for (let i = 0; i < 300; i++) {
        hook.step(1 / 30);
        const near = w.__ktmDebug!.nearVehicle === true;
        out.push({ near, shown: !el.hidden && el.getClientRects().length > 0, text: el.textContent ?? '', anims: el.getAnimations({ subtree: true }).length, d: Math.hypot(p.x - car.x, p.z - car.z) });
        outFor = near ? 0 : outFor + 1;
        if (until(near, outFor)) break;
      }
    };
    run(away, (_near, outFor) => outFor >= 10); // well out of reach
    run({ x: -away.x, z: -away.z }, (near) => near); // and back into it
    hook.steer(null);
    hook.resume();
    return out;
  });
  console.log(`frames: ${frames.length}; distance to the taxi ${frames[0]?.d.toFixed(2)} m, out to ${Math.max(...frames.map((f) => f.d)).toFixed(2)} m, back to ${frames.at(-1)?.d.toFixed(2)} m`);
  expect(frames.some((f) => !f.near), 'the walker left the taxi\'s reach').toBe(true);
  expect(frames.at(-1)?.near, 'the walker came back into reach').toBe(true);
  expect(frames.at(-1)?.text).toBe('EEnter Taxi');
  for (const [i, f] of frames.entries()) {
    expect(f.shown, `frame ${i} (${f.d.toFixed(2)} m): prompt shown = vehicle in reach`).toBe(f.near);
    if (f.near) expect(f.text).toMatch(/^E(Enter|Ride) /);
    expect(f.anims, `frame ${i}: the prompt does not animate`).toBe(0);
  }
  expect(await prompt.evaluate((el) => document.getAnimations().filter((a) => { const t = (a.effect as KeyframeEffect | null)?.target; return t ? el.contains(t) : false; }).length), 'document.getAnimations() for the prompt').toBe(0);
  expect(errors, 'page errors').toEqual([]);
});
