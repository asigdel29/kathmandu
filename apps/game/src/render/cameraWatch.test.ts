import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DrawGate, SETTLE_MS } from './drawGate.ts';
import { CameraWatch } from './cameraWatch.ts';

const cam = () => new THREE.PerspectiveCamera(40, 16 / 9, 1, 1000);

describe('CameraWatch', () => {
  it('reports the first look, then nothing while the camera stands still', () => {
    const c = cam();
    const w = new CameraWatch(c);
    expect(w.moved()).toBe(true);
    expect(w.moved()).toBe(false);
    expect(w.moved()).toBe(false);
  });

  it('sees a pan, a turn, a tilt, a zoom and a lens change', () => {
    const c = cam();
    const w = new CameraWatch(c);
    w.moved();
    c.position.x += 1; expect(w.moved()).toBe(true); expect(w.moved()).toBe(false);
    c.position.y -= 0.5; expect(w.moved()).toBe(true); expect(w.moved()).toBe(false);
    c.rotateY(0.01); expect(w.moved()).toBe(true); expect(w.moved()).toBe(false);
    c.rotateX(0.01); expect(w.moved()).toBe(true); expect(w.moved()).toBe(false);
    c.fov = 41; expect(w.moved()).toBe(true); expect(w.moved()).toBe(false);
    c.zoom = 1.2; expect(w.moved()).toBe(true); expect(w.moved()).toBe(false);
  });

  it('keeps a held screen drawing while a glide coasts, and lets it stop once the glide ends', () => {
    const c = cam();
    const w = new CameraWatch(c);
    const gate = new DrawGate();
    const FRAME = 16;
    let now = 1_000;
    // The world is held (paused) from t = 0 and has settled.
    gate.shouldDraw(now, { hidden: false, held: true });
    now += SETTLE_MS + 100;
    w.moved();
    expect(gate.shouldDraw(now, { hidden: false, held: true })).toBe(false);
    // A drag is released: the camera coasts for 90 frames (about 1.4 s), slowing each frame.
    let vx = 20;
    let drawn = 0;
    for (let i = 0; i < 90; i++) {
      now += FRAME;
      c.position.x += vx; vx *= 0.95;
      if (w.moved()) gate.poke(now, 400);
      if (gate.shouldDraw(now, { hidden: false, held: true })) drawn++;
    }
    expect(drawn).toBe(90); // a moving camera never freezes
    // Then it rests: after the redraw window nothing is drawn again.
    now += 500;
    expect(w.moved()).toBe(false);
    expect(gate.shouldDraw(now, { hidden: false, held: true })).toBe(false);
  });
});
