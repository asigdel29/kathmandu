import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FollowCamera } from './FollowCamera.ts';
import { shakeOnImpacts } from './impactShake.ts';
import { ImpactBus } from '../vehicles/impactBus.ts';

const hit = (strength: number) => ({ strength, x: 0, z: 0, t: 0 });

describe('the camera shake listens to the impact event', () => {
  it('an impact adds its strength to the chase camera\'s trauma', () => {
    const bus = new ImpactBus();
    const follow = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    shakeOnImpacts(bus, follow);
    bus.emit(hit(0.4));
    expect(follow.trauma).toBeCloseTo(0.4, 9);
    bus.emit(hit(0.9));
    expect(follow.trauma).toBe(1); // the trauma stays at most 1
  });

  it('the trauma is added even with the shake switched off: the camera\'s shakeScale keeps it still', () => {
    const bus = new ImpactBus();
    const follow = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    follow.shakeScale = 0;
    shakeOnImpacts(bus, follow);
    bus.emit(hit(0.5));
    expect(follow.trauma).toBeCloseTo(0.5, 9);
  });

  it('the returned function stops the shake listening', () => {
    const bus = new ImpactBus();
    const follow = new FollowCamera(new THREE.PerspectiveCamera(), 'follow');
    const stop = shakeOnImpacts(bus, follow);
    stop();
    bus.emit(hit(0.5));
    expect(follow.trauma).toBe(0);
    expect(bus.count).toBe(1);
  });
});
