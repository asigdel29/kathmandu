/** The pinned manifest of `ci / look` and `ci / perf`: a file the game can read, of the world host the project uses. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { unpackManifest } from '../../packages/schema/src/manifestCompact.ts';
import { checkManifest } from '../../apps/game/src/world/manifestCheck.ts';

it('pins a manifest of the world host that passes the schema', () => {
  const pin = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8')) as { baseUrl: string };
  expect(checkManifest(pin)).toBe(true);
  expect(readFileSync(new URL('../../docs/contracts.md', import.meta.url), 'utf8')).toContain(`WORLD_BASE_URL=${pin.baseUrl}`);
});

it('pins the compact manifest of the same world', () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8')) as unknown;
  expect(unpackManifest(read('./manifest.v2.json'))).toEqual(read('./manifest.json'));
  const sha = createHash('sha256').update(readFileSync(new URL('./manifest.json', import.meta.url))).digest('hex');
  expect(read('./manifest.v2.json')).toHaveProperty('of', sha);
});
