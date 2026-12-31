/** Checks the far colour of the flat roofs: off near and on foot, full from 1.5 km, apart from the ground, and the same in the overview's painter. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import painter from '../../../../packages/pipeline/src/overview/paint.ts?raw';
import { fakePaper } from './landmarks/testkit.ts';
import { plainBuildingMaterial } from './buildings/material.ts';
import { PaperLook } from './look.ts';
import { FAR_ROOF } from './materials.ts';
import { PALETTE } from './palette.ts';

/** Perceived lightness (CIE L*, 0-100). */
const lightness = (hex: string): number => { const c = new THREE.Color(hex), y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return 116 * Math.cbrt(y) - 16; };

describe('flat roofs from far out', () => {
  it('turn with the distance of the free camera, and stay as they are on foot and near', () => {
    const key = new THREE.DirectionalLight();
    key.shadow.mapSize.set(1024, 1024);
    const look = Object.assign(Object.create(PaperLook.prototype), { back: new THREE.Vector3(), right: new THREE.Vector3(), lights: { key, fill: new THREE.DirectionalLight() }, dirCam: new THREE.Vector3(0, 1, 0), worldKey: false }) as PaperLook;
    const at = (d: number) => { look.follow(0, new THREE.Vector3(), d); return FAR_ROOF.value; };
    expect([0, 300, 700, 1500, 5000].map(at)).toEqual([0, 0, 0, 1, 1]);
    expect(at(1100)).toBeCloseTo(0.5);
  });
  it('stand a clear step under the ground', () => {
    expect(lightness(PALETTE.groundLight) - lightness(PALETTE.roofFar)).toBeGreaterThan(20);
  });
  it('have the same colour in the overview, so a tile that arrives does not change the town', () => {
    expect(painter).toContain(`FLAT = ['${PALETTE.roofFar}'`);
  });
  it('share one uniform with the plain card', () => {
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
    plainBuildingMaterial(fakePaper()).onBeforeCompile(shader as never, {} as never);
    expect(shader.uniforms.uFarRoof).toBe(FAR_ROOF);
    expect(shader.fragmentShader).toMatch(/c = mix\(.*uFarRoof \)/);
  });
});
