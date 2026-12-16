/**
 * `bun run pipeline check`: the mechanical review of curated tiles (`tilekit/check.ts`). Prints one line for each
 * finding and exits 1 when a tile has an error. `--json` prints the findings for scripts; `--summary` adds a
 * Markdown report to a file (the job summary in CI); `--all-changed` takes the tiles from a git diff.
 */
import { appendFileSync, existsSync } from 'node:fs';
import { neighbors, parseTileId } from '@ktm/geo';
import { PATHS } from '../paths.ts';
import { shOut } from '../sh.ts';
import { checkTile, formatResult, type CheckResult } from '../tilekit/check.ts';
import { loadCheckInput } from '../tilekit/load.ts';
import { fetchFeatures } from './fetch-inputs.ts';
import { requireBaseUrl } from './manifest.ts';

const USAGE = 'usage: bun run pipeline check [<tile> ...] [--all-changed <base commit>] [--fetch-neighbours] [--json] [--summary <file>]';

/** The arguments of one run. */
export interface CheckArgs {
  tiles: string[];
  /** Check every tile folder that differs from this commit. */
  base?: string;
  /** Print the findings as JSON, not as text. */
  json: boolean;
  /** Append a Markdown report to this file. */
  summary?: string;
  /** Download the features of neighbour tiles that are not on disk (needs WORLD_BASE_URL). */
  fetchNeighbours: boolean;
}

/** Read the command line; throws the usage on an option it does not know or a run with no tile. */
export function parseArgs(args: readonly string[]): CheckArgs {
  const out: CheckArgs = { tiles: [], json: false, fetchNeighbours: false };
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    if (a === '--json') out.json = true;
    else if (a === '--fetch-neighbours') out.fetchNeighbours = true;
    else if (a === '--all-changed' && args[k + 1]) out.base = args[++k]!;
    else if (a === '--summary' && args[k + 1]) out.summary = args[++k]!;
    else if (a.startsWith('--')) throw new Error(USAGE);
    else { parseTileId(a); out.tiles.push(a); }
  }
  if (!out.tiles.length && !out.base) throw new Error(USAGE);
  return out;
}

/** The tile ids of a list of changed paths: every `world/tiles/<id>/` folder, once, sorted. */
export function changedTiles(files: readonly string[]): string[] {
  const ids = files.map((f) => /^world\/tiles\/(x\d{2}_y\d{2})\//.exec(f)?.[1]).filter((id): id is string => id !== undefined);
  return [...new Set(ids)].sort();
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The text report: the lines of every tile, then one total line. */
export function checkReport(results: readonly CheckResult[]): string[] {
  const lines = results.flatMap((r) => formatResult(r));
  const errors = results.reduce((n, r) => n + r.errors, 0);
  const warnings = results.reduce((n, r) => n + r.warnings, 0);
  lines.push(`check: ${plural(results.length, 'tile')}, ${results.filter((r) => r.errors).length} failed, ${plural(errors, 'error')}, ${plural(warnings, 'warning')}`);
  return lines;
}

/** The report for scripts: `{ ok, tiles: [{ id, errors, warnings, findings }] }`. */
export function jsonReport(results: readonly CheckResult[]): string {
  return JSON.stringify({ ok: results.every((r) => r.errors === 0), tiles: results }, null, 2);
}

/** The report for a job summary: a table of the tiles, then the errors and the warnings of each. */
export function markdownReport(results: readonly CheckResult[]): string {
  const out = ['## Tile check', '', '| Tile | Errors | Warnings |', '|---|---|---|'];
  for (const r of results) out.push(`| ${r.id} | ${r.errors} | ${r.warnings} |`);
  for (const r of results) {
    const shown = r.findings.filter((f) => f.level !== 'info');
    if (!shown.length) continue;
    out.push('', `### ${r.id}`, '');
    for (const f of shown) out.push(`- ${f.level === 'error' ? 'ERR' : 'WARN'} \`${f.rule}\`: ${f.message.replace(/\|/g, '\\|')}`);
  }
  return `${out.join('\n')}\n`;
}

export async function run(args: string[]): Promise<void> {
  const a = parseArgs(args);
  const tiles = [...a.tiles];
  if (a.base) {
    const changed = changedTiles(shOut(['git', 'diff', '--name-only', a.base, '--', 'world/tiles/']).split('\n'));
    // A tile whose folder the change deletes has nothing to check.
    for (const id of changed) if (!tiles.includes(id) && existsSync(`${PATHS.world}/tiles/${id}`)) tiles.push(id);
  }
  if (a.fetchNeighbours) {
    const baseUrl = requireBaseUrl(process.env.WORLD_BASE_URL);
    for (const id of new Set(tiles.flatMap((t) => [t, ...neighbors(t)]))) await fetchFeatures(id, baseUrl);
  }
  const results = tiles.map((id) => checkTile(loadCheckInput(id)));
  if (a.json) console.log(jsonReport(results));
  else for (const line of checkReport(results)) console.log(line);
  if (a.summary) appendFileSync(a.summary, markdownReport(results));
  if (results.some((r) => r.errors)) process.exit(1);
}
