/**
 * Print the results of the last smoke run (`dist/smoke/*.json`, written by `smoke/release.spec.ts`) as the Markdown
 * table that `docs/perf.md` carries. Usage: `bun apps/game/smoke/report.ts [dir]`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { reportTable, type SmokeResult } from './frame.ts';

const dir = process.argv[2] ?? join(import.meta.dir, '../../../dist/smoke');
const results = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as SmokeResult);
if (!results.length) { console.error(`no results in ${dir}: run \`bun run smoke\` first`); process.exit(1); }
console.log(reportTable(results));
