import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Input } from './Input.ts';
import { KeyMap } from './keymap.ts';
import { STEER_RESPONSE, THROTTLE_RESPONSE } from '../vehicles/driveMath.ts';

/** A key press as the window delivers it. */
function press(win: EventTarget, code: string): void {
  const e = new Event('keydown') as Event & { code: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean };
  Object.assign(e, { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false });
  win.dispatchEvent(e);
}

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

  it('holds the jump key from its press to its release, past the end of the frame', () => {
    expect(input.jumpHeld).toBe(false);
    press(win, 'Space');
    expect(input.jumpPressed).toBe(true);
    expect(input.jumpHeld).toBe(true);
    input.endFrame();
    expect(input.jumpPressed).toBe(false);
    expect(input.jumpHeld).toBe(true);
    const up = new Event('keyup') as Event & { code: string };
    up.code = 'Space';
    win.dispatchEvent(up);
    expect(input.jumpHeld).toBe(false);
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

  it('steers and drives a vehicle through the response curves, in the same call that reads the keys', () => {
    input.analog.x = 0.5;
    input.analog.throttle = -0.25;
    const a = input.driveAxes();
    expect(a.steer).toBeCloseTo(-(0.5 ** STEER_RESPONSE), 6); // + is left; finer near the centre
    expect(a.throttle).toBeCloseTo(-(0.25 ** THROTTLE_RESPONSE), 6);
    expect(a.handbrake).toBe(false);
    input.analog.x = 1;
    input.analog.throttle = 1;
    const full = input.driveAxes();
    expect(full.steer).toBe(-1); // full travel is full travel
    expect(full.throttle).toBe(1);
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
describe('Input.lastDevice (the device the prompts name)', () => {
  let win: EventTarget;
  let input: Input;
  const event = (type: string, o: Record<string, unknown>): Event => {
    const e = new Event(type);
    Object.assign(e, { repeat: false, ctrlKey: false, metaKey: false, altKey: false });
    for (const [k, v] of Object.entries(o)) Object.defineProperty(e, k, { value: v });
    return e;
  };
  beforeEach(() => {
    win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', new EventTarget());
    input = new Input({ addEventListener() {} } as unknown as HTMLElement);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('starts on the keys with a fine pointer, and a key of the keyboard keeps it there', () => {
    expect(input.lastDevice).toBe('key');
    input.lastDevice = 'pad';
    win.dispatchEvent(event('keydown', { code: 'KeyW', isTrusted: true }));
    expect(input.lastDevice).toBe('key');
  });
  it('a key event the pad or the touch layout sends (not trusted) leaves the device as it is', () => {
    input.lastDevice = 'pad';
    win.dispatchEvent(event('keydown', { code: 'KeyE', isTrusted: false }));
    expect(input.lastDevice).toBe('pad');
    expect(input.interactPressed).toBe(true);
  });
  it('a finger on the screen is touch, a mouse press is the keys again', () => {
    win.dispatchEvent(event('pointerdown', { pointerType: 'touch' }));
    expect(input.lastDevice).toBe('touch');
    win.dispatchEvent(event('pointerdown', { pointerType: 'mouse' }));
    expect(input.lastDevice).toBe('key');
  });
});

describe('Input with a remapped key', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('a remapped action answers to the new key and not to the old key', () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', new EventTarget());
    const keys = new KeyMap();
    const input = new Input({ addEventListener() {} } as unknown as HTMLElement, keys);
    expect(keys.set('jump', 'KeyK')).toBe(true);
    press(win, 'Space');
    expect(input.jumpPressed).toBe(false);
    press(win, 'KeyK');
    expect(input.jumpPressed).toBe(true);
    expect(input.jumpHeld).toBe(true);
    const up = new Event('keyup') as Event & { code: string };
    up.code = 'KeyK';
    win.dispatchEvent(up);
    expect(input.jumpHeld).toBe(false);
  });
});
