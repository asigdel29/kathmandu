/**
 * `bun run pipeline tile-pr <tile>`: the body of the pull request of a curated tile, with the sections that
 * CONTINUE.md section 4 asks for. The counts and the evidence come from the tile files, the mechanical check and
 * `validate`; the curator completes the reason in `## Why`. The body goes to stdout and to `dist/tiles/<tile>/pr-body.md`.
 */
import { writeFileSync } from 'node:fs';
import { Overrides, PropsFile } from '@ktm/schema';
import { PATHS } from '../paths.ts';
import { optionValue, tileArgument } from '../tilekit/args.ts';
import { checkTile, type CheckInput, type CheckResult } from '../tilekit/check.ts';
import { currentBuild, loadCheckInput } from '../tilekit/load.ts';
import { parseTileNotes } from '../tilekit/notes.ts';
import { checkReport } from './check.ts';
import { validateTiles } from './validate.ts';

const USAGE = 'usage: bun run pipeline tile-pr <tile> [--issue <number>]';

/** The arguments of one run. */
export interface TilePrArgs {
  /** The content tile to document. */
  id: string;
  /** The backlog issue the pull request is part of. */
  issue: number;
}

/** Read the command line; throws the usage unless it names one tile. */
export function parseArgs(args: readonly string[]): TilePrArgs {
  const out: TilePrArgs = { id: '', issue: 208 };
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    if (a === '--issue') {
      const value = optionValue(args[++k], USAGE);
      if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error(USAGE);
      out.issue = Number(value);
    } else if (a.startsWith('--') || out.id) throw new Error(USAGE);
    else out.id = tileArgument(a);
  }
  if (!out.id) throw new Error(USAGE);
  return out;
}

/** What the body is written from. */
export interface PrBodyInput {
  /** The tile files and features, as the check read them. */
  input: CheckInput;
  /** The check decisions to quote for each removal. */
  result: CheckResult;
  /** The output of `pipeline validate`, line by line. */
  validateLines: string[];
  /** The backlog issue for this tile. */
  issue: number;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Draft the four review sections from checked files without guessing which files changed. */
export function prBody({ input, result, validateLines, issue }: PrBodyInput): string {
  const id = input.id;
  const notes = parseTileNotes(input.notesText ?? '', id);
  const o = Overrides.parse(JSON.parse(input.overridesText ?? '{}'));
  const buildings = Object.values(o.buildings);
  const { props } = PropsFile.parse(JSON.parse(input.propsText ?? '{"props":[]}'));
  const byType = new Map<string, number>();
  for (const p of props) byType.set(p.type, (byType.get(p.type) ?? 0) + 1);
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
    `Tile ${id} (${notes.name}). <Explain why the tile needs this change.> Part of #${issue}.`,
    '',
    '## What',
    '',
    `Tile files under \`world/tiles/${id}/\`:`,
    '',
    ...(input.overridesText ? [`- \`overrides.json\`: ${overridesLine}.`] : []),
    ...removals,
    ...(input.propsText ? [`- \`props.extra.json\`: ${[...byType].map(([type, n]) => `${n} ${type}`).join(', ') || 'no props'}.`] : []),
    `- \`tile.md\`: ${plural(notes.facts.length, 'fact')}, ${plural(notes.pois.length, 'POI')}, ${plural(notes.hooks.length, 'mission hook')}.`,
    '',
    '## How to Review',
    '',
    `1. Check that all changes are under \`world/tiles/${id}/\`.`,
    `2. Run \`bun run pipeline check ${id}\`. Read each warning.`,
    '3. Check each removal on the map. Verify the tags and the evidence in `tile.md`.',
    `4. Open the two frames: \`${id}-iso.png\` and \`${id}-walk.png\`. Check the terrain and walls across tile edges.`,
    '5. Compare each fact in `tile.md` with the map. See `docs/runbooks/dot-review.md` section 8.',
    '',
    '## Test Evidence',
    '',
    '```',
    `$ bun run pipeline check ${id}`,
    ...checkReport([result]),
    `$ bun run pipeline validate ${id}`,
    ...validateLines,
    '```',
    '',
  ].join('\n');
}

/** Write the body only after the current tile passes the check and the complete validation command. */
export async function run(args: string[]): Promise<void> {
  const a = parseArgs(args);
  const input = loadCheckInput(a.id);
  const result = checkTile(input);
  if (result.errors) throw new Error(checkReport([result]).join('\n'));
  currentBuild(input);
  const validateLines: string[] = [];
  if (!await validateTiles([a.id], (line) => validateLines.push(line))) throw new Error(validateLines.join('\n'));
  const body = prBody({ input, result, validateLines, issue: a.issue });
  writeFileSync(`${PATHS.tiles}/${a.id}/pr-body.md`, body);
  console.log(body);
}
