/**
 * The look gate: `bun run look`.
 *
 * Builds the game, serves the build, captures the spec's QA frames on the fixed clock (restart(); step(T) through the
 * capture hook) with the vendored kit script, measures each with the profile's gates and writes
 * frames/*.png, frames/report.txt (summary + every measure table) and frames/summary.md (the PR comment).
 * Exits 1 when a frame FAILS (a hard metric outside its range, a failed capture); WARNs pass.
 *
 *   bun run look                     build, capture, measure
 *   bun run look -- --skip-build     reuse apps/game/dist
 *   bun run look -- --only NAME,...  some frames (names in tools/look/frames.ts)
 *   bun run look -- --setup          install the browser the capture uses, then exit
 *
 * Environment: WORLD_BASE_URL (default: docs/contracts.md section 10), LOOK_BREAK=exposure (a test flag that blows the
 * exposure out, to show the gate fails), LOOK_CHROME_ARGS (extra browser flags; software GL is set when CI is),
 * LOOK_BASELINE (a folder with the frames of `main`: each frame is compared with it, tools/look/diff.ts; a frame past its
 * limit FAILS), LOOK_ACCEPT=1 (the pull request has the `paper` label: a changed frame WARNs instead).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BREAKS, FRAMES, SIZE, groupByPage, shotArg, withQuery } from './frames.ts';
import { missing, overall, summaryTable, valuesTable, verdict, type Check, type KnownGaps, type Row, type Verdict } from './gates.ts';
import { compareFrames, diffTable, type Comparison } from './diff.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const KNOWN = JSON.parse(readFileSync(join(HERE, 'known.json'), 'utf8')) as Record<string, KnownGaps>;
const ROOT = resolve(HERE, '../..');
const DIST = join(ROOT, 'apps/game/dist');
const OUT = join(ROOT, 'frames');
const PINS = JSON.parse(readFileSync(join(HERE, 'pins.json'), 'utf8')) as { playwright: string; numpy: string; pillow: string };
const SOFTWARE_GL = '--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist';

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(n);
const opt = (n: string) => { const k = argv.indexOf(n); return k >= 0 ? argv[k + 1] : undefined; };

function uv(deps: string[], args: string[], env: Record<string, string> = {}, capture = false) {
  const withs = deps.flatMap((d) => ['--with', d]);
  return spawnSync('uv', ['run', ...withs, ...args], { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'], maxBuffer: 64 << 20 });
}

const PLAYWRIGHT = `playwright==${PINS.playwright}`;
const NUMPY = `numpy==${PINS.numpy}`, PILLOW = `pillow==${PINS.pillow}`;

function worldBase(): string {
  const fromEnv = process.env.WORLD_BASE_URL?.trim();
  if (fromEnv) return fromEnv;
  const m = /WORLD_BASE_URL=(https?:\/\/[^\s`]+)/.exec(readFileSync(join(ROOT, 'docs/contracts.md'), 'utf8'));
  if (!m) throw new Error('look: set WORLD_BASE_URL (docs/contracts.md section 10 has none)');
  return m[1]!;
}

if (flag('--setup')) {
  const args = ['python', '-m', 'playwright', 'install', ...(process.env.CI ? ['--with-deps'] : []), 'chromium'];
  process.exit(uv([PLAYWRIGHT], args).status ?? 1);
}

if (!flag('--skip-build')) {
  console.log(`look: building the app (world ${worldBase()})`);
  const b = spawnSync('bun', ['run', 'build:app'], { cwd: ROOT, env: { ...process.env, VITE_WORLD_BASE_URL: worldBase() }, stdio: ['ignore', 'inherit', 'inherit'] });
  if (b.status !== 0) { console.error('look: the build failed'); process.exit(1); }
}
if (!existsSync(join(DIST, 'index.html'))) { console.error(`look: ${DIST}/index.html is missing (run without --skip-build)`); process.exit(1); }

const only = opt('--only')?.split(',').filter(Boolean);
const frames = only ? FRAMES.filter((f) => only.includes(f.name)) : FRAMES;
if (!frames.length) { console.error(`look: no frame matches --only ${only?.join(',')}`); process.exit(1); }

const brk = process.env.LOOK_BREAK;
if (brk && !BREAKS[brk]) { console.error(`look: LOOK_BREAK=${brk}: known breaks are ${Object.keys(BREAKS).join(', ')}`); process.exit(1); }
if (brk) console.log(`look: LOOK_BREAK=${brk} (${BREAKS[brk]}): the gate is expected to FAIL`);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const chromeArgs = process.env.LOOK_CHROME_ARGS ?? (process.env.CI ? SOFTWARE_GL : '');
const captureFailed = new Map<string, string>();
for (const g of groupByPage(frames)) {
  const names = g.frames.map((f) => f.name).join(', ');
  console.log(`look: capturing ${names}`);
  const r = uv([PLAYWRIGHT, NUMPY, PILLOW], [
    'python', join(HERE, 'capture_wrap.py'), DIST, ...g.frames.map(shotArg),
    '--page', withQuery(g.page, brk ? BREAKS[brk]! : ''), '--size', SIZE, '--out', OUT,
  ], { LOOK_CHROME_ARGS: chromeArgs, LOOK_SCREENSHOT_TIMEOUT_MS: chromeArgs ? '180000' : '' });
  if (r.status !== 0) for (const f of g.frames) captureFailed.set(f.name, `capture exited ${r.status}`);
}

const rows: Row[] = [];
const tables: string[] = [];
for (const f of frames) {
  const png = join(OUT, `${f.name}.png`);
  const row: Row = { name: f.name, profile: f.profile, what: f.what, verdict: undefined as unknown as Verdict };
  rows.push(row);
  if (!existsSync(png)) { row.verdict = missing(captureFailed.get(f.name) ?? 'no frame saved'); tables.push(`== ${f.name}: no frame (${row.verdict.fail[0]})`); continue; }
  const jsonPath = join(OUT, `${f.name}.measure.json`);
  const kit = join(HERE, 'kit/measure.py');
  const text = uv([NUMPY, PILLOW], ['python', kit, png, '--profile', f.profile], {}, true);
  const js = uv([NUMPY, PILLOW], ['python', kit, png, '--profile', f.profile, '--json', jsonPath], {}, true);
  tables.push(`${text.stdout}${text.stderr}`.trimEnd());
  if (js.status !== 0 || !existsSync(jsonPath)) { row.verdict = missing('measure.py failed'); continue; }
  const res = (JSON.parse(readFileSync(jsonPath, 'utf8')) as { results: { checks: Check[]; metrics: Record<string, number | string | null> }[] }).results[0]!;
  rmSync(jsonPath);
  row.values = res.metrics;
  row.verdict = verdict(res.checks, { known: KNOWN[f.name], diagnostic: f.diagnostic });
  const blank = typeof res.metrics.lumaMean === 'number' && res.metrics.lumaMean < 0.02;
  if (blank) row.verdict = missing('frame is black');
  if (captureFailed.has(f.name)) row.verdict = { ...row.verdict, result: 'FAIL', fail: [...row.verdict.fail, captureFailed.get(f.name)!] };
}

// Each frame against the same frame of main (the baseline the CI job downloads); without one, a warning, never a silent pass.
const accept = process.env.LOOK_ACCEPT === '1';
const baselineDir = process.env.LOOK_BASELINE?.trim() || opt('--baseline');
const cmp: Comparison = baselineDir ? compareFrames(OUT, baselineDir, frames.map((f) => f.name), { accept, limits: Object.fromEntries(frames.filter((f) => f.diffLimit).map((f) => [f.name, f.diffLimit!])) }) : { baseline: false, rows: [], result: 'WARN' };
if (!cmp.baseline) console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}look: no baseline: the frames are not compared with main${baselineDir ? ` (${baselineDir} has no frames)` : ''}`);
const measured = overall(rows);
const result = measured === 'FAIL' || cmp.result === 'FAIL' ? 'FAIL' : measured === 'WARN' || cmp.result === 'WARN' ? 'WARN' : 'PASS';
const cmpHead = !cmp.baseline ? 'no baseline' : cmp.result === 'FAIL' ? 'FAIL: a frame changed past its limit (add the `paper` label to accept the new frames)' : cmp.rows.some((r) => r.status === 'accepted') ? 'changed, accepted with the `paper` label' : cmp.result === 'PASS' ? 'no frame changed past its limit' : 'see the table';
const head = `look gate: ${result}${brk ? ` (LOOK_BREAK=${brk})` : ''}, ${rows.length} frame(s) at ${SIZE}, profiles storybook/dusk/night\nhard metrics (a WARN here fails): lumaP5, lumaP50, lumaP95, clipPct, satMean, greenPct, shadowWarmth, highlightWarmth\ncompared with main: ${cmpHead}\n`;
const report = [head, summaryTable(rows), '', diffTable(cmp), '', valuesTable(rows), '', ...tables.map((t) => `${t}\n`)].join('\n');
writeFileSync(join(OUT, 'report.txt'), report);
writeFileSync(join(OUT, 'summary.md'), `**look gate: ${result}**${brk ? ` (LOOK_BREAK=${brk}, expected to fail)` : ''}, ${rows.length} frames at ${SIZE}\n\n${summaryTable(rows)}\n\n**Compared with main: ${cmpHead}**\n\n${diffTable(cmp)}\n\n<details><summary>key numbers</summary>\n\n${valuesTable(rows)}\n\n</details>\n`);
console.log(`\n${head}\n${summaryTable(rows)}\n\n${diffTable(cmp)}\n\nframes and report: ${OUT}`);
process.exit(result === 'FAIL' ? 1 : 0);
