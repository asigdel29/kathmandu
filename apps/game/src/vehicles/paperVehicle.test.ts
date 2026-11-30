import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { VehicleTunings, VehicleType } from '@ktm/schema';
import vehiclesJson from '../../../../world/vehicles.json';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { instantiateVariant, setRoll, vehicleTemplate } from './paperVehicle.ts';
import { seedAt, variantOf, vehicleSpec, type VariantIndex } from './vehicleSpec.ts';

const tunings = VehicleTunings.parse(vehiclesJson).vehicles;
const fresh = (): PaperTextures => paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
beforeAll(installCanvas);

/** A hash of every printed face under a vehicle: the bytes of each material's map, in scene order. */
function printHash(root: THREE.Object3D): string {
  let h = 2166136261 >>> 0, n = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
      const img = (m as THREE.MeshLambertMaterial).map?.image as { getContext?: (k: string) => CanvasRenderingContext2D | null; width: number; height: number } | undefined;
      const g = img?.getContext?.('2d');
      if (!g) continue;
      const data = g.getImageData(0, 0, img!.width, img!.height).data;
      for (let i = 0; i < data.length; i += 7) h = Math.imul(h ^ data[i]!, 16777619) >>> 0;
      n++;
    }
  });
  return `${n}:${h}`;
}

describe('paper vehicles', () => {
  it('builds every type and variant as a rig: tilt, seat node, one wheel pivot per visual wheel', () => {
    const paper = fresh();
    for (const type of VehicleType.options) {
      for (const variant of [0, 1] as VariantIndex[]) {
        const rig = instantiateVariant(type, variant, paper, tunings[type]);
        expect(rig.tilt.name, type).toBe('tilt');
        expect(rig.seatFrame.name, type).toBe('seatFrame');
        expect(rig.wheels.length, type).toBe(type === 'motorbike' ? 2 : tunings[type].wheels);
        expect(rig.spec.variant).toBe(variant);
      }
    }
  }, 30_000); // it prints every card of every vehicle: over 5 s on a busy machine

  it('prints the same bytes for the same type and seed, built twice on two separate sheets of paper', () => {
    for (const type of VehicleType.options) {
      const seed = seedAt(1234.5, -678.9);
      const a = printHash(vehicleTemplate(type, variantOf(seed), fresh(), tunings[type]));
      const b = printHash(vehicleTemplate(type, variantOf(seed), fresh(), tunings[type]));
      expect(b, type).toBe(a);
      expect(vehicleSpec(type, seed)).toEqual(vehicleSpec(type, seed));
    }
  });

  it('prints the two variants of a type differently', () => {
    for (const type of VehicleType.options) {
      const paper = fresh();
      expect(printHash(vehicleTemplate(type, 0, paper, tunings[type])), type).not.toBe(printHash(vehicleTemplate(type, 1, paper, tunings[type])));
    }
  });

  it('shares the geometry and materials of a template between its clones, so a traffic car costs no print', () => {
    const paper = fresh();
    const a = instantiateVariant('taxi', 0, paper, tunings.taxi), b = instantiateVariant('taxi', 0, paper, tunings.taxi);
    const meshes = (r: THREE.Object3D) => { const l: THREE.Mesh[] = []; r.traverse((o) => { if ((o as THREE.Mesh).isMesh) l.push(o as THREE.Mesh); }); return l; };
    const ma = meshes(a.root), mb = meshes(b.root);
    expect(ma.length).toBe(mb.length);
    ma.forEach((m, i) => {
      expect(m.geometry).toBe(mb[i]!.geometry);
      const x = ([] as THREE.Material[]).concat(m.material), y = ([] as THREE.Material[]).concat(mb[i]!.material);
      x.forEach((mat, j) => expect(mat).toBe(y[j]));
    });
  });

  it('rolls the body about the axle line by at most a few degrees', () => {
    const rig = instantiateVariant('taxi', 0, fresh(), tunings.taxi);
    setRoll(rig, 3 * Math.PI / 180);
    expect(rig.tilt.rotation.z).toBeCloseTo(3 * Math.PI / 180, 9);
    expect(rig.tilt.position.y).toBeCloseTo(tunings.taxi.wheelRadius, 9);
  });

  it('lights the lamp panes: head and tail glow materials are registered for the night', async () => {
    const { glowCount } = await import('../paper/glow.ts');
    const before = glowCount();
    const paper = fresh();
    vehicleTemplate('micro', 0, paper, tunings.micro);
    expect(glowCount()).toBeGreaterThan(before);
  });
});
