import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { salvage } from './contextLoss.ts';
import { watchContext } from './contextWatch.ts';

class FakeCanvas {
  private fns = new Map<string, (e: Event) => void>();
  addEventListener(type: string, fn: (e: Event) => void): void { this.fns.set(type, fn); }
  removeEventListener(type: string): void { this.fns.delete(type); }
  fire(type: string): Event { const e = new Event(type, { cancelable: true }); this.fns.get(type)?.(e); return e; }
  has(type: string): boolean { return this.fns.has(type); }
}

describe('watchContext', () => {
  it('asks to keep the context (so the browser can give it back) and calls lost, then restored', () => {
    const canvas = new FakeCanvas();
    const calls: string[] = [];
    const stop = watchContext(canvas, { lost: () => calls.push('lost'), restored: () => calls.push('restored') });
    const e = canvas.fire('webglcontextlost');
    expect(e.defaultPrevented).toBe(true);
    canvas.fire('webglcontextrestored');
    expect(calls).toEqual(['lost', 'restored']);
    stop();
    expect(canvas.has('webglcontextlost')).toBe(false);
  });
  it('calls lost once for a repeated event', () => {
    const canvas = new FakeCanvas();
    let lost = 0;
    watchContext(canvas, { lost: () => { lost++; }, restored: () => {} });
    canvas.fire('webglcontextlost'); canvas.fire('webglcontextlost');
    expect(lost).toBe(1);
  });
});

describe('salvage', () => {
  it('hides a mesh whose buffers were given back and blanks a texture whose pixels were given back', () => {
    const scene = new THREE.Scene();
    const kept = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.DataTexture(new Uint8Array(4), 1, 1) }));
    const freedGeo = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(9), 3);
    (pos as unknown as { array: unknown }).array = null;
    freedGeo.setAttribute('position', pos);
    const gone = new THREE.Mesh(freedGeo, new THREE.MeshBasicMaterial());
    const closed = { width: 0, height: 0, close() {} };
    const bitmapTex = new THREE.Texture(closed as unknown as HTMLImageElement);
    const markedTex = new THREE.Texture();
    markedTex.userData.cpuFreed = true;
    const shader = new THREE.ShaderMaterial({ uniforms: { uMask: { value: markedTex } } });
    const masked = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshBasicMaterial({ map: bitmapTex }), shader]);
    scene.add(kept, gone, masked);
    const blank = { width: 1, height: 1 };
    const v0 = bitmapTex.version;
    const backdrop = new THREE.Scene();
    const rangeGeo = new THREE.BufferGeometry();
    rangeGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(3), 1));
    (rangeGeo.getIndex() as unknown as { array: unknown }).array = null;
    const range = new THREE.Mesh(rangeGeo, new THREE.MeshBasicMaterial());
    backdrop.add(range);
    const r = salvage([scene, backdrop], () => blank as unknown as HTMLCanvasElement);
    expect(r).toEqual({ hidden: 2, blanked: 2 });
    // an emptied mesh draws nothing, whatever a cull later does with its visibility
    expect(gone.geometry.getAttribute('position')).toBeUndefined();
    expect(range.geometry.getIndex()).toBeNull();
    expect(kept.geometry.getAttribute('position')).toBeDefined();
    expect(bitmapTex.image).toBe(blank);
    expect(bitmapTex.version).toBeGreaterThan(v0);
    // a second pass finds nothing new
    expect(salvage([scene, backdrop], () => blank as unknown as HTMLCanvasElement)).toEqual({ hidden: 0, blanked: 0 });
  });
  it('finds nothing in a scene that keeps its CPU copies', () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    expect(salvage([scene], () => ({}) as HTMLCanvasElement)).toEqual({ hidden: 0, blanked: 0 });
  });
});
