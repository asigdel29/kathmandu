/** Checks that every landmark of the repository, printed in shares, gives the same records and the same pixels as printed in one piece. */
// @vitest-environment node
import { ImageData } from '@napi-rs/canvas';
import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { lonLatToLocal } from '@ktm/geo';
import { PaperRecipe } from '@ktm/schema';
import { installCanvas } from '../buildings/testing.ts';
import { stockTextures } from '../stock.ts';
import { FAR_DETAIL } from '../../world/heroDetail.ts';
import type { PrintJob, Share } from './jobs.ts';
import { recordPrints, type Pixels, type PrintRecord } from './replay.ts';
import { runJob } from './run.ts';

const dir = new URL('../../../../../world/heroes/', import.meta.url);
const slugs = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const SHARES = 3;
let paper: ReturnType<typeof stockTextures>;

beforeAll(() => {
  installCanvas();
  vi.stubGlobal('ImageData', ImageData);
  vi.stubGlobal('document', { createElement: () => new OffscreenCanvas(300, 150) });
  paper = stockTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer);
});
afterAll(() => { vi.unstubAllGlobals(); });

/** The first print of a landmark on a phone, as the worker makes it. */
function print(slug: string, share?: Share): PrintRecord[] {
  const json = (f: string) => JSON.parse(readFileSync(new URL(`${slug}/${f}`, dir), 'utf8'));
  const h = json('hero.json') as { lat: number; lon: number; footprint: [number, number][] }, a = lonLatToLocal(h.lon, h.lat);
  const footprint = h.footprint.map(([lon, lat]): [number, number] => { const p = lonLatToLocal(lon, lat); return [p.x - a.x, p.z - a.z]; });
  const job: PrintJob = { kind: 'hero', slug, recipe: PaperRecipe.parse(json('paper.json')), footprint, detail: FAR_DETAIL };
  return recordPrints(() => runJob(job, paper), undefined, share).records;
}
const same = (a: PrintRecord['glow'] | undefined, b: PrintRecord['glow'] | undefined): boolean => (!a || !b ? !a === !b : a.width === b.width && a.height === b.height && Buffer.from((a as Pixels).data.buffer).equals(Buffer.from((b as Pixels).data.buffer)));

it('covers the landmarks of the repository', () => { expect(slugs.length).toBe(45); });

it.each(slugs)('%s has the same prints in shares', (slug) => {
  const whole = print(slug);
  const shares = Array.from({ length: SHARES }, (_, part) => print(slug, { part, of: SHARES }));
  const together = shares.flat().sort((a, b) => a.at! - b.at!);
  const facts = (r: PrintRecord) => ({ ...r, image: undefined, glow: undefined });
  expect(together.map(facts)).toEqual(whole.map(facts));
  expect(whole.filter((r, i) => !same(r.image, together[i]!.image) || !same(r.glow, together[i]!.glow)).map((r) => r.at)).toEqual([]);
}, 240_000);
