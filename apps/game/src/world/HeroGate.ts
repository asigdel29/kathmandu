import type * as THREE from 'three';
import type { Manifest } from '@ktm/schema';
import type { PaperHero } from '../paper/landmarks/index.ts';
import type { HeroLoader } from './HeroLoader.ts';

const NONE: ReadonlyMap<string, THREE.Group> = new Map();

/**
 * Stands in for the hero loader. The loader and the landmark paper it builds with are a chunk of their own: a start with no hero
 * tile in view (the valley's home view) does not need them for its first frame, so the chunk is asked for when the first hero tile
 * is among the tiles that are in, or once the first frame is out (`prefetch`), whichever comes first.
 */
export class HeroGate {
  private real?: HeroLoader;
  private pending?: Promise<HeroLoader>;
  /** The loader did not download: `update` (every frame) leaves it, `prefetch` asks again. */
  private failed = false;
  constructor(private make: () => Promise<HeroLoader>, private manifest: Manifest) {}

  private load(): Promise<HeroLoader> {
    return (this.pending ??= this.make().then((r) => (this.real = r), (e: unknown) => { this.pending = undefined; this.failed = true; throw e; }));
  }

  /** Ask for the loader's code now (after the first frame), so a hero tile that comes in later finds it there. */
  prefetch(): void { void this.load().catch(() => undefined); }

  /** The loader's own `update`; a call with no hero tile in `loaded` needs no loader and does nothing. */
  update(loaded: ReadonlyMap<string, unknown>, at?: { x: number; z: number }): Promise<void> {
    if (this.real) return this.real.update(loaded, at);
    if (!Object.values(this.manifest.heroes).some((h) => loaded.has(h.tile))) return Promise.resolve();
    if (this.failed) return Promise.resolve();
    return this.load().then((r) => r.update(loaded, at), () => undefined); // without the loader the city stands, and a walk goes on
  }

  /** The loader's own `soon`; without a loader there is nothing to wait for. */
  soon(): Promise<void> { return this.real?.soon() ?? Promise.resolve(); }

  reprint(): void { this.real?.reprint(); }
  surfaceAt(x: number, z: number): number | undefined { return this.real?.surfaceAt(x, z); }
  groups(): ReadonlyMap<string, THREE.Group> { return this.real ? this.real.groups() : NONE; }
  paper(slug: string): PaperHero | undefined { return this.real?.paper(slug); }
  get(slug: string): THREE.Group | undefined { return this.real?.get(slug); }
}
