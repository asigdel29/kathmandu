import type { Manifest } from '@ktm/schema';
import { tileFile } from './tileFetch.ts';

/**
 * Reads the published manifest as it is, without the schema library (which would be a tenth of the code the first frame loads
 * for the sake of one check). The pipeline checks the manifest against its schema before it publishes it; this reads the
 * fields the game relies on, fills the defaults the schema would, and throws on a file that is plainly not a manifest. The
 * full check runs once the first frame is out (`verifyManifest`, which loads `manifestCheck.ts`) and reports what it finds in the console.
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

/** The file as it was fetched, by the manifest read from it (`verifyManifest` checks that). */
const fetched = new WeakMap<Manifest, unknown>();

export async function loadManifest(base: string): Promise<Manifest> {
  // The page asked for it with its first bytes (index.html), when it is the world this run reads: that answer, not a second request.
  const early = (globalThis as { __ktmManifest?: { base: string; p: Promise<Response> } }).__ktmManifest;
  // An early answer that failed is asked for again, as any file of the world host is.
  const asked = early && early.base === base ? await early.p.then((r) => (r.ok ? r.json() as Promise<unknown> : undefined)).catch(() => undefined) : undefined;
  const raw: unknown = asked ?? await tileFile(`${base}manifest.json`, (r) => r.text(), { init: { cache: 'no-cache', priority: 'high' } })
    .then((text) => { if (text === undefined) throw new Error('manifest: HTTP 404'); return JSON.parse(text) as unknown; });
  const manifest = readManifest(raw);
  fetched.set(manifest, raw);
  return manifest;
}

/** Check the whole file against its schema, when the game has the time (the schema's code loads then, not before the first frame). */
export function verifyManifest(manifest: Manifest): Promise<void> {
  const raw = fetched.get(manifest);
  if (raw === undefined) return Promise.resolve();
  return import('./manifestCheck.ts').then((c) => { c.checkManifest(raw); }).catch(() => undefined);
}
