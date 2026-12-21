/**
 * `bun run pipeline tile-pr <tile>`: the body of the pull request of a curated tile, with the sections that
 * CONTINUE.md section 4 asks for. The counts and the evidence come from the tile files, the mechanical check and
 * `validate`; the curator completes the reason in `## Why`. The body goes to stdout and to `dist/tiles/<tile>/pr-body.md`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { parseTileId } from '@ktm/geo';
import { Overrides, PropsFile } from '@ktm/schema';
import { PATHS } from '../paths.ts';
import { checkTile, formatResult, type CheckInput, type CheckResult } from '../tilekit/check.ts';
import { loadCheckInput } from '../tilekit/load.ts';
import { parseTileNotes } from '../tilekit/notes.ts';
import { validateTile } from '../validate/validate.ts';
import { neighborNav } from './validate.ts';

const USAGE = 'usage: bun run pipeline tile-pr <tile> [--issue <number>]';

/** The arguments of one run. */
export interface TilePrArgs {
  id: string;
  /** The backlog issue the pull request is part of. */
  issue: number;
}

/** Read the command line; throws the usage unless it names one tile. */
export function parseArgs(args: readonly string[]): TilePrArgs {
  const out: TilePrArgs = { id: '', issue: 208 };
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    if (a === '--issue' && Number(args[k + 1]) > 0) out.issue = Number(args[++k]);
    else if (a.startsWith('--') || out.id) throw new Error(USAGE);
    else { parseTileId(a); out.id = a; }
  }
  if (!out.id) throw new Error(USAGE);
  return out;
}

/** What the body is written from. */
export interface PrBodyInput {
  /** The tile files and features, as the check read them. */
  input: CheckInput;
  result: CheckResult;
  /** The output of `pipeline check`, line by line. */
  checkLines: string[];
  /** The output of `pipeline validate`, line by line. */
  validateLines: string[];
  issue: number;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The pull request body of a tile. */
export function prBody({ input, result, checkLines, validateLines, issue }: PrBodyInput): string {
  const id = input.id;
  const notes = parseTileNotes(input.notesText ?? '', id);
  const overrides = Overrides.safeParse(JSON.parse(input.overridesText ?? '{}'));
  const o = overrides.success ? overrides.data : Overrides.parse({});
  const buildings = Object.values(o.buildings);
  const props = PropsFile.safeParse(JSON.parse(input.propsText ?? '{"props":[]}'));
  const byType = new Map<string, number>();
  for (const p of props.success ? props.data.props : []) byType.set(p.type, (byType.get(p.type) ?? 0) + 1);
  const removals = result.findings.filter((f) => f.rule === 'overrides.remove').map((f) => `  - ${f.message}`);
  const overridesLine = [
    `zone \`${o.zone ?? input.defaultZone}\`${o.zone ? '' : ' (the default)'}`,
    ...(o.defaultLevels ? [`${o.defaultLevels} default storeys`] : []),
    plural(buildings.filter((b) => b.style).length, 'building with a style', 'buildings with a style'),
    plural(buildings.filter((b) => b.remove).length, 'removal'),
    ...(Object.keys(o.roads).length ? [plural(Object.keys(o.roads).length, 'road override')] : []),
  ].join(', ');
  return [
    '## Why',
    '',
    `Tile ${id} (${notes.name ?? 'no name in tile.md'}) had only the pipeline defaults. <Say in one sentence what was wrong or missing in the default tile.> Part of #${issue}.`,
    '',
    '## What',
    '',
    `Three files under \`world/tiles/${id}/\`, nothing else:`,
    '',
    `- \`overrides.json\`: ${overridesLine}.`,
    ...removals,
    `- \`props.extra.json\`: ${[...byType].map(([type, n]) => `${n} ${type}`).join(', ') || 'no props'}.`,
    `- \`tile.md\`: ${plural(notes.facts.length, 'fact')}, ${plural(notes.pois.length, 'POI')}, ${plural(notes.hooks.length, 'mission hook')}.`,
    '',
    '## How to Review',
    '',
    `1. The files changed are only under \`world/tiles/${id}/\`.`,
    `2. Run \`bun run pipeline check ${id}\`. Read each warning.`,
    `3. Open the two frames in this pull request: \`${id}-iso.png\` and \`${id}-walk.png\`.`,
    '4. Read each fact in `tile.md` against the map. `docs/runbooks/dot-review.md` section 8 lists the fact rules.',
    '',
    '## Test Evidence',
    '',
    '```',
    `$ bun run pipeline check ${id}`,
    ...checkLines,
    `$ bun run pipeline validate ${id}`,
    ...validateLines,
    '```',
    '',
    'Human author: Anubhav Sigdel (anu@getlora.com)',
    '',
  ].join('\n');
}

export async function run(args: string[]): Promise<void> {
  const a = parseArgs(args);
  const input = loadCheckInput(a.id);
  const result = checkTile(input);
  const dir = `${PATHS.tiles}/${a.id}`;
  let validateLines = [`not built: run bun run pipeline build ${a.id}`];
  if (existsSync(`${dir}/meta.json`)) {
    const v = await validateTile(dir, { neighborNav });
    validateLines = [...v.warnings.map((w) => `WARN ${a.id} ${w}`), ...(v.ok ? [`OK ${a.id}`] : v.errors.map((e) => `ERR ${a.id} ${e}`))];
  }
  const body = prBody({ input, result, checkLines: formatResult(result), validateLines, issue: a.issue });
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/pr-body.md`, body);
  console.log(body);
  if (result.errors) { console.error(`tile-pr: the check has ${result.errors} error(s); fix them before the pull request`); process.exit(1); }
}
