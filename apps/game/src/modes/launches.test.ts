import { inGrid, tileIndexAt } from '@ktm/geo';
import { describe, expect, it } from 'vitest';
import { WaterField } from '../sail/waterField.ts';
import { GLIDE_LAUNCHES, SAIL_LAUNCHES, downhillYaw, formatLaunchDistance, launchXZ, nearestLaunches, waterStart } from './launches.ts';

const rect = (x0: number, z0: number, x1: number, z1: number, y = 3): number[] => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];

describe('launch points', () => {
  it('lie inside the valley grid, with unique ids, for boats and for gliders', () => {
    for (const l of [...SAIL_LAUNCHES, ...GLIDE_LAUNCHES]) { const p = launchXZ(l); const t = tileIndexAt(p.x, p.z); expect(inGrid(t.i, t.j), l.id).toBe(true); }
    const ids = [...SAIL_LAUNCHES, ...GLIDE_LAUNCHES].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('name the four waters of the card (Bagmati, Bishnumati, Taudaha, Rani Pokhari) and the three hill launches', () => {
    expect(new Set(SAIL_LAUNCHES.map((l) => l.water))).toEqual(new Set(['Bagmati', 'Bishnumati', 'Taudaha', 'Rani Pokhari']));
    expect(SAIL_LAUNCHES.some((l) => l.id === 'pashupati')).toBe(true);
    expect(GLIDE_LAUNCHES.map((l) => l.id)).toEqual(['chandragiri', 'phulchowki', 'nagarkot']);
  });

  it('sorts by distance from the player and formats it', () => {
    const at = launchXZ(SAIL_LAUNCHES.find((l) => l.id === 'taudaha')!);
    const near = nearestLaunches(SAIL_LAUNCHES, at);
    expect(near[0]!.launch.id).toBe('taudaha');
    expect(near[0]!.distance).toBeLessThan(1);
    for (let i = 1; i < near.length; i++) expect(near[i]!.distance).toBeGreaterThanOrEqual(near[i - 1]!.distance);
    expect(formatLaunchDistance(840)).toBe('840 m');
    expect(formatLaunchDistance(3240)).toBe('3.2 km');
  });
});

describe('waterStart', () => {
  it('snaps to the nearest water and faces downstream on a river', () => {
    const w = new WaterField();
    const tris: number[] = [];
    for (let i = -15; i < 15; i++) tris.push(...rect(-9, i * 20, 9, i * 20 + 20));
    w.setTile('r', new Float32Array(tris));
    w.outlet = { x: 0, z: 1e5 };
    const s = waterStart(w, { x: 80, z: 0 })!;
    expect(Math.abs(s.x)).toBeLessThan(10);
    expect(w.contains(s.x, s.z)).toBe(true);
    expect(Math.cos(s.yaw)).toBeGreaterThan(0.9); // toward +z, with the current
    w.outlet = { x: 0, z: -1e5 };
    expect(Math.cos(waterStart(w, { x: 80, z: 0 })!.yaw)).toBeLessThan(-0.9);
  });

  it('finds nothing where no water is loaded', () => {
    expect(waterStart(new WaterField(), { x: 0, z: 0 })).toBeUndefined();
    const w = new WaterField(); w.setTile('a', new Float32Array(rect(0, 0, 10, 10)));
    expect(waterStart(w, { x: 900, z: 900 })).toBeUndefined();
  });

  it('faces along the long side of a lake with no current', () => {
    const w = new WaterField(); w.setTile('l', new Float32Array(rect(-100, -30, 100, 30)));
    const s = waterStart(w, { x: 0, z: 0 })!;
    expect(Math.abs(Math.sin(s.yaw))).toBeGreaterThan(0.9); // along x
  });
});

describe('downhillYaw', () => {
  it('faces down the slope', () => {
    expect(downhillYaw({ x: 0, z: 0.4 })).toBeCloseTo(Math.PI, 6); // rising toward +z: down is -z
    expect(downhillYaw({ x: 0.4, z: 0 })).toBeCloseTo(-Math.PI / 2, 6);
    expect(downhillYaw({ x: 0, z: 0 }, 1.2)).toBe(1.2);
  });
});
