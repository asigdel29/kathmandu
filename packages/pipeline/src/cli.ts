import * as ingest from './commands/ingest.ts';
import * as partition from './commands/partition.ts';
import * as terrain from './commands/terrain.ts';
import * as range from './commands/range.ts';
import * as build from './commands/build.ts';
import * as validate from './commands/validate.ts';
import * as validateAll from './commands/validate-all.ts';
import * as shot from './commands/shot.ts';
import * as manifest from './commands/manifest.ts';
import * as upload from './commands/upload.ts';
import * as fetchInputs from './commands/fetch-inputs.ts';
import * as scopeCheck from './commands/scope-check.ts';
import * as prComment from './commands/pr-comment.ts';
import * as heroTile from './commands/hero-tile.ts';
import * as latlon from './commands/latlon.ts';
import * as signage from './commands/signage.ts';
import * as transit from './commands/transit.ts';
import * as places from './commands/places.ts';
import * as lod1 from './commands/lod1.ts';
import * as overview from './commands/overview.ts';
import * as check from './commands/check.ts';
import * as newTile from './commands/new-tile.ts';
import * as tilePr from './commands/tile-pr.ts';

const commands: Record<string, { run(args: string[]): Promise<void> }> = {
  ingest, partition, terrain, range, build, lod1, validate, 'validate-all': validateAll, shot, manifest, upload, 'fetch-inputs': fetchInputs,
  'scope-check': scopeCheck, 'pr-comment': prComment, 'hero-tile': heroTile, latlon, signage, transit, places, overview,
  check, 'new-tile': newTile, 'tile-pr': tilePr,
};

const [cmd = '', ...rest] = process.argv.slice(2);
const impl = commands[cmd];
if (!impl) {
  console.error(`usage: bun run pipeline <${Object.keys(commands).join('|')}> [args]`);
  process.exit(2);
}
await impl.run(rest);
