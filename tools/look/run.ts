/**
 * The look gate: `bun run look`.
 *
 * Builds the game, serves the build, captures the spec's QA frames on the fixed clock (restart(); step(T) through the
 * capture hook) with the vendored kit script, measures each with the profile's gates, compares each with the stored
 * reference of this platform (tools/look/diff.ts, tools/look/reference/<platform>/) and writes frames/*.png,
 * frames/diff/*.png (reference | frame | change), frames/reference/<platform>/*.png (this run's frames at reference
 * size), frames/report.txt (summary + every measure table) and frames/summary.md (the PR comment).
 * Exits 1 when a frame FAILS (a hard metric outside its range, a failed capture, a diff over its limit); WARNs pass.
 *
 *   bun run look                     build, capture, measure, compare
 *   bun run look -- --skip-build     reuse apps/game/dist
 *   bun run look -- --only NAME,...  some frames (names in tools/look/frames.ts)
 *   bun run look -- --update         store this run's frames as the references of this platform
 *   bun run look -- --setup          install the browser the capture uses, then exit
 *
 * Environment: WORLD_BASE_URL (default: docs/contracts.md section 10), LOOK_BREAK=exposure (a test flag that blows the
 * exposure out, to show the gate fails), LOOK_CHROME_ARGS (extra browser flags; software GL is set when CI is),
 * LOOK_PAPER=1 (a pull request with the `paper` label: a diff over its limit warns instead of failing),
 * LOOK_REF_PLATFORM (the reference folder; default from the OS and the GL flags, `linux-swiftshader` in CI).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BREAKS, FRAMES, SIZE, groupByPage, shotArg, withQuery } from './frames.ts';
import { compareWithReference, encodePng, platformKey, readPng } from './diff.ts';
import { diffTable, missing, overall, summaryTable, valuesTable, verdict, type Check, type KnownGaps, type Row, type Verdict } from './gates.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const KNOWN = JSON.parse(readFileSync(join(HERE, 'known.json'), 'utf8')) as Record<string, KnownGaps>;
const ROOT = resolve(HERE, '../..');
const DIST = join(ROOT, 'apps/game/dist');
/** The world's manifest the frames are captured with: a publish changes the live one, and must not change a gate frame. `LOOK_WORLD_MANIFEST=` (empty) takes the live one. */
const WORLD_MANIFEST = process.env.LOOK_WORLD_MANIFEST ?? join(ROOT, 'tools/world-pin/manifest.json');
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
if (brk && flag('--update')) { console.error('look: --update with LOOK_BREAK would store a broken look'); process.exit(1); }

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
  ], { LOOK_CHROME_ARGS: chromeArgs, LOOK_SCREENSHOT_TIMEOUT_MS: chromeArgs ? '180000' : '', LOOK_WORLD_MANIFEST: WORLD_MANIFEST });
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

// Each saved frame against the stored reference of this platform.
const platform = process.env.LOOK_REF_PLATFORM?.trim() || platformKey(process.platform, chromeArgs);
const REFS = join(HERE, 'reference', platform);
const update = flag('--update');
const accept = process.env.LOOK_PAPER === '1';
mkdirSync(join(OUT, 'diff'), { recursive: true });
mkdirSync(join(OUT, 'reference', platform), { recursive: true });
if (update) mkdirSync(REFS, { recursive: true });
for (const row of rows) {
  const png = join(OUT, `${row.name}.png`), refPath = join(REFS, `${row.name}.png`);
  if (!existsSync(png) || row.verdict.fail.some((f) => f.startsWith('capture') || f === 'frame is black')) continue;
  const c = compareWithReference(readPng(png), existsSync(refPath) ? readPng(refPath) : undefined, { accept });
  const small = encodePng(c.small);
  writeFileSync(join(OUT, 'reference', platform, `${row.name}.png`), small);
  if (c.picture) writeFileSync(join(OUT, 'diff', `${row.name}.png`), encodePng(c.picture));
  if (update) { writeFileSync(refPath, small); row.diff = { ...c.cell, result: 'PASS', note: `reference stored (was: ${c.cell.result} ${c.cell.note})` }; continue; }
  row.diff = c.cell;
  if (process.env.GITHUB_ACTIONS && c.cell.result !== 'PASS') console.log(`::${c.cell.result === 'FAIL' ? 'error' : 'warning'} title=look ${row.name}::${c.cell.note}`);
}
const refreshHint = rows.some((r) => r.diff && r.diff.result !== 'PASS')
  ? process.env.GITHUB_RUN_ID
    ? `To accept these frames as the new references: \`bun run look:refs -- --run ${process.env.GITHUB_RUN_ID}\`, then commit \`tools/look/reference/${platform}/\` (docs/runbooks/look.md, Frame diff).`
    : `To accept these frames as the references of ${platform}: \`bun run look -- --skip-build --update\` (docs/runbooks/look.md, Frame diff).`
  : '';

const result = overall(rows);
const head = `look gate: ${result}${brk ? ` (LOOK_BREAK=${brk})` : ''}, ${rows.length} frame(s) at ${SIZE}, profiles storybook/dusk/night\nhard metrics (a WARN here fails): lumaP5, lumaP50, lumaP95, clipPct, satMean, greenPct, shadowWarmth, highlightWarmth\n`;
const diffs = `${diffTable(rows, platform)}${refreshHint ? `\n\n${refreshHint}` : ''}`;
const report = [head, summaryTable(rows), '', valuesTable(rows), '', diffs, '', ...tables.map((t) => `${t}\n`)].join('\n');
writeFileSync(join(OUT, 'report.txt'), report);
writeFileSync(join(OUT, 'summary.md'), `**look gate: ${result}**${brk ? ` (LOOK_BREAK=${brk}, expected to fail)` : ''}${accept ? ' (paper label: a frame diff warns)' : ''}, ${rows.length} frames at ${SIZE}\n\n${summaryTable(rows)}\n\n**Frame diff** (pictures in the \`look-diff\` artifact: reference, frame, change in red)\n\n${diffs}\n\n<details><summary>key numbers</summary>\n\n${valuesTable(rows)}\n\n</details>\n`);
console.log(`\n${head}\n${summaryTable(rows)}\n\n${diffs}\n\nframes and report: ${OUT}`);
process.exit(result === 'FAIL' ? 1 : 0);
