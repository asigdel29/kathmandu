/**
 * `bun run pipeline validate-all`: validate every tile of the published manifest from the world host, without a
 * download of geometry (`validate/remote.ts`). Prints the errors, then the counts; exits 1 when a tile has an error.
 */
import { parseTileId } from '@ktm/geo';
import { formatReport, validateWorld } from '../validate/remote.ts';
import { requireBaseUrl } from './manifest.ts';

const USAGE = 'usage: bun run pipeline validate-all [<tile> ...] [--base <world url>] [--concurrency <n>] [--warnings]';

/** The arguments of one run. */
export interface ValidateAllArgs { tiles: string[]; base?: string; concurrency?: number; warnings: boolean }

/** Read the command line; throws the usage on an option it does not know or a value it cannot use. */
export function parseArgs(args: readonly string[]): ValidateAllArgs {
  const out: ValidateAllArgs = { tiles: [], warnings: false };
  for (let k = 0; k < args.length; k++) {
    const a = args[k]!;
    if (a === '--warnings') out.warnings = true;
    else if (a === '--base' && args[k + 1]) out.base = args[++k]!;
    else if (a === '--concurrency' && Number(args[k + 1]) >= 1) out.concurrency = Math.floor(Number(args[++k]));
    else if (a.startsWith('--')) throw new Error(USAGE);
    else { parseTileId(a); out.tiles.push(a); }
  }
  return out;
}

export async function run(args: string[]): Promise<void> {
  const a = parseArgs(args);
  const baseUrl = requireBaseUrl(a.base ?? process.env.WORLD_BASE_URL);
  const started = Date.now();
  const report = await validateWorld({
    baseUrl,
    concurrency: a.concurrency,
    only: a.tiles.length ? a.tiles : undefined,
    // progress goes to stderr, so the report on stdout can be saved as it is
    onTile: (done, total) => { if (done % 250 === 0 && done < total) console.error(`validate-all: ${done}/${total} tiles`); },
  });
  for (const line of formatReport(report, { warnings: a.warnings })) console.log(line);
  console.log(`time: ${((Date.now() - started) / 1000).toFixed(1)} s`);
  if (report.issues.some((i) => i.level === 'error')) process.exit(1);
}
