// Shared argument checks before the tile commands read inputs or write files.
import { parseTileId, tileId, type TileId } from '@ktm/geo';

/** Reject both malformed ids and well-formed ids outside the world grid. */
export function tileArgument(value: string): TileId {
  const { i, j } = parseTileId(value);
  return tileId(i, j);
}

/** Do not consume the next option as a missing file name, base or frame setting. */
export function optionValue(value: string | undefined, usage: string): string {
  if (!value?.trim() || value.startsWith('-')) throw new Error(usage);
  return value;
}
