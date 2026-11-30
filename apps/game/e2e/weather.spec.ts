import { expect, type Page, test } from '@playwright/test';

interface WeatherLike { mode: string; source(now: number): string; state(now: number): { tempC: number }; poller: { error?: string; live(now: number): unknown } }
interface KtmWindow {
  __ktmReady?: boolean;
  __papercraft?: { step(sec: number): number };
  __ktm?: { clock: { mode: string; time: number }; weather: WeatherLike; weatherPaper: { rainStrokes: number } };
}

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: 120_000 });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
}

const WEATHER = { latitude: 27.7, longitude: 85.3, current: { time: '2026-11-30T09:15', interval: 900, temperature_2m: 19.4, cloud_cover: 35, precipitation: 0, weather_code: 2, visibility: 24140, wind_speed_10m: 7.6, is_day: 1 } };
const AIR = { latitude: 27.7, longitude: 85.3, current: { time: '2026-11-30T09:00', interval: 3600, pm2_5: 61.2, us_aqi: 154 } };
const CORS = { 'access-control-allow-origin': '*' };

/** Kathmandu's local hour now (UTC+5:45), as the clock computes it. */
const kathmanduHour = () => { const d = new Date(Date.now() + 345 * 60_000); return d.getUTCHours() + d.getUTCMinutes() / 60; };

test('with the weather API blocked the game falls back to a default sky and keeps running', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.route(/open-meteo\.com/, (route) => route.abort());

  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await page.waitForFunction(() => (window as unknown as KtmWindow).__ktm!.weather.poller.error !== undefined, null, { timeout: 30_000 });
  const s = await page.evaluate(() => { const w = (window as unknown as KtmWindow).__ktm!.weather; const n = Date.now(); return { mode: w.mode, source: w.source(n), live: w.poller.live(n) ?? null }; });
  expect(s).toEqual({ mode: 'live', source: 'offline', live: null });
  // no temperature is shown for a sky nobody measured
  await expect(page.locator('.tag.clock .temp')).toBeHidden();
  await expect(page.locator('.tag.clock .mode')).toHaveText('live');
  expect(errors, 'page errors').toEqual([]);
});

test('live weather shows the temperature in the HUD and Kathmandu\'s real time', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.route(/api\.open-meteo\.com/, (route) => route.fulfill({ json: WEATHER, headers: CORS }));
  await page.route(/air-quality-api\.open-meteo\.com/, (route) => route.fulfill({ json: AIR, headers: CORS }));

  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1');
  await ready(page);
  await expect(page.locator('.tag.clock .temp')).toHaveText('19°C', { timeout: 30_000 });
  const c = await page.evaluate(() => { const k = (window as unknown as KtmWindow).__ktm!.clock; return { mode: k.mode, time: k.time }; });
  expect(c.mode).toBe('live');
  const d = Math.abs(c.time - kathmanduHour());
  expect(Math.min(d, 24 - d), 'clock vs Kathmandu real time (h)').toBeLessThan(0.1);
  expect(errors, 'page errors').toEqual([]);
});

test('?t= plays a day from that time and ?weather= chooses a sky; rain is paper strokes', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.route(/open-meteo\.com/, (route) => route.abort());

  await page.goto('/?traffic=0&peds=0&freeze=1&reset=1&t=14:00&weather=rain');
  await ready(page);
  const k = await page.evaluate(() => { const w = (window as unknown as KtmWindow).__ktm!; return { mode: w.clock.mode, time: w.clock.time, weather: w.weather.mode, temp: w.weather.state(Date.now()).tempC }; });
  expect(k).toEqual({ mode: 'play', time: 14, weather: 'rain', temp: 17 });
  await expect(page.locator('.tag.clock .temp')).toHaveText('17°C');
  await expect(page.locator('.tag.clock .mode')).toHaveText('play');
  await page.evaluate(() => (window as unknown as KtmWindow).__papercraft!.step(0.2));
  expect(await page.evaluate(() => (window as unknown as KtmWindow).__ktm!.weatherPaper.rainStrokes)).toBeGreaterThan(300);
  expect(errors, 'page errors').toEqual([]);
});
