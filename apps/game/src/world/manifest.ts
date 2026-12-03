import type { Manifest } from '@ktm/schema';

/**
 * Reads the published manifest as it is, without the schema library (which would be a third of the code the first frame loads
 * for the sake of one check). The pipeline checks the manifest against its schema before it publishes it; this reads the
 * fields the game relies on, fills the defaults the schema would, and throws on a file that is plainly not a manifest. The
 * full check runs once the game is up (`manifestCheck.ts`) and reports what it finds in the console.
 */
export function readManifest(raw: unknown): Manifest {
  const m = raw as Partial<Manifest> | null;
  const grid = m?.grid as Partial<Manifest['grid']> | undefined;
  if (!m || typeof m !== 'object' || m.version !== 1 || m.tileSize !== 800 || typeof m.baseUrl !== 'string') throw new Error('manifest: not a manifest');
  if (!grid || typeof grid.cols !== 'number' || typeof grid.rows !== 'number' || typeof grid.xMin !== 'number' || typeof grid.zMax !== 'number') throw new Error('manifest: no grid');
  if (!m.tiles || typeof m.tiles !== 'object' || !m.heroes || typeof m.heroes !== 'object') throw new Error('manifest: no tiles or heroes');
  for (const h of Object.values(m.heroes)) { h.rotationDeg ??= 0; h.scale ??= 1; h.legacy ??= false; }
  return m as Manifest;
}

/** Once the game has the time, check the whole file against its schema (the schema's code loads then, not before the first frame). */
function checkLater(raw: unknown): void {
  const run = () => { void import('./manifestCheck.ts').then((c) => c.checkManifest(raw)).catch(() => undefined); };
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 15000 }); else setTimeout(run, 5000);
}

export async function loadManifest(base: string): Promise<Manifest> {
  const res = await fetch(`${base}manifest.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`manifest: HTTP ${res.status}`);
  const raw: unknown = await res.json();
  const manifest = readManifest(raw);
  checkLater(raw);
  return manifest;
}
