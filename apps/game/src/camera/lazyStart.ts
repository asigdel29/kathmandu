/**
 * The start chooser, asked for when a walk first needs it. A walk must not depend on that file: when it does not come,
 * the start stays as it was and nothing is said.
 */
import type { Start, StartWorld } from './walkStart.ts';

export async function lazyStart(load: () => Promise<typeof import('./walkStart.ts')>, world: (kit: typeof import('./walkStart.ts')) => StartWorld, wanted: Start, dist: number, tilt: number): Promise<Start | undefined> {
  const kit = await load().catch(() => undefined);
  if (!kit) return undefined;
  const from = performance.now(), start = kit.chooseStart(world(kit), wanted, dist, tilt);
  performance.measure('ktm:walk-start', { start: from });
  return start;
}
