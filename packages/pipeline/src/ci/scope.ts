import { allTileIds } from '@ktm/geo';

/** The most tile folders that one pull request can change. `docs/runbooks/tile.md`, "Batches", gives the same number. */
export const MAX_TILES = 20;

/** Files a PR with the given labels is not allowed to touch. Unlabelled / code PRs are unrestricted. */
export function scopeViolations(files: string[], labels: string[]): string[] {
  const kind = labels.includes('tile') ? 'tiles' : labels.includes('hero') ? 'heroes' : undefined;
  if (!kind) return [];
  const re = new RegExp(`^world/${kind}/([^/]+)/[^/]+$`);
  const owners = new Set(files.map((f) => re.exec(f)?.[1]).filter(Boolean));
  if (kind === 'heroes' && owners.size > 1) return [`multiple heroes: ${[...owners].join(', ')}`];
  if (kind === 'tiles' && owners.size > MAX_TILES) return [`${owners.size} tiles, want ${MAX_TILES} or fewer: ${[...owners].join(', ')}`];
  const tiles = kind === 'tiles' ? new Set<string>(allTileIds()) : undefined;
  return files.filter((f) => {
    const id = re.exec(f)?.[1];
    return !id || (tiles && !tiles.has(id));
  });
}
