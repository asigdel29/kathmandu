import type { Nav, PropsFile, TileMeta } from '@ktm/schema';

/**
 * Tile files are written by the pipeline, checked by `pipeline validate` in CI before they are published, and fetched
 * from a path that holds the hash of their inputs, so the game reads them as they are. Running the schema over every
 * file cost a second copy of each (props and nav run to a megabyte a tile) and main-thread time while tiles stream in.
 * The one thing the schema did besides check is fill the two prop defaults; that stays.
 */
export const trustedMeta = (v: unknown): TileMeta => v as TileMeta;
export const trustedNav = (v: unknown): Nav => v as Nav;
export function trustedProps(v: unknown): PropsFile {
  const file = v as { props: { rotY?: number; scale?: number }[] };
  for (const p of file.props) { p.rotY ??= 0; p.scale ??= 1; }
  return file as PropsFile;
}
