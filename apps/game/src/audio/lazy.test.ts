import { expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { type AudioEngine, type AudioLoader, LazyAudio } from './lazy.ts';
import type { AudioFrame, AudioState, PaperGesture } from './Audio.ts';

const frame = { t: 0, position: { x: 0, y: 0, z: 0 }, yaw: 0, zone: 'old-core', driving: false, speedMs: 0, temples: [], horn: false, night: 0 } as unknown as AudioFrame;
const gesture: PaperGesture = { key: 'x14_y17', up: true, x: 1, z: 2, size: 1 };

/** A stand-in for the real module: records what the facade asks of it. */
function fake() {
  const state: AudioState = { started: false, muted: false, loaded: 0, night: 0, flaps: 0, steps: 0, notes: 0, bells: 0, wings: 0, rumble: 0, knocks: 0, impacts: 0, impact: 0 };
  const calls: string[] = [];
  const real = {
    state, record: false,
    start: vi.fn(async () => { state.started = true; }),
    prime: vi.fn(() => { calls.push('prime'); }),
    warm: vi.fn(async () => { calls.push('warm'); }),
    toggleMute: vi.fn(() => { state.muted = !state.muted; return state.muted; }),
    update: vi.fn(() => { calls.push('update'); }),
    gesture: vi.fn(() => { calls.push('gesture'); }),
    restart: vi.fn(() => { calls.push('restart'); }),
    renderStems: vi.fn(async () => ({ sampleRate: 48000, duration: 1, from: 0, flapCount: 0, knocks: [], paperWavB64: null, musicWavB64: null })),
    door: vi.fn(() => { calls.push('door'); }),
    impact: vi.fn(() => { calls.push('impact'); }),
  } satisfies AudioEngine;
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

it('opens the device ahead of the first gesture without starting to play', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  await a.prime();
  expect(f.real.prime).toHaveBeenCalledTimes(1);
  expect(f.real.start).not.toHaveBeenCalled();
  expect(a.state.started).toBe(false);
  await a.start();
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.real.start).toHaveBeenCalledTimes(1);
});

it('prepares the engine without starting it', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  await a.prepare();
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.real.start).not.toHaveBeenCalled();
  expect(a.state.started).toBe(false);
  a.update(frame);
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

it('drops frames and gestures until the module is there, then forwards them', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  a.update(frame);
  a.gesture(gesture);
  expect(f.calls).toEqual([]);
  await a.start();
  a.update(frame);
  a.gesture(gesture);
  expect(f.calls).toEqual(['update', 'gesture']);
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

it("holds the capture hook's record and restart until the engine exists", async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  a.record = true;
  a.restart({ x: 1, z: 2, yaw: 0 });
  expect(a.record).toBe(true);
  await a.prepare();
  expect(f.real.record).toBe(true);
  expect(f.real.restart).toHaveBeenCalledWith({ x: 1, z: 2, yaw: 0 });
  a.record = false;
  expect(f.real.record).toBe(false);
  a.restart();
  expect(f.real.restart).toHaveBeenCalledTimes(2);
});

it('loads the engine to render the stems of a logged run', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  const r = await a.renderStems(4, 1);
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.real.renderStems).toHaveBeenCalledWith(4, 1);
  expect(r.sampleRate).toBe(48000);
});

it('warms the sound assets behind the loading screen without starting to play', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  await a.warm();
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.real.warm).toHaveBeenCalledTimes(1);
  expect(f.real.start).not.toHaveBeenCalled();
  expect(a.state.started).toBe(false);
});

it('hands a door and a crash to the engine once it is there, and drops them before (nothing is audible then)', async () => {
  const f = fake();
  const a = new LazyAudio(f.load);
  a.door('enter'); a.impact(0.5);
  await a.prepare();
  expect(f.calls).toEqual([]);
  a.door('exit'); a.impact(0.7);
  expect(f.real.door).toHaveBeenCalledWith('exit');
  expect(f.real.impact).toHaveBeenCalledWith(0.7);
});
