/**
 * `bun run trailer`: film the 60-second trailer (#213 item 6). It opens the game in Chromium with `?capture` (no
 * overlays, every part loaded first), puts the Explore camera on the path of `path.ts` and the clock on the sunset,
 * steps the game on its fixed clock (`window.__papercraft.step`) one frame at a time, saves each frame as a PNG, and
 * joins the frames into `trailer.mp4` with ffmpeg when ffmpeg is installed. `tools/trailer/README.md` says how.
 */
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { ffmpegArgs, frameTimes, parseArgs } from './args.ts';
import { KEYS, clockAt, viewAt, type TrailerView } from './path.ts';

/** The part of the page this script drives. */
interface TrailerWindow {
  __ktmReady?: boolean;
  __ktm?: {
    director: { setView(v: TrailerView): void };
    clock: { setTime(h: number): void; sunTimes(): { sunset: number } };
    streamer: { busy: boolean };
  };
  __papercraft?: { restart(): void; step(sec: number): number };
}

// The weather and the date are pinned: a clear sky, and the sunset of one fixed day, so two renders match.
const PIN = 'weather=clear&date=2026-02-01&tihar=0';
/** Longest wait for the tiles of one frame (ms of real time). */
const SETTLE_MS = 20_000;

/** Put the camera and the clock where the path has them at `t`, and step the game by `dt` seconds. */
async function place(page: Page, v: TrailerView, hour: number, dt: number): Promise<void> {
  await page.evaluate(({ v, hour, dt }) => {
    const w = window as unknown as TrailerWindow;
    w.__ktm!.director.setView(v);
    w.__ktm!.clock.setTime(hour);
    w.__papercraft!.step(dt);
  }, { v, hour, dt });
}

/** Step the game by a sliver of time until the streamer has the tiles of the view in, or the wait runs out. */
async function settle(page: Page, v: TrailerView, hour: number): Promise<number> {
  const t0 = Date.now();
  while (Date.now() - t0 < SETTLE_MS) {
    const busy = await page.evaluate(() => (window as unknown as TrailerWindow).__ktm!.streamer.busy);
    if (!busy) break;
    await page.waitForTimeout(100);
    await place(page, v, hour, 1 / 600);
  }
  return Date.now() - t0;
}

async function main(): Promise<void> {
  const a = parseArgs(process.argv.slice(2));
  const out = resolve(a.out), framesDir = join(out, 'frames');
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });

  const browser = await chromium.launch({ headless: !a.headed, args: ['--ignore-gpu-blocklist', '--enable-gpu'] });
  const page = await browser.newPage({ viewport: { width: a.width, height: a.height }, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on('pageerror', (e) => { errors.push(String(e.message ?? e)); });
  const first = viewAt(a.from);
  const url = `${a.base}/?capture&mode=explore&tile=x14_y17&traffic=1&peds=1&${PIN}`
    + `#${first.x.toFixed(0)},${first.z.toFixed(0)},${first.dist.toFixed(0)},${first.tilt.toFixed(0)},${first.heading.toFixed(0)}`;
  console.log(`trailer: opening ${url}`);
  await page.goto(url);
  await page.waitForFunction(() => (window as unknown as TrailerWindow).__ktmReady === true, null, { timeout: 600_000 });
  const sunset = await page.evaluate(() => (window as unknown as TrailerWindow).__ktm!.clock.sunTimes().sunset);
  console.log(`trailer: ready; sunset ${Math.floor(sunset)}:${String(Math.round((sunset % 1) * 60)).padStart(2, '0')}`);

  if (a.prewarm) {
    // Stand at each key and at the points between, so the tiles of the whole path are in the HTTP cache.
    for (let t = a.from; t <= a.to; t += 2) {
      await place(page, viewAt(t), clockAt(t, sunset), 1 / 60);
      await settle(page, viewAt(t), clockAt(t, sunset));
    }
    console.log('trailer: path visited once');
  }

  const times = frameTimes(a);
  const started = Date.now();
  let waited = 0;
  for (const [n, t] of times.entries()) {
    const v = viewAt(t), hour = clockAt(t, sunset);
    await place(page, v, hour, n === 0 ? 1 / a.fps : (times[n]! - times[n - 1]!));
    waited += await settle(page, v, hour);
    await page.screenshot({ path: join(framesDir, `${String(n).padStart(5, '0')}.png`) });
    if (n % 30 === 0) console.log(`trailer: frame ${n + 1}/${times.length} (t = ${t.toFixed(1)} s, ${[...KEYS].reverse().find((k) => k.t <= t)!.what})`);
  }
  await browser.close();
  console.log(`trailer: ${times.length} frames in ${((Date.now() - started) / 1000).toFixed(0)} s (${(waited / 1000).toFixed(0)} s waiting on tiles) -> ${framesDir}`);
  if (errors.length) console.log(`trailer: page errors:\n  ${errors.join('\n  ')}`);

  const video = join(out, 'trailer.mp4');
  const args = ffmpegArgs(framesDir, a.fps / a.every, video);
  const ffmpeg = Bun.which('ffmpeg');
  if (!a.video || !ffmpeg) {
    console.log(`trailer: join the frames with\n  ffmpeg ${args.join(' ')}`);
    return;
  }
  const p = Bun.spawnSync([ffmpeg, ...args], { stdout: 'inherit', stderr: 'inherit' });
  if (p.exitCode !== 0) throw new Error(`ffmpeg exited with ${p.exitCode}`);
  console.log(`trailer: ${video}`);
}

await main();
