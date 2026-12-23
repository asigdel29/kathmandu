import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { VehicleTunings, VehicleType } from '@ktm/schema';
import vehiclesJson from '../../../../world/vehicles.json';
import { installCanvas } from '../paper/buildings/testing.ts';
import { paperTextures, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import { SHADOW_DISTANCE_M } from '../paper/look.ts';
import { driverClone, instantiateVariant, setRoll, setWheels } from './paperVehicle.ts';
import { FAR_PX, FULL_PX, HIDE_PX, SHOW_PX, attachLod, castsShadow, focalPx, nextLevel, projectedPx, setLevel, setShadow, VEHICLE_SHADOW_M, type LodLevel } from './vehicleLod.ts';

const tunings = VehicleTunings.parse(vehiclesJson).vehicles;
const fresh = (): PaperTextures => paperTextures({ capabilities: { getMaxAnisotropy: () => 1 } } as unknown as THREE.WebGLRenderer, { size: 64 });
beforeAll(installCanvas);

/** The draw calls a root costs in the camera pass and in the shadow pass, as the renderer counts them (visible meshes, one per group). */
function draws(root: THREE.Object3D): { camera: number; shadow: number } {
  let camera = 0, shadow = 0;
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh) { const n = Array.isArray(m.material) ? Math.max(1, m.geometry.groups.length) : 1; camera += n; if (m.castShadow) shadow += n; }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return { camera, shadow };
}

/** Every visible triangle under a root, in its frame, as sorted vertex keys (what the picture is made of). */
function triangles(root: THREE.Object3D): string[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), rel = new THREE.Matrix4(), v = new THREE.Vector3();
  const out: string[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && o.parent?.name !== 'seatFrame' && !isUnder(o, 'seatFrame')) {
      rel.multiplyMatrices(inv, m.matrixWorld);
      const pos = m.geometry.getAttribute('position'), uv = m.geometry.getAttribute('uv');
      const idx = m.geometry.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i++) {
        const k = idx ? idx.getX(i) : i;
        v.fromBufferAttribute(pos, k).applyMatrix4(rel);
        out.push(`${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)},${uv.getX(k).toFixed(4)},${uv.getY(k).toFixed(4)}`);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out.sort();
}
const isUnder = (o: THREE.Object3D, name: string): boolean => o.parent !== null && (o.parent.name === name || isUnder(o.parent, name));

describe('the level of detail of a traffic vehicle', () => {
  it('draws it in full while it is large on screen, as one mesh past that, and not at all once it is a few pixels', () => {
    let level: LodLevel = 'full';
    const step = (px: number) => (level = nextLevel(level, px));
    expect(step(FULL_PX + 1)).toBe('full');
    expect(step(FAR_PX - 0.1)).toBe('far');
    // the bands overlap, so a vehicle on the line does not flicker between two levels
    expect(step(FAR_PX + 1)).toBe('far');
    expect(step(FULL_PX + 0.1)).toBe('full');
    expect(step(HIDE_PX - 0.1)).toBe('off'); // a jump from full straight to off (a camera cut)
    expect(step(HIDE_PX + 0.1)).toBe('off');
    expect(step(SHOW_PX + 0.1)).toBe('far');
    expect(step(1e6)).toBe('full');
    expect(FULL_PX).toBeGreaterThan(FAR_PX);
    expect(FAR_PX).toBeGreaterThan(SHOW_PX);
    expect(SHOW_PX).toBeGreaterThan(HIDE_PX);
  });

  it('measures the screen size of a vehicle from its length, its distance and the lens', () => {
    const f = focalPx(40, 1080);
    expect(f).toBeCloseTo(540 / Math.tan((20 * Math.PI) / 180), 6);
    expect(projectedPx(4, 100, f)).toBeCloseTo((4 * f) / 100, 9);
    expect(projectedPx(4, 0, f)).toBe(Infinity);
    // a taxi on a 1080-pixel screen: drawn in full within some tens of metres, hidden only far beyond the aerial view's reach
    expect(nextLevel('full', projectedPx(tunings.taxi.length, 40, f))).toBe('full');
    expect(nextLevel('full', projectedPx(tunings.taxi.length, 200, f))).toBe('far');
    expect(nextLevel('far', projectedPx(tunings.taxi.length, 900, f))).toBe('far');
  });

  it('throws a shadow up to the shadow distance, and stops a little past it', () => {
    expect(castsShadow(true, SHADOW_DISTANCE_M - 1)).toBe(true);
    expect(castsShadow(true, SHADOW_DISTANCE_M + 1)).toBe(true);
    expect(castsShadow(true, SHADOW_DISTANCE_M * 1.2)).toBe(false);
    expect(castsShadow(false, SHADOW_DISTANCE_M + 1)).toBe(false);
    expect(castsShadow(false, SHADOW_DISTANCE_M - 1)).toBe(true);
  });

  it('keeps its shadow distance equal to the look\'s', () => {
    expect(VEHICLE_SHADOW_M).toBe(SHADOW_DISTANCE_M);
  });
});

describe('a traffic vehicle far away', () => {
  it('costs at most two draws in the camera pass and none in the shadow pass, for every type', () => {
    const paper = fresh();
    for (const type of VehicleType.options) {
      const rig = instantiateVariant(type, 0, paper, tunings[type]);
      rig.seatFrame.add(driverClone(type === 'motorbike' || type === 'scooter' || type === 'delivery' ? 'rider' : 'kurta', type === 'motorbike' || type === 'scooter' || type === 'delivery' ? 'bike' : 'car', paper, !['motorbike', 'scooter', 'delivery'].includes(type)));
      const lod = attachLod(rig)!;
      expect(lod, type).toBeDefined();
      const full = draws(rig.root);
      expect(full.camera, type).toBe(2 + rig.wheels.length); // the body sheet, one card per wheel and the driver
      setLevel(rig, lod, 'far');
      expect(draws(rig.root).camera, type).toBe(2); // the body with its wheels as one mesh, and the driver
      setShadow(lod, false);
      expect(draws(rig.root).shadow, type).toBe(0);
      setShadow(lod, true);
      expect(full.shadow, type).toBeGreaterThan(0);
      expect(draws(rig.root).shadow, type).toBe(2);
      setLevel(rig, lod, 'full');
      expect(draws(rig.root), type).toEqual(full);
    }
  }, 120_000);

  it('draws the same triangles with the same print as the vehicle standing still in full, so the switch does not show', () => {
    const paper = fresh();
    for (const type of ['taxi', 'tractor', 'motorbike'] as const) {
      const rig = instantiateVariant(type, 1, paper, tunings[type]);
      const lod = attachLod(rig)!;
      const still = triangles(rig.root);
      // in traffic, a vehicle in full turns its wheels and rolls; going far, it is drawn as it stands still
      setWheels(rig, 0.3, 2); setRoll(rig, 0.04);
      setLevel(rig, lod, 'far');
      expect(rig.tilt.rotation.z, type).toBe(0);
      expect(triangles(rig.root), type).toEqual(still);
    }
  }, 120_000);

  it('shares the merged mesh between the vehicles of one variant', () => {
    const paper = fresh();
    const a = instantiateVariant('bus', 0, paper, tunings.bus), b = instantiateVariant('bus', 0, paper, tunings.bus);
    const la = attachLod(a)!, lb = attachLod(b)!;
    expect(la.far.length).toBe(1);
    expect(la.far[0]!.geometry).toBe(lb.far[0]!.geometry);
    expect(la.far[0]!.material).toBe(lb.far[0]!.material);
    expect(la.far[0]!.visible).toBe(false); // a new vehicle is drawn in full
  });

  it('is stepped over by the walk of the scene\'s matrices, but for its root, its far mesh and its driver', () => {
    const paper = fresh();
    const proto = THREE.Object3D.prototype.updateMatrixWorld;
    let visits = 0;
    const count = function (this: THREE.Object3D, force?: boolean) { visits++; return proto.call(this, force); };
    for (const type of ['taxi', 'bus', 'motorbike', 'tractor'] as const) {
      const bike = type === 'motorbike';
      const rig = instantiateVariant(type, 0, paper, tunings[type]);
      rig.seatFrame.add(driverClone(bike ? 'rider' : 'kurta', bike ? 'bike' : 'car', paper, !bike));
      const scene = new THREE.Scene();
      scene.add(rig.root);
      const lod = attachLod(rig)!;
      const nodes = (o: THREE.Object3D) => { let n = 0; o.traverse(() => n++); return n; };
      const walk = () => { visits = 0; THREE.Object3D.prototype.updateMatrixWorld = count; try { scene.updateMatrixWorld(); } finally { THREE.Object3D.prototype.updateMatrixWorld = proto; } return visits; };
      const full = walk();
      expect(full, type).toBe(nodes(scene));
      setLevel(rig, lod, 'far');
      // driven on: the root moves and turns, and what is drawn far is where it would be in full
      rig.root.position.set(12, 0.5, -30); rig.root.rotation.y = 0.7;
      const far = walk();
      const driver = nodes(rig.seatFrame);
      expect(far, type).toBeLessThanOrEqual(1 /* scene */ + 1 /* root */ + lod.far.length + 1 /* tilt */ + driver);
      expect(far, type).toBeLessThan(full / 3);
      const want = new THREE.Matrix4();
      for (const m of lod.far) expect(m.matrixWorld.toArray(), type).toEqual(want.multiplyMatrices(rig.root.matrixWorld, m.matrix).toArray());
      const seat = rig.seatFrame.children[0]!;
      const fresh2 = seat.matrixWorld.clone();
      scene.updateMatrixWorld(true);
      expect(seat.matrixWorld.toArray(), type).toEqual(fresh2.toArray()); // the driver sat where a full walk puts him
      // in full again, every card is walked and stands where the root now is
      setLevel(rig, lod, 'full');
      expect(walk(), type).toBe(full);
      const card = lod.near[0]!;
      const at = card.matrixWorld.clone();
      card.updateWorldMatrix(true, false);
      expect(at.toArray(), type).toEqual(card.matrixWorld.toArray());
    }
  });
});
