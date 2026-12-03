import type * as THREE from 'three';
import type { TileId } from '@ktm/geo';
import type { Lamp } from './StreetLights.ts';
import type { LoadedTile } from './TileLoader.ts';
import type { PropsRenderer } from './PropsRenderer.ts';

/** What the tile streamer needs of the props: a tile in, a tile out. */
export type TileProps = Pick<PropsRenderer, 'addTile' | 'removeTile'>;

/**
 * Stands in for the props renderer while its code is still loading (a player's first frame draws without props: they come
 * with the street's chunk, a moment after). The tiles that arrive meanwhile wait here, and are handed over, in the order they
 * came, once the renderer is up; a tile that leaves first never reaches it.
 */
export class PropsGate implements TileProps {
  /** The bake budget per frame the renderer starts with (set before it exists, passed on when it does). */
  budgetMs = Infinity;
  private real?: PropsRenderer;
  private waiting = new Map<TileId, LoadedTile>();

  /** The renderer, once it is attached. */
  get renderer(): PropsRenderer | undefined { return this.real; }

  addTile(tile: LoadedTile): void {
    if (this.real) this.real.addTile(tile); else if (tile.props) this.waiting.set(tile.id, tile);
  }

  removeTile(id: TileId): void {
    if (this.real) this.real.removeTile(id); else this.waiting.delete(id);
  }

  /** The streetlights ask for the lamps of the props in reach: none until the renderer is up. */
  lamps(): Iterable<Lamp> { return this.real ? this.real.lamps() : []; }

  /** The renderer is up: hand it the tiles that waited, then (given a focus) let the props rise around it. */
  attach(real: PropsRenderer, focus?: THREE.Vector3): void {
    real.budgetMs = this.budgetMs;
    this.real = real;
    for (const tile of this.waiting.values()) real.addTile(tile);
    this.waiting.clear();
    if (focus) real.restart(focus, real.budgetMs);
  }
}
