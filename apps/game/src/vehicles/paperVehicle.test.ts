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
        expect(rig.wheels.length, type).toBe(['motorbike', 'scooter', 'delivery'].includes(type) ? 2 : type === 'tractor' ? 6 : tunings[type].wheels);
        for (const w of rig.wheels) { expect(w.spinScale).toBeGreaterThanOrEqual(1); expect(w.drop).toBeGreaterThanOrEqual(0); }
        expect(rig.spec.variant).toBe(variant);
      }
    }
  }, 120_000); // prints every vehicle: about 6 s alone, much more on a loaded runner

  it('prints the same bytes for the same type and seed, built twice on two separate sheets of paper', () => {
    for (const type of VehicleType.options) {
      const seed = seedAt(1234.5, -678.9);
      const a = printHash(vehicleTemplate(type, variantOf(seed), fresh(), tunings[type]));
      const b = printHash(vehicleTemplate(type, variantOf(seed), fresh(), tunings[type]));
      expect(b, type).toBe(a);
      expect(vehicleSpec(type, seed)).toEqual(vehicleSpec(type, seed));
    }
  }, 120_000);

  it('prints the two variants of a type differently', () => {
    for (const type of VehicleType.options) {
      const paper = fresh();
      expect(printHash(vehicleTemplate(type, 0, paper, tunings[type])), type).not.toBe(printHash(vehicleTemplate(type, 1, paper, tunings[type])));
    }
  }, 120_000);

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

  it('lights the police pane blue and keeps each tractor disc on the ground by their own radius', () => {
    const paper = fresh();
    const cop = instantiateVariant('police', 0, paper, tunings.police);
    let blue = 0;
    const want = new THREE.Color('#6FA8FF');
    cop.root.traverse((o) => { for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) { const l = m as THREE.MeshLambertMaterial; if (l.emissiveMap && Math.abs(l.emissive.r - want.r) + Math.abs(l.emissive.g - want.g) + Math.abs(l.emissive.b - want.b) < 0.02) blue++; } });
    expect(blue).toBeGreaterThan(0);
    const tr = instantiateVariant('tractor', 0, paper, tunings.tractor);
    const R = tunings.tractor.wheelRadius;
    for (const w of tr.wheels) {
      const r = w.pivot.position.y;
      expect(w.drop).toBeCloseTo(R - r, 9);
      expect(w.spinScale).toBeCloseTo(R / r, 9);
    }
    expect(tr.wheels.some((w) => w.drop > 0.05)).toBe(true);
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
