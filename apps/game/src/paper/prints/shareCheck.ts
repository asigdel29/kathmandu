/**
 * Checks that every landmark of the repository, printed in shares, gives the same records and the same pixels as printed in one piece.
 * `share.1.test.ts` and `share.2.test.ts` take half of the landmarks each and run side by side. More files would take too much memory at once: up to 3 GB each.
 */
import { ImageData } from '@napi-rs/canvas';
import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { lonLatToLocal } from '@ktm/geo';
import { PaperRecipe } from '@ktm/schema';
import { installCanvas } from '../buildings/testing.ts';
import { stockTextures } from '../stock.ts';
import { FAR_DETAIL } from '../../world/heroDetail.ts';
import type { PrintJob, Share } from './jobs.ts';
import { recordPrints, type Pixels, type PrintRecord } from './replay.ts';
import { runJob } from './run.ts';

const dir = new URL('../../../../../world/heroes/', import.meta.url);
const slugs = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const SHARES = 3, FILES = 2;
let paper: ReturnType<typeof stockTextures>;
setFlagsFromString('--expose_gc');
/** Frees the canvases of the builds that are done: their pixels are outside the heap, so nothing else makes the collector run in time. */
const collect = runInNewContext('gc') as () => void;

/** A record with a digest in the place of each picture, so that no two prints are held at once. */
type Printed = Omit<PrintRecord, 'image' | 'glow'> & { image?: string; glow?: string };
const digest = (p: PrintRecord['glow'] | undefined): string | undefined => (p ? `${p.width}x${p.height} ${createHash('sha256').update((p as Pixels).data).digest('hex')}` : undefined);

/** The first print of a landmark on a phone, as the worker makes it. */
async function print(slug: string, share?: Share): Promise<Printed[]> {
  const json = (f: string) => JSON.parse(readFileSync(new URL(`${slug}/${f}`, dir), 'utf8'));
  const h = json('hero.json') as { lat: number; lon: number; footprint: [number, number][] }, a = lonLatToLocal(h.lon, h.lat);
  const footprint = h.footprint.map(([lon, lat]): [number, number] => { const p = lonLatToLocal(lon, lat); return [p.x - a.x, p.z - a.z]; });
  const job: PrintJob = { kind: 'hero', slug, recipe: PaperRecipe.parse(json('paper.json')), footprint, detail: FAR_DETAIL };
  const printed = recordPrints(() => runJob(job, paper), undefined, share).records.map((r) => ({ ...r, image: digest(r.image), glow: digest(r.glow) }));
  collect();
  await new Promise((resolve) => setImmediate(resolve)); // the canvases are freed in a turn of the event loop of their own
  return printed;
}

/** The tests of one file: every landmark whose place in the list falls to `file` (0 or 1). */
export function checkShares(file: number): void {
  beforeAll(() => {
    installCanvas();
    vi.stubGlobal('ImageData', ImageData);
    vi.stubGlobal('document', { createElement: () => new OffscreenCanvas(300, 150) });
    paper = stockTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer);
  });
  afterAll(() => { vi.unstubAllGlobals(); });

  it('covers the landmarks of the repository', () => { expect(slugs.length).toBe(45); });

  it.each(slugs.filter((_, i) => i % FILES === file))('%s has the same prints in shares', async (slug) => {
    const whole = await print(slug), together: Printed[] = [];
    for (let part = 0; part < SHARES; part++) together.push(...await print(slug, { part, of: SHARES }));
    together.sort((a, b) => a.at! - b.at!);
    expect(together).toEqual(whole);
  }, 240_000);
}
