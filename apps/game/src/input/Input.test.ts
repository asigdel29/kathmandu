import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Input } from './Input.ts';

/** Send the same key from the keyboard or either virtual control. */
function key(win: EventTarget, type: 'keydown' | 'keyup', code: string, gameDevice?: 'pad' | 'touch', repeat = false): void {
  win.dispatchEvent(Object.assign(new Event(type), { code, repeat, gameDevice }));
}

/** A single keyboard press. */
const press = (win: EventTarget, code: string): void => key(win, 'keydown', code);

describe('Input.carry (keys kept until their reader exists)', () => {
  let win: EventTarget;
  let input: Input;
  beforeEach(() => {
    win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', new EventTarget());
    const canvas = { addEventListener() {} } as unknown as HTMLElement;
    input = new Input(canvas);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('accepts a new press from a different device while the first still holds the action', () => {
    key(win, 'keydown', 'KeyE', 'pad');
    expect(input.interactPressed).toBe(true);
    input.endFrame();
    press(win, 'KeyE');
    expect(input.interactPressed).toBe(true);
    input.endFrame();
    key(win, 'keyup', 'KeyE', 'pad');
    expect(input.isDown('KeyE')).toBe(true);
    key(win, 'keydown', 'KeyE', undefined, true);
    expect(input.interactPressed).toBe(false);
    key(win, 'keyup', 'KeyE');
    expect(input.isDown('KeyE')).toBe(false);
  });

  it('keeps a touch control held when a pad releases the same key, until release or blur', () => {
    key(win, 'keydown', 'Space', 'touch');
    key(win, 'keydown', 'Space', 'pad');
    key(win, 'keyup', 'Space', 'pad');
    expect(input.isDown('Space')).toBe(true);
    key(win, 'keyup', 'Space', 'touch');
    expect(input.isDown('Space')).toBe(false);
    key(win, 'keydown', 'Space', 'touch');
    press(win, 'Space');
    win.dispatchEvent(new Event('blur'));
    expect(input.isDown('Space')).toBe(false);
  });

  it('drops a one-shot key at the end of the frame by default', () => {
    press(win, 'KeyG');
    expect(input.drivePickerPressed).toBe(true);
    input.endFrame();
    expect(input.drivePickerPressed).toBe(false);
  });

  it('keeps a carried key through every frame until it is released from the carry', () => {
    input.carry.add('KeyG');
    press(win, 'KeyG');
    for (let i = 0; i < 5; i++) { input.endFrame(); input.endFrame(true); }
    expect(input.drivePickerPressed).toBe(true);
    input.carry.delete('KeyG');
    input.endFrame();
    expect(input.drivePickerPressed).toBe(false);
  });

  it('does not keep keys that are not carried, and carries only the ones that were pressed', () => {
    input.carry.add('KeyM');
    press(win, 'KeyB');
    input.endFrame();
    expect(input.sailPickerPressed).toBe(false);
    expect(input.mapPressed).toBe(false);
    press(win, 'KeyM');
    input.endFrame();
    expect(input.mapPressed).toBe(true);
  });
});

describe('Input.analog (a stick, a trigger: the same path as the keys)', () => {
  let win: EventTarget;
  let input: Input;
  beforeEach(() => {
    win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', new EventTarget());
    const canvas = { addEventListener() {} } as unknown as HTMLElement;
    input = new Input(canvas);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('moves the walker like the keys do: forward is where the camera looks, right is to its right', () => {
    const camera = new THREE.PerspectiveCamera(); // looks down -z
    camera.updateMatrixWorld();
    input.analog.y = 0.4;
    const forward = input.moveVector(camera).clone();
    expect(forward.x).toBeCloseTo(0, 6);
    expect(forward.z).toBeCloseTo(-1, 6);
    input.analog.y = 0;
    input.analog.x = -0.4;
    const left = input.moveVector(camera).clone();
    expect(left.x).toBeCloseTo(-1, 6);
    expect(left.z).toBeCloseTo(0, 6);
  });

  it('stands still with the stick at rest', () => {
    expect(input.moveVector(new THREE.PerspectiveCamera()).lengthSq()).toBe(0);
  });

  it('steers and drives a vehicle in proportion, in the same call that reads the keys', () => {
    input.analog.x = 0.5;
    input.analog.throttle = -0.25;
    const a = input.driveAxes();
    expect(a.steer).toBeCloseTo(-0.5, 6); // + is left
    expect(a.throttle).toBeCloseTo(-0.25, 6);
    expect(a.handbrake).toBe(false);
  });

  it('adds to the keys and never passes full travel', () => {
    press(win, 'KeyW');
    press(win, 'KeyA');
    input.analog.throttle = 1;
    input.analog.x = -1;
    const a = input.driveAxes();
    expect(a.throttle).toBe(1);
    expect(a.steer).toBe(1);
  });

  it('leaves the scripted full throttle alone', () => {
    input.autodrive = true;
    input.analog.throttle = -1;
    expect(input.driveAxes().throttle).toBe(1);
  });
});
