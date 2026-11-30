import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nearestSource, templeCentroids, TempleSources } from './temples.ts';

describe('templeCentroids', () => {
  it('returns one centroid per temple and ignores other styles', () => {
    const pos: number[] = []; const sty: number[] = [];
    const add = (x: number, y: number, z: number, s: number) => { pos.push(x, y, z); sty.push(s); };
    // temple A around (102, 5, 102), temple B around (305, 0, 405), plus a brick house (style 0)
    add(101, 0, 101, 6); add(103, 10, 103, 6); add(101, 0, 103, 6); add(103, 10, 101, 6);
    add(304, 0, 404, 6); add(306, 0, 406, 6);
    add(200, 0, 200, 0); add(210, 0, 210, 0);
    const c = templeCentroids(pos, sty, 6, 20).sort((a, b) => a.x - b.x);
    expect(c).toHaveLength(2);
    expect(c[0]).toEqual({ x: 102, y: 5, z: 102 });
    expect(c[1]).toEqual({ x: 305, y: 0, z: 405 });
    expect(templeCentroids([0, 0, 0], [0])).toEqual([]);
  });
});

describe('TempleSources', () => {
  const tile = (id: string, ox: number, style: number) => {
    const group = new THREE.Group(); group.position.set(ox, 0, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([1, 0, 1, 3, 10, 3], 3));
    g.setAttribute('_style', new THREE.Float32BufferAttribute([style, style], 1));
    const mesh = new THREE.Mesh(g); group.add(mesh);
    return { id, buildings: [mesh] };
  };
  it('collects world-space sources per tile and drops unloaded tiles', () => {
    const t = new TempleSources();
    t.sync([tile('a', 800, 6), tile('b', 0, 0)]);
    expect(t.all).toHaveLength(1);
    expect(t.all[0]!.toArray()).toEqual([802, 5, 2]);
    t.sync([tile('b', 0, 0)]);
    expect(t.all).toHaveLength(0);
    t.sync([{ id: 'c', buildings: undefined }]);
    expect(t.all).toHaveLength(0);
  });
  it('reads interleaved position attributes as loaded from glb', () => {
    const t = new TempleSources();
    const g = new THREE.BufferGeometry();
    // xyz + one padding float per vertex, as a strided glb buffer view
    const buf = new THREE.InterleavedBuffer(new Float32Array([1, 0, 1, 9, 3, 10, 3, 9]), 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
    g.setAttribute('_style', new THREE.Float32BufferAttribute([6, 6], 1));
    t.sync([{ id: 'd', buildings: [new THREE.Mesh(g)] }]);
    expect(t.all.map((v) => v.toArray())).toEqual([[2, 5, 2]]);
  });
});

describe('nearestSource', () => {
  it('picks the nearest source within 80 m', () => {
    const s = [new THREE.Vector3(90, 0, 0), new THREE.Vector3(0, 0, 50), new THREE.Vector3(0, 0, -30)];
    expect(nearestSource({ x: 0, y: 0, z: 0 }, s)).toBe(s[2]);
    expect(nearestSource({ x: 0, y: 0, z: 0 }, [s[0]!])).toBeUndefined();
    expect(nearestSource({ x: 0, y: 0, z: 0 }, [])).toBeUndefined();
  });
});
