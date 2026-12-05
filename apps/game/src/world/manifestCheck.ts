import { Manifest } from '@ktm/schema';

/** The full check of a manifest that `readManifest` already let through: what it finds is reported, never thrown. */
export function checkManifest(raw: unknown): boolean {
  const r = Manifest.safeParse(raw);
  if (!r.success) console.warn('manifest does not match its schema:', r.error.issues.slice(0, 5));
  return r.success;
}
