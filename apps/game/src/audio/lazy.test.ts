import { expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { LazyAudio, type AudioLoader } from './lazy.ts';
import type { AudioFrame, AudioState } from './Audio.ts';

const frame = { position: { x: 0, y: 0, z: 0 }, zone: 'old-core', driving: false, speedMs: 0, temples: [], horn: false } as unknown as AudioFrame;

/** A stand-in for the real module: records what the facade asks of it. */
function fake() {
  const state: AudioState = { started: false, muted: false, loaded: 0, ambience: 'traffic', weights: { market: 0, traffic: 1, wind: 0 }, bellIn: 30, bells: 0 };
  const calls: string[] = [];
  const real = {
    state,
    armOnGesture: vi.fn(),
    start: vi.fn(async () => { state.started = true; }),
    toggleMute: vi.fn(() => { state.muted = !state.muted; return state.muted; }),
    update: vi.fn(() => { calls.push('update'); }),
  };
  const sync = vi.fn();
  const load: AudioLoader = vi.fn(async () => ({ create: () => real, temples: () => ({ all: [] as THREE.Vector3[], sync }) }));
  return { real, load, calls, sync };
}

it('starts playing on the first gesture and not before', async () => {
  const f = fake();
  const target = new EventTarget();
  const a = new LazyAudio(f.load);
  a.armOnGesture(target);
  expect(f.load).not.toHaveBeenCalled();
  expect(a.state.started).toBe(false);
  target.dispatchEvent(new Event('keydown'));
  await vi.waitFor(() => expect(a.state.started).toBe(true));
  expect(f.load).toHaveBeenCalledTimes(1);
  target.dispatchEvent(new Event('pointerdown'));
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.real.start).toHaveBeenCalledTimes(1);
});

it('prepares the engine ahead of the gesture without starting it or asking for any sound file', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  await a.prepare();
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.real.start).not.toHaveBeenCalled();
  expect(a.state.started).toBe(false);
  a.update(0.016, frame);
  expect(f.calls).toEqual(['update']);
  await a.start();
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(a.state.started).toBe(true);
});

it('loads the module once however many times it is started', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  await Promise.all([a.start(), a.start()]);
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.real.start).toHaveBeenCalledTimes(1);
});

it('keeps a mute pressed before the module arrived, and hands it over', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  expect(a.toggleMute()).toBe(true);
  expect(a.state.muted).toBe(true);
  await a.start();
  expect(a.state.muted).toBe(true);
  expect(f.real.state.muted).toBe(true);
  expect(a.toggleMute()).toBe(false);
  expect(a.state.muted).toBe(false);
});

it('ignores frames until the module is there, then forwards them', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  a.update(0.016, frame);
  expect(f.calls).toEqual([]);
  await a.start();
  a.update(0.016, frame);
  expect(f.calls).toEqual(['update']);
});

it('computes the temple bell sources only once audio is there', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  a.syncTemples([]);
  expect(f.sync).not.toHaveBeenCalled();
  expect(a.temples).toEqual([]);
  await a.start();
  a.syncTemples([]);
  expect(f.sync).toHaveBeenCalledTimes(1);
});
