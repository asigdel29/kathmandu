/**
 * The start chooser, asked for when a walk first needs it. A walk must not depend on that file: when it does not come, or
 * not soon, the start stays as it was and nothing is said.
 */
import type { Start, StartHost } from './walkStart.ts';

/** The longest a walk waits for the file, ms: after this the player sees the old start rather than nothing. */
export const LOAD_LIMIT_MS = 1500;

export async function lazyStart(load: () => Promise<typeof import('./walkStart.ts')>, host: StartHost, wanted: Start, dist: number, tilt: number): Promise<Start | undefined> {
  const late = new Promise<undefined>((done) => setTimeout(done, LOAD_LIMIT_MS));
  const kit = await Promise.race([load().catch(() => undefined), late]);
  return kit?.startFor(host, wanted, dist, tilt);
}
