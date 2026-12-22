import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyVariantSelect, batchGeometry, packSheets, sheetUv } from './propBatch.ts';

describe('packing the variants of a kind onto sheets', () => {
  it('puts small atlases on one sheet, side by side, with a gutter, and none overlap', () => {
    const { slots, sheets } = packSheets([{ w: 300, h: 200 }, { w: 300, h: 100 }, { w: 200, h: 200 }], 1024, 8);
    expect(sheets).toHaveLength(1);
    expect(new Set(slots.map((s) => s.sheet))).toEqual(new Set([0]));
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i]!, b = slots[j]!;
      const apart = a.x + a.w + 8 <= b.x || b.x + b.w + 8 <= a.x || a.y + a.h + 8 <= b.y || b.y + b.h + 8 <= a.y;
      expect(apart).toBe(true);
    }
    for (const s of slots) { expect(s.x + s.w).toBeLessThanOrEqual(sheets[0]!.w); expect(s.y + s.h).toBeLessThanOrEqual(sheets[0]!.h); }
  });

  it('starts another sheet when one is full, and never makes a sheet wider or taller than the limit', () => {
    const sizes = Array.from({ length: 6 }, () => ({ w: 900, h: 900 }));
    const { slots, sheets } = packSheets(sizes, 2048, 8);
    expect(sheets.length).toBeGreaterThan(1);
    for (const s of sheets) { expect(s.w).toBeLessThanOrEqual(2048); expect(s.h).toBeLessThanOrEqual(2048); }
    expect(slots.every((s) => s.sheet < sheets.length)).toBe(true);
  });

  it('gives an atlas larger than the limit a sheet of its own, at its own size', () => {
    const { slots, sheets } = packSheets([{ w: 100, h: 100 }, { w: 5000, h: 300 }], 4096, 8);
    const big = slots[1]!;
    expect(big.sheet).not.toBe(slots[0]!.sheet);
    expect(sheets[big.sheet]!.w).toBeGreaterThanOrEqual(5000);
  });
});

describe('a variant on a sheet', () => {
  it('maps the corners of its own atlas onto its region of the sheet (v up, as a canvas texture is flipped)', () => {
    const slot = { sheet: 0, x: 100, y: 50, w: 200, h: 100 };
    expect(sheetUv(0, 1, slot, 1000, 500)).toEqual([0.1, 0.9]); // the variant's top-left is the region's top-left
    const [u, v] = sheetUv(1, 0, slot, 1000, 500);
    expect(u).toBeCloseTo(0.3, 9); expect(v).toBeCloseTo(0.7, 9); // its bottom-right
  });

  it('merges the variants into one geometry, each vertex marked with its variant, uvs moved onto the sheet', () => {
    const quad = (): THREE.BufferGeometry => {
      const g = new THREE.PlaneGeometry(1, 1).toNonIndexed();
      g.setAttribute('uv1', g.getAttribute('uv').clone());
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
      return g;
    };
    const a = quad(), b = quad();
    const geo = batchGeometry([a, b], [{ sheet: 0, x: 0, y: 0, w: 50, h: 50 }, { sheet: 0, x: 50, y: 0, w: 50, h: 50 }], 100, 50);
    const n = a.getAttribute('position').count;
    expect(geo.getAttribute('position').count).toBe(2 * n);
    const sel = geo.getAttribute('pvSel');
    expect(sel.getX(0)).toBe(0);
    expect(sel.getX(n)).toBe(1);
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < n; i++) expect(uv.getX(i)).toBeLessThanOrEqual(0.5 + 1e-9);
    for (let i = n; i < 2 * n; i++) expect(uv.getX(i)).toBeGreaterThanOrEqual(0.5 - 1e-9);
    // the paper's relief reads the card's own coordinates: those are kept as they were
    expect(Array.from(geo.getAttribute('uv1').array.slice(0, 2 * n))).toEqual(Array.from(a.getAttribute('uv1').array));
    expect(geo.boundingSphere).not.toBeNull();
  });
});

describe('the variant select', () => {
  it('collapses the vertices of every variant but the instance\'s own, in the camera pass and in the shadow pass', () => {
    const m = new THREE.MeshLambertMaterial();
    let before = 0;
    m.onBeforeCompile = () => { before++; };
    applyVariantSelect(m);
    const shader = { uniforms: {}, vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}', fragmentShader: '' };
    m.onBeforeCompile(shader as never, undefined as never);
    expect(before).toBe(1); // what the material did before is kept (the wind, the turn to the lens)
    expect(shader.vertexShader).toContain('attribute float pvSel');
    expect(shader.vertexShader).toContain('attribute float iPv');
    expect(shader.vertexShader.indexOf('iPv )')).toBeGreaterThan(shader.vertexShader.indexOf('#include <project_vertex>'));
    expect(m.customProgramCacheKey()).toContain('pvsel');
    const d = new THREE.MeshDepthMaterial();
    applyVariantSelect(d);
    const s2 = { uniforms: {}, vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}', fragmentShader: '' };
    d.onBeforeCompile(s2 as never, undefined as never);
    expect(s2.vertexShader).toContain('gl_Position');
  });
});
