/**
 * The release smoke check in three browsers (`bun run smoke`; the test is `smoke/release.spec.ts`).
 *
 * - `KTM_SMOKE_BASE=https://...` checks a deployed app; without it, the config serves this checkout with Vite on
 *   `KTM_SMOKE_PORT` (default 5186), reading the world from `VITE_WORLD_BASE_URL` (default the public world host).
 * - `--project chromium` (or webkit, firefox) runs one browser. Install the browsers once:
 *   `bunx playwright install chromium webkit firefox`.
 */
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const PORT = Number(process.env.KTM_SMOKE_PORT ?? 5186);
const WORLD = process.env.VITE_WORLD_BASE_URL ?? 'https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/';
const base = process.env.KTM_SMOKE_BASE ?? `http://localhost:${PORT}`;
const viewport = { width: 1280, height: 720 };

export default defineConfig({
  testDir: './smoke',
  testMatch: '**/*.spec.ts',
  outputDir: `${repo}dist/smoke-results`,
  timeout: 600_000, // two long waits: ready, then the landmarks
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: { baseURL: base },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport, launchOptions: { args: ['--ignore-gpu-blocklist'] } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
  ],
  webServer: process.env.KTM_SMOKE_BASE ? undefined : {
    command: `bun --cwd ${repo}apps/game vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { VITE_WORLD_BASE_URL: WORLD },
  },
});
