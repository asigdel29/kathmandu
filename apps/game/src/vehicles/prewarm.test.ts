import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { VehicleTunings, VehicleType } from '@ktm/schema';
import vehiclesJson from '../../../../world/vehicles.json';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { onPrint } from '../paper/lib/paperkit-2d.js';
import { hasVehicleTemplate, instantiateVariant, prepareVehicle, prewarmVehicles, vehiclesPreparing } from './paperVehicle.ts';

const tunings = VehicleTunings.parse(vehiclesJson).vehicles;
const fresh = (): PaperTextures => paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
beforeAll(installCanvas);

/** A hash of every printed face under a vehicle: the bytes of each material's map and glow, in scene order. */
function printHash(root: THREE.Object3D): string {
  let h = 2166136261 >>> 0, n = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
      for (const tex of [(m as THREE.MeshLambertMaterial).map, (m as THREE.MeshLambertMaterial).emissiveMap]) {
        const img = tex?.image as { getContext?: (k: string) => CanvasRenderingContext2D | null; width: number; height: number } | undefined;
        const g = img?.getContext?.('2d');
        if (!g) continue;
        const data = g.getImageData(0, 0, img!.width, img!.height).data;
        for (let i = 0; i < data.length; i += 3) h = Math.imul(h ^ data[i]!, 16777619) >>> 0;
        n++;
      }
    }
  });
  return `${n}:${h}`;
}

describe('vehicle cards printed where there is no print worker', () => {
  it('are printed a card per slice of the main thread, and make the vehicle they make on the spot', async () => {
    const paper = fresh();
    let slices = 0;
    await prepareVehicle('taxi', 1, paper, tunings.taxi, () => { slices++; return Promise.resolve(); });
    expect(hasVehicleTemplate('taxi', 1, paper)).toBe(true);
    expect(slices).toBeGreaterThan(1); // the taxi is some thirty cards, a slice of drawing at a time: never one long task
    expect(printHash(instantiateVariant('taxi', 1, paper, tunings.taxi).root)).toBe(printHash(instantiateVariant('taxi', 1, fresh(), tunings.taxi).root));
  }, 120_000);

  it('are printed once for a vehicle asked for twice while it prints', async () => {
    let cards = 0;
    onPrint(() => { cards++; });
    try {
      const paper = fresh();
      const a = prepareVehicle('scooter', 0, paper, tunings.scooter), b = prepareVehicle('scooter', 0, paper, tunings.scooter);
      await vehiclesPreparing(paper);
      await Promise.all([a, b]);
      const once = cards;
      cards = 0;
      await prepareVehicle('scooter', 0, fresh(), tunings.scooter);
      expect(once).toBeGreaterThan(0);
      expect(once).toBe(cards);
    } finally { onPrint(null); }
  }, 120_000);

  it('are prewarmed one vehicle after another, each in slices', async () => {
    const paper = fresh();
    const types = ['scooter', 'delivery'] as VehicleType[];
    const built = () => types.reduce((n, t) => n + Number(hasVehicleTemplate(t, 0, paper)) + Number(hasVehicleTemplate(t, 1, paper)), 0);
    const seen: number[] = [];
    await prewarmVehicles(paper, tunings, types, () => { seen.push(built()); return Promise.resolve(); });
    expect(built()).toBe(4);
    for (let i = 1; i < seen.length; i++) expect(seen[i]! - seen[i - 1]!).toBeLessThanOrEqual(1); // never two vehicles built in one task
    expect(seen.length).toBeGreaterThanOrEqual(4);
  }, 120_000);
});
