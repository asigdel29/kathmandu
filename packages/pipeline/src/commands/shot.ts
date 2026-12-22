/**
 * `bun run pipeline shot <tile>`: review frames of a tile from a running game server. One frame for each view, and with
 * `--walk x,z` a walk-mode frame at that tile-local point (`view=street` equals `iso`, so the street-level frame needs a
 * walk point). The first-run Controls card is closed before each capture, and the wait for the tile has a long,
 * configurable limit, because a loaded machine or a software renderer needs minutes.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { TILE_SIZE_M, parseTileId, tileOrigin } from '@ktm/geo';
import { PATHS } from '../paths.ts';

const USAGE = 'usage: bun run pipeline shot <tile> [--views iso,street] [--walk <x>,<z>] [--base http://localhost:5173] [--t 15:30] [--timeout <seconds>] [--gl swiftshader|metal|...]\n'
  + '  --walk     tile-local metres: adds the frame <tile>-walk.png in walk mode at that point\n'
  + '  --timeout  the longest wait for the tile and for each capture, default 600\n'
  + '  --gl       the ANGLE backend of the browser, default swiftshader (software)';

/** The arguments of one run. */
export interface ShotArgs {
  id: string;
  views: string[];
  /** Address of the game server. */
  base: string;
  /** Game clock of the frames, `HH:MM`. */
  clock: string;
  /** The longest wait for the tile to load and for one capture, in milliseconds. */
  timeoutMs: number;
  /** Tile-local point of the walk-mode frame. */
  walk?: { x: number; z: number };
  /** ANGLE backend of the browser. */
  gl: string;
}

/** One frame to capture: its file name part and the page query that shows it. */
export interface Frame { name: string; query: string }

/** Read the command line; throws the usage on an option it does not know or a value it cannot use. */
export function parseArgs(args: readonly string[]): ShotArgs {
  const out: ShotArgs = { id: '', views: ['iso', 'street'], base: 'http://localhost:5173', clock: '15:30', timeoutMs: 600_000, gl: 'swiftshader' };
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    const value = args[k + 1];
    if (a === '--views' && value) { out.views = value.split(',').filter(Boolean); k++; }
    else if (a === '--base' && value) { out.base = value.replace(/\/+$/, ''); k++; }
    else if (a === '--t' && value) { out.clock = value; k++; }
    else if (a === '--gl' && value) { out.gl = value; k++; }
    else if (a === '--timeout' && Number(value) > 0) { out.timeoutMs = Math.round(Number(value) * 1000); k++; }
    else if (a === '--walk' && value) {
      const [x, z] = value.split(',').map(Number);
      const inside = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v >= 0 && v <= TILE_SIZE_M;
      if (value.split(',').length !== 2 || !inside(x) || !inside(z)) throw new Error(USAGE);
      out.walk = { x, z };
      k++;
    }
    else if (a.startsWith('--') || out.id) throw new Error(USAGE);
    else { parseTileId(a); out.id = a; }
  }
  if (!out.id) throw new Error(USAGE);
  return out;
}

/** The frames of a run: one for each view, then the walk frame when a walk point is given. */
export function frames(a: ShotArgs): Frame[] {
  const out: Frame[] = a.views.map((view) => ({ name: view, query: `view=${view}` }));
  if (a.walk) {
    const o = tileOrigin(a.id);
    // The game reads `x` and `z` as world metres.
    out.push({ name: 'walk', query: `mode=walk&x=${Math.round(o.x + a.walk.x)}&z=${Math.round(o.z + a.walk.z)}` });
  }
  return out;
}

/** The page address of one frame. */
export function frameUrl(a: ShotArgs, frame: Frame): string {
  return `${a.base}/?tile=${a.id}&${frame.query}&t=${a.clock}&freeze=1`;
}

/** The Controls card of the game, open or closed (`apps/game/src/ui/Menus.ts`). */
const controlsCard = (open: boolean): string => `[role="dialog"][aria-label="Controls"][data-open="${open}"]`;

/**
 * Close the first-run Controls card when it is up. Escape is pressed only while the card is open, because the same key
 * pauses the game when no card is open.
 */
async function closeControlsCard(page: Page): Promise<void> {
  try {
    await page.locator(controlsCard(true)).waitFor({ state: 'attached', timeout: 60000 });
  } catch {
    return;
  }
  await page.keyboard.press('Escape');
  await page.locator(controlsCard(false)).waitFor({ state: 'attached', timeout: 5000 }).catch(() => undefined);
}

export async function run(args: string[]): Promise<void> {
  const a = parseArgs(args);
  mkdirSync(PATHS.shots, { recursive: true });
  const glArgs = a.gl === 'swiftshader'
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--use-gl=angle', `--use-angle=${a.gl}`, '--ignore-gpu-blocklist'];
  const browser = await chromium.launch({ args: glArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  try {
    for (const frame of frames(a)) {
      const started = Date.now();
      await page.goto(frameUrl(a, frame), { timeout: a.timeoutMs });
      await page.waitForFunction(() => {
        const w = window as unknown as { __ktmReady?: boolean };
        return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
      }, null, { timeout: a.timeoutMs });
      await closeControlsCard(page);
      // The card leaves and the camera settles before the capture.
      await page.waitForTimeout(2500);
      if (errors.length) throw errors[0];
      const path = `${PATHS.shots}/${a.id}-${frame.name}.png`;
      await page.screenshot({ path, timeout: a.timeoutMs });
      console.log(`shot: ${path} (${Math.round((Date.now() - started) / 1000)} s)`);
    }
  } finally {
    await browser.close();
  }
}
