/**
 * `?test&landmark=<slug>`: one landmark on a plain printed page under the day light and the diorama lens: the fast loop for a recipe.
 * Recipes and footprints come from world/heroes/<slug>/{paper,hero}.json, as the game bundles them.
 */
import * as THREE from 'three';
import { footprintInHeroFrame } from '@ktm/geo';
import { Hero, PaperRecipe } from '@ktm/schema';
import { makeCard, paperMaterial, type PaperTextures } from '../lib/paperkit-3d.js';
import { PALETTE } from '../palette.ts';
import { buildPaperHero, type PaperHero } from './recipe.ts';

const recipes = import.meta.glob('../../../../../world/heroes/*/paper.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const heroes = import.meta.glob('../../../../../world/heroes/*/hero.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const slugOf = (path: string) => /heroes\/([^/]+)\//.exec(path)![1]!;

/** The bundled recipe and hero.json for a slug (both parsed through the schema), or undefined. */
export function bundledRecipe(slug: string): { recipe: PaperRecipe; hero: Hero } | undefined {
  const r = Object.entries(recipes).find(([p]) => slugOf(p) === slug), h = Object.entries(heroes).find(([p]) => slugOf(p) === slug);
  if (!r || !h) return undefined;
  return { recipe: PaperRecipe.parse(r[1]), hero: Hero.parse(h[1]) };
}
export const bundledSlugs = (): string[] => Object.keys(recipes).map(slugOf).sort();

export function buildLandmarkPage(scene: THREE.Scene, paper: PaperTextures, slug: string): { hero: PaperHero; focus: THREE.Vector3; group: THREE.Group } {
  const b = bundledRecipe(slug);
  if (!b) throw new Error(`no paper recipe for ${slug}; have ${bundledSlugs().join(', ')}`);
  const page = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), paperMaterial({ color: PALETTE.groundLight, map: paper.map, normalMap: paper.normalMap, normalScale: 0.3 }));
  page.rotation.x = -Math.PI / 2; page.receiveShadow = true; page.name = 'page';
  scene.add(page);
  const footprint = footprintInHeroFrame(b.hero.footprint, b.hero, b.hero.rotationDeg);
  const hero = buildPaperHero(b.recipe, { paper, footprint, heightAt: () => 0 });
  const group = new THREE.Group(); group.name = `hero:${slug}`; group.add(hero.group);
  group.rotation.y = -b.hero.rotationDeg * Math.PI / 180;
  scene.add(group);
  // a 1.7 m scale card standing in front, as the walking hero will
  const peg = makeCard([[-0.25, 0], [0.25, 0], [0.25, 1.7], [-0.25, 1.7]], {
    paint: (P: { fill(c: string): void }) => P.fill(PALETTE.plaster), paper, thickness: 0.05, edgeWidth: 0.05, seed: 3, pxPerUnit: 30, contact: null,
  });
  peg.position.set(-3, 0, 14); peg.name = 'scale-peg'; scene.add(peg);
  return { hero, focus: new THREE.Vector3(0, 3, 4), group };
}
