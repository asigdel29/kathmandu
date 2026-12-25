/** Getting off over, beside or on every landmark as built: the player is never put inside its wall solids. */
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
import { getOffSpot } from './getOff.ts';
import { landmarkCover, type Cover } from './landmarkPlan.ts';

const dir = new URL('../../../../world/heroes/', import.meta.url);
const landmarks = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
  const json = (f: string) => JSON.parse(readFileSync(new URL(`${d.name}/${f}`, dir), 'utf8'));
  const h = json('hero.json') as { lat: number; lon: number; rotationDeg?: number; scale?: number };
  return { slug: d.name, lat: h.lat, lon: h.lon, rotationDeg: h.rotationDeg ?? 0, scale: h.scale ?? 1, paper: PaperRecipe.parse(json('paper.json')) };
});

let paper: PaperTextures;
beforeAll(() => { paper = fakePaper(); });

describe('getting off', () => {
  it.each(landmarks)('$slug: no one is put inside its walls', (l) => {
    const a = lonLatToLocal(l.lon, l.lat), covered = landmarkCover({ [l.slug]: l });
    const hero = buildPaperHero(l.paper, { paper });
    const turn = new THREE.Matrix4().makeRotationY((-l.rotationDeg * Math.PI) / 180).scale(new THREE.Vector3().setScalar(l.scale)).invert();
    const local = new THREE.Vector3();
    const inside = (x: number, z: number) => { local.set(x - a.x, 0, z - a.z).applyMatrix4(turn); return hero.solids.some((s) => insideRing(s.ring, local.x, local.z)); };
    const wrong: string[] = [];
    const reach = Math.ceil(Math.max(0, ...hero.solids.flatMap((s) => s.ring.map(([x, z]) => Math.hypot(x, z)))) * l.scale);
    for (let dx = -reach; dx <= reach; dx += 1) {
      for (let dz = -reach; dz <= reach; dz += 1) {
        const x = a.x + dx, z = a.z + dz;
        if (!inside(x, z)) continue;
        const s = getOffSpot(covered, (px, pz) => snapToStreet(px, pz, [], 0, covered), 0, { x, z });
        if (inside(s.x, s.z)) wrong.push(`${dx},${dz}`);
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  }, 300_000);

  const street = () => ({ x: 9, z: 9, heading: 90 });
  const covered: Cover = (x) => (x < 0 ? { x: 0, z: 0 } : undefined);

  it('keeps an open place and its height', () => {
    expect(getOffSpot(covered, street, 1, { x: 1, z: 2 })).toEqual({ x: 1, z: 2, yaw: 1, moved: false });
  });
  it('takes the other side of a vehicle against a wall', () => {
    expect(getOffSpot(covered, street, 1, { x: -1, z: 0 }, { x: 3, z: 0 })).toEqual({ x: 3, z: 0, yaw: 1, moved: true });
  });
  it('goes to the street with every place inside', () => {
    expect(getOffSpot(covered, street, 1, { x: -1, z: 0 }, { x: -3, z: 0 })).toEqual({ x: 9, z: 9, yaw: Math.PI / 2, moved: true });
  });
});
