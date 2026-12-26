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
import { WalkWorld } from '../physics/walker.ts';
import { WallBuilder } from '../physics/walls.ts';
import { footTests, getOffSpot, RING_MAX_M } from './getOff.ts';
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
  // the street nodes within 150 m of each anchor, [x, z, x, z, ...] from it, from the built world's nav
  const streets = JSON.parse(readFileSync(new URL('./getOff.streets.json', import.meta.url), 'utf8')) as Record<string, number[]>;

  // the airport terminal is 50 m deep, so each of its points searches many rings: 3 s on a developer machine, and a CI
  // runner is up to three times slower, past the default 5 s
  const SEARCH_MS = 30_000;

  it.each(landmarks)('$slug: no one is put inside its walls, or far off', (l) => {
    const a = lonLatToLocal(l.lon, l.lat), covered = landmarkCover({ [l.slug]: l });
    const flat = streets[l.slug]!, nodes = Array.from({ length: flat.length / 2 }, (_, i) => ({ x: a.x + flat[2 * i]!, z: a.z + flat[2 * i + 1]! }));
    const street = (x: number, z: number) => snapToStreet(x, z, [{ origin: { x: 0, z: 0 }, nodes }], 0, covered);
    const hero = buildPaperHero(l.paper, { paper });
    const turn = new THREE.Matrix4().makeRotationY((-l.rotationDeg * Math.PI) / 180).scale(new THREE.Vector3().setScalar(l.scale)).invert();
    const local = new THREE.Vector3();
    const inside = (x: number, z: number) => { local.set(x - a.x, 0, z - a.z).applyMatrix4(turn); return hero.solids.some((s) => insideRing(s.ring, local.x, local.z)); };
    const wrong: string[] = [];
    const reach = Math.ceil(Math.max(0, ...hero.solids.flatMap((s) => s.ring.map(([x, z]) => Math.hypot(x, z)))) * l.scale);
    for (let dx = -reach; dx <= reach; dx += 4) {
      for (let dz = -reach; dz <= reach; dz += 4) {
        const x = a.x + dx, z = a.z + dz;
        if (!inside(x, z)) continue;
        const s = getOffSpot(covered, () => false, () => false, street, 0, { x, z }), far = Math.hypot(s.x - x, s.z - z);
        if (inside(s.x, s.z) || far > RING_MAX_M) wrong.push(`${dx},${dz}: ${far.toFixed(0)} m`);
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  }, SEARCH_MS);

  it('puts a paraglider on the stage of Tundikhel down beside it', () => {
    const l = landmarks.find((x) => x.slug === 'tundikhel')!, a = lonLatToLocal(l.lon, l.lat);
    const s = getOffSpot(landmarkCover({ tundikhel: l }), () => false, () => false, () => ({ x: 0, z: 0, heading: 0 }), 0, a);
    expect(Math.hypot(s.x - a.x, s.z - a.z)).toBeLessThanOrEqual(3);
  });

  // the dearest place found: a paraglider east of the airport terminal. A count, as a time would depend on the machine
  it('tries few boxes for one press of E near the airport', () => {
    const all = Object.fromEntries(landmarks.map((l) => [l.slug, l])), l = all['tribhuvan-airport']!, a = lonLatToLocal(l.lon, l.lat);
    let boxes = 0, worst = 0;
    const covered = landmarkCover(all, { onBox: () => boxes++ });
    for (let dx = 62; dx <= 70; dx += 2) {
      for (let dz = -30; dz <= -26; dz += 2) {
        boxes = 0;
        getOffSpot(covered, () => false, () => false, () => ({ x: 0, z: 0, heading: 0 }), 0, { x: a.x + dx, z: a.z + dz });
        worst = Math.max(worst, boxes);
      }
    }
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThan(100_000); // 36,000 with the reach, 1.2 million without it
  });

  const street = () => ({ x: 900, z: 900, heading: 90 });
  // walls west of x = 0, their eaves 1 m farther
  const covered: Cover = (x, _z, walls) => (x < (walls ? 0 : 1) ? { x: 0, z: 0 } : undefined);
  const open = () => false;

  const loaded = (grid: (b: WallBuilder) => void) => {
    const b = new WallBuilder();
    grid(b);
    const walk = new WalkWorld();
    walk.set('x0_y0', b.grid());
    return { walk, ...footTests(walk, () => 0, () => undefined) };
  };
  const doors = [{ x: -1.4, z: 0 }, { x: 1.4, z: 0 }] as const;

  it('leaves a driver on an open road beside the car, also where an outline that does not close reads it as a house', () => {
    const { walk, blocked, shutIn } = loaded((b) => b.ring([[20, -5], [20, 5]], 0, 8));
    expect(walk.inside(doors[0].x, 0, 0.45, 1.8)).toBe(true); // the one-ray test is wrong here
    expect(getOffSpot(() => undefined, blocked, shutIn, street, 1, ...doors)).toEqual({ ...doors[0], yaw: 1, moved: false });
  });
  it('puts no one in a house that is drawn over the place asked for, wide enough to walk about in', () => {
    const { blocked, shutIn } = loaded((b) => b.ring([[-20, -20], [20, -20], [20, 20], [-20, 20]], 0, 8));
    expect(shutIn(0, 0)).toBe(false); // there is room to go 15 m
    const s = getOffSpot(() => undefined, blocked, shutIn, street, 1, { x: 0, z: 0 });
    expect(Math.max(Math.abs(s.x), Math.abs(s.z))).toBeGreaterThan(20);
  });
  it('keeps an open place and its height', () => {
    expect(getOffSpot(covered, open, open, street, 1, { x: 1, z: 2 })).toEqual({ x: 1, z: 2, yaw: 1, moved: false });
  });
  it('takes the other side of a vehicle against a wall', () => {
    expect(getOffSpot(covered, open, open, street, 1, { x: -1, z: 0 }, { x: 3, z: 0 })).toEqual({ x: 3, z: 0, yaw: 1, moved: true });
  });
  it('takes no place inside a building', () => {
    const house = (x: number) => x >= 1 && x < 4;
    expect(getOffSpot(covered, house, open, street, 1, { x: 2, z: 0 }, { x: 6, z: 0 })).toEqual({ x: 6, z: 0, yaw: 1, moved: true });
    expect(getOffSpot(covered, house, open, street, 1, { x: 2, z: 0 }).moved).toBe(true);
  });
  it('takes the nearest open place beside the walls, out from under their eaves', () => {
    const s = getOffSpot(covered, open, open, street, 1, { x: -2, z: 0 });
    expect(s).toMatchObject({ yaw: 1, moved: true });
    expect(s.x).toBeGreaterThanOrEqual(1);
    expect(Math.hypot(s.x + 2, s.z)).toBeLessThanOrEqual(4.01);
  });
  it('takes no place it cannot leave, asked for or beside', () => {
    const shut = (x: number) => x < 3;
    expect(getOffSpot(covered, open, shut, street, 1, { x: 2, z: 0 }, { x: 5, z: 0 })).toEqual({ x: 5, z: 0, yaw: 1, moved: true });
    expect(getOffSpot(covered, open, shut, street, 1, { x: 2, z: 0 }).x).toBeGreaterThanOrEqual(3);
  });
  it('passes over a building that stands there', () => {
    expect(getOffSpot(covered, (x) => x < 5, open, street, 1, { x: -2, z: 0 }).x).toBeGreaterThanOrEqual(5);
  });
  it('passes over a court with no way out', () => {
    const court: Cover = (x, z) => { const r = Math.max(Math.abs(x), Math.abs(z)); return r >= 3 && r <= 10 ? { x: 0, z: 0 } : undefined; };
    const s = getOffSpot(court, open, open, street, 1, { x: 4, z: 0 });
    expect(Math.max(Math.abs(s.x), Math.abs(s.z))).toBeGreaterThan(10);
  });
  it('goes to the street with no open place in reach', () => {
    expect(getOffSpot(() => ({ x: 0, z: 0 }), open, open, street, 1, { x: -1, z: 0 })).toEqual({ x: 900, z: 900, yaw: Math.PI / 2, moved: true });
  });
});
