/** Every landmark as built, against the ground `landmarkCover` says it covers, and the start points chosen with it. */
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { lonLatToLocal } from '@ktm/geo';
import { PaperRecipe } from '@ktm/schema';
import { snapToStreet } from '../camera/streetSnap.ts';
import { buildPaperHero } from '../paper/landmarks/index.ts';
import { insideRing } from '../paper/landmarks/geometry.ts';
import { fakePaper } from '../paper/landmarks/testkit.ts';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import { HERO_SPAWN_OFFSET_M } from './heroPlace.ts';
import { landmarkCover } from './landmarkPlan.ts';

const dir = new URL('../../../../world/heroes/', import.meta.url);
const landmarks = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
  const json = (f: string) => JSON.parse(readFileSync(new URL(`${d.name}/${f}`, dir), 'utf8'));
  const h = json('hero.json') as { lat: number; lon: number; rotationDeg?: number; scale?: number };
  return { slug: d.name, lat: h.lat, lon: h.lon, rotationDeg: h.rotationDeg ?? 0, scale: h.scale ?? 1, paper: PaperRecipe.parse(json('paper.json')) };
});
/** A head is under anything this far above the walk surface. */
const HEAD_M = 2;
/**
 * The limit of a test that builds a landmark and casts a ray down at each grid point: the airport takes 2.5 s on a
 * developer machine, and a CI runner is up to three times slower, past the default 5 s.
 */
const BUILD_AND_RAY_MS = 30_000;

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });

const probes = new Map<string, ReturnType<typeof build>>();
/** `build`, one time for each landmark in this file. */
function built(l: (typeof landmarks)[number]) {
  let probe = probes.get(l.slug);
  if (!probe) probes.set(l.slug, (probe = build(l)));
  return probe;
}

/** The built landmark at the world origin of its own anchor: what is over a point, and its wall solids. */
function build(l: (typeof landmarks)[number]) {
  const hero = buildPaperHero(l.paper, { paper });
  hero.group.rotation.y = (-l.rotationDeg * Math.PI) / 180;
  hero.group.scale.setScalar(l.scale);
  hero.group.updateMatrixWorld(true);
  const meshes: THREE.Object3D[] = [];
  hero.group.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    // flags and finials are no roof, and a podium is ground to stand on: its lids overlap its own edges
    for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q.userData.noCollide || q.name === 'podium') return;
    meshes.push(o);
  });
  const ray = new THREE.Raycaster(), from = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), local = new THREE.Vector3();
  const toHero = hero.group.matrixWorld.clone().invert();
  return (dx: number, dz: number): boolean => {
    local.set(dx, 0, dz).applyMatrix4(toHero);
    if (hero.solids.some((s) => insideRing(s.ring, local.x, local.z))) return true;
    const floor = (hero.heightAt(local.x, local.z) ?? 0) * l.scale;
    ray.set(from.set(dx, 500, dz), down);
    return ray.intersectObjects(meshes, false).some((hit) => hit.point.y > floor + HEAD_M);
  };
}

describe('a saved spot', () => {
  const covers = (slug: string) => {
    const l = landmarks.find((x) => x.slug === slug)!;
    let over: ReturnType<typeof built> | undefined; // building a landmark takes seconds: only where it is asked about
    return { a: lonLatToLocal(l.lon, l.lat), covered: landmarkCover({ [slug]: l }), over: (dx: number, dz: number) => (over ??= built(l))(dx, dz) };
  };

  it('moves from the anchor the map view saves, inside the terminal', () => {
    const { a, covered } = covers('tribhuvan-airport');
    expect(covered(a.x, a.z, true)).toBeDefined();
  });

  it.each(landmarks.map((l) => l.slug))('%s: moves from nowhere that is open in the built landmark', (slug) => {
    const { a, covered, over } = covers(slug);
    const moved: string[] = [];
    for (let dx = -130; dx <= 130; dx += 4) {
      for (let dz = -130; dz <= 130; dz += 4) if (covered(a.x + dx, a.z + dz, true) && !over(dx, dz)) moved.push(`${dx},${dz}`);
    }
    expect(moved.slice(0, 10)).toEqual([]);
  }, BUILD_AND_RAY_MS);

  it('stays against a wall', () => {
    const { a, covered } = covers('tribhuvan-airport');
    // walk east from the anchor to the first point out of the walls, then stand a body's radius off them
    let dx = 0;
    while (covered(a.x + dx, a.z, true)) dx += 0.05;
    expect(covered(a.x + dx + 0.35, a.z, true)).toBeUndefined();
    expect(covered(a.x + dx + 0.35, a.z)).toBeDefined();
  });
});

describe('the ground a landmark covers', () => {
  it('has all 45 landmarks', () => expect(landmarks).toHaveLength(45));

  const all = Object.fromEntries(landmarks.map((l) => [l.slug, l]));
  const near = landmarkCover(all), every = landmarkCover(all, { slackM: Infinity });

  it.each(landmarks)('$slug: leaving out the far landmarks changes no answer', (l) => {
    const a = lonLatToLocal(l.lon, l.lat), differ: string[] = [];
    for (let dx = -150; dx <= 150; dx += 3) {
      for (let dz = -150; dz <= 150; dz += 3) {
        for (const walls of [false, true]) if (near(a.x + dx, a.z + dz, walls)?.x !== every(a.x + dx, a.z + dz, walls)?.x) differ.push(`${dx},${dz},${walls}`);
      }
    }
    expect(differ.slice(0, 10)).toEqual([]);
  }, BUILD_AND_RAY_MS);

  it.each(landmarks)('$slug: no start point is under a roof or inside a wall solid', (l) => {
    const a = lonLatToLocal(l.lon, l.lat), covered = landmarkCover({ [l.slug]: l }), over = built(l);
    for (const [dx, dz] of [[0, 0], [0, HERO_SPAWN_OFFSET_M]] as const) {
      const at = snapToStreet(a.x + dx, a.z + dz, [], 0, covered);
      expect(over(at.x - a.x, at.z - a.z), `start from ${dx},${dz}`).toBe(false);
    }
    // any other point that passes as open ground is open in the built landmark too: a way there may be picked
    const missed: string[] = [];
    for (let dx = -130; dx <= 130; dx += 4) {
      for (let dz = -130; dz <= 130; dz += 4) if (!covered(a.x + dx, a.z + dz) && over(dx, dz)) missed.push(`${dx},${dz}`);
    }
    expect(missed.slice(0, 10)).toEqual([]);
  }, BUILD_AND_RAY_MS);
});
