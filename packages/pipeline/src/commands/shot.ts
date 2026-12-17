/**
 * `bun run pipeline shot <tile>`: an overhead frame in Explore and a street frame in Walk.
 * `--walk x,z` adds a Walk frame at a specific tile-local point.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { TILE_SIZE_M, tileOrigin } from '@ktm/geo';
import { TileMeta } from '@ktm/schema';
import { PATHS } from '../paths.ts';
import { optionValue, tileArgument } from '../tilekit/args.ts';

const USAGE = 'usage: bun run pipeline shot <tile> [--views iso,street] [--walk <x>,<z>] [--base http://localhost:5173] [--t 15:30] [--timeout <seconds>] [--gl swiftshader|metal|...]\n'
  + '  --walk     tile-local metres: adds the frame <tile>-walk.png in walk mode at that point\n'
  + '  --timeout  the longest wait for the tile and for each capture, default 600\n'
  + '  --gl       the ANGLE backend of the browser, default swiftshader (software)';

/** The arguments of one run. */
export interface ShotArgs {
  /** The tile to load and the local frame of the walk point. */
  id: string;
  /** Views to capture before the optional frame at a chosen walk point. */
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
export interface Frame {
  /** The suffix of the image file. */
  name: string;
  /** Camera parameters for the game URL. */
  query: string;
}

/** Read the command line; throws the usage on an option it does not know or a value it cannot use. */
export function parseArgs(args: readonly string[]): ShotArgs {
  const out: ShotArgs = { id: '', views: ['iso', 'street'], base: 'http://localhost:5173', clock: '15:30', timeoutMs: 600_000, gl: 'swiftshader' };
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    if (!a.startsWith('--')) {
      if (out.id) throw new Error(USAGE);
      out.id = tileArgument(a);
      continue;
    }
    const value = optionValue(args[++k], USAGE);
    if (a === '--views') {
      out.views = value.split(',');
      if (out.views.some((v) => v !== 'iso' && v !== 'street')) throw new Error(USAGE);
    } else if (a === '--base') {
      if (!URL.canParse(value) || !/^https?:\/\/[^?#]+$/.test(value)) throw new Error(USAGE);
      out.base = value.replace(/\/+$/, '');
    } else if (a === '--t' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) out.clock = value;
    else if (a === '--gl') out.gl = value;
    else if (a === '--timeout') {
      out.timeoutMs = Math.round(Number(value) * 1000);
      if (!Number.isFinite(out.timeoutMs) || out.timeoutMs <= 0) throw new Error(USAGE);
    } else if (a === '--walk') {
      const parts = value.split(',');
      const [x, z] = parts.map(Number);
      const inside = (v: number | undefined): v is number => v !== undefined && v >= 0 && v < TILE_SIZE_M;
      if (parts.length !== 2 || parts.some((v) => !v.trim()) || !inside(x) || !inside(z)) throw new Error(USAGE);
      out.walk = { x, z };
    } else throw new Error(USAGE);
  }
  if (!out.id) throw new Error(USAGE);
  return out;
}

/** Leave the street spawn to the game: it selects the nearest street node and faces along the road. */
export function frames(a: ShotArgs): Frame[] {
  const out: Frame[] = a.views.map((name) => ({ name, query: name === 'iso' ? 'mode=explore' : 'mode=walk' }));
  if (a.walk) {
    const o = tileOrigin(a.id);
    // Rounding world metres can move the camera to the other side of the tile boundary.
    out.push({ name: 'walk', query: `mode=walk&x=${o.x + a.walk.x}&z=${o.z + a.walk.z}` });
  }
  return out;
}

/** Capture mode hides the interface. Keep live weather and aircraft out of the review frames. */
export function frameUrl(a: ShotArgs, frame: Frame): string {
  const url = `${a.base}/?tile=${a.id}&${frame.query}&t=${a.clock}&freeze=1&capture=1&weather=clear&air=0`;
  if (frame.name !== 'iso') return url;
  // At 1,200 m and 54 degrees the near edge fits the frame and the centre tile stays at full detail.
  const o = tileOrigin(a.id);
  return `${url}#${o.x + TILE_SIZE_M / 2},${o.z + TILE_SIZE_M / 2},1200,54,0`;
}

/** The part of a loaded tile that identifies the build and its detail level. */
interface FrameTile {
  /** Only level zero includes the whole tile. */
  lod: number;
  /** A temporary block model cannot stand in for the full tile. */
  preview?: boolean;
  /** The metadata the game read with this tile. */
  meta: Pick<TileMeta, 'id' | 'inputsHash'>;
}

/**
 * Run in the page. A tile can fail to load without a game error, so readiness alone is not evidence.
 * Use the fixed clock of the review frames to let the buildings rise even on a slow renderer.
 */
export function renderFrame({ id, name, inputsHash }: { id: string; name: string; inputsHash?: string }): boolean {
  const message = document.getElementById('hud')?.textContent;
  if (message?.startsWith('error:')) throw new Error(message);
  const hook = window.__papercraft;
  if (!window.__ktmReady || !hook?.ready) return false;
  hook.restart();
  hook.step(3.2);
  const expected = name === 'iso' ? 'explore' : 'walk';
  const camera = window.__ktmDebug?.cameraMode;
  if (camera !== expected) throw new Error(`${id}-${name}: expected camera ${expected}, got ${camera}`);
  const game = window.__ktm as { streamer: { loaded(): ReadonlyMap<string, FrameTile> } };
  const tile = game?.streamer.loaded().get(id);
  if (tile?.lod !== 0 || tile.preview || tile.meta.id !== id) throw new Error(`${id}-${name}: full tile not loaded`);
  if (inputsHash && tile.meta.inputsHash !== inputsHash) throw new Error(`${id}-${name}: not the local build`);
  // Road names live outside #hud. Keep the signs printed on the buildings.
  const roadNames = document.getElementById('road-names');
  if (roadNames) roadNames.hidden = true;
  const overlays = document.querySelectorAll('#hud, #paper-ui, #minimap, #layers-btn, #road-names, [role="dialog"][data-open="true"]');
  if ([...overlays].some((el) => el.checkVisibility())) throw new Error(`${id}-${name}: visible overlay`);
  return true;
}

/** Save review frames only when the game starts and the requested view is ready. */
export async function run(args: string[]): Promise<void> {
  const a = parseArgs(args);
  // CI builds into dist. A separate game server supplied with --base can have its own world.
  const meta = `${PATHS.tiles}/${a.id}/meta.json`;
  const inputsHash = existsSync(meta) ? TileMeta.parse(JSON.parse(readFileSync(meta, 'utf8'))).inputsHash : undefined;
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
      await page.waitForFunction(renderFrame, { id: a.id, name: frame.name, inputsHash }, { timeout: a.timeoutMs });
      if (errors.length) throw errors[0];
      const path = `${PATHS.shots}/${a.id}-${frame.name}.png`;
      await page.screenshot({ path, timeout: a.timeoutMs });
      console.log(`shot: dist/shots/${a.id}-${frame.name}.png (${Math.round((Date.now() - started) / 1000)} s)`);
    }
  } finally {
    await browser.close();
  }
}
