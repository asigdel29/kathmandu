import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Input } from './Input.ts';
import { KeyLatch, sendKey } from './KeyLatch.ts';
import { KeyMap } from './keymap.ts';
import { readPad } from './padMap.ts';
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

describe('Input.lastDevice on a touch screen', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('names no key: a keyboard and a mouse count as touch', () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', new EventTarget());
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const input = new Input({ addEventListener() {} } as unknown as HTMLElement);
    for (const [type, more] of [['keydown', { code: 'KeyW', isTrusted: true }], ['pointerdown', { pointerType: 'mouse' }]] as const) {
      const e = new Event(type);
      for (const [k, v] of Object.entries(more)) Object.defineProperty(e, k, { value: v });
      win.dispatchEvent(e);
      expect(input.lastDevice).toBe('touch');
    }
  });
});

describe('the pad and the touch layout with a remapped key', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('their button still does its action, and the key it was moved to does it too', () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { body: win }));
    vi.stubGlobal('KeyboardEvent', class extends Event {
      readonly code: string;
      readonly repeat = false;
      constructor(type: string, o: { code: string }) { super(type); this.code = o.code; }
    });
    const keys = new KeyMap({ enter: 'KeyI' });
    const input = new Input({ addEventListener() {} } as unknown as HTMLElement, keys);
    // the pad's A button, through the same latch the game uses
    const latch = new KeyLatch(sendKey);
    const a = { pressed: true, value: 1 };
    latch.set(readPad({ axes: [], buttons: [a] }, false).keys);
    expect(input.interactPressed, 'pad').toBe(true);
    latch.set([]);
    expect(input.isDown('KeyE')).toBe(false);
    input.endFrame();
    // the touch layout's Enter button sends its code straight through `sendKey`
    sendKey('keydown', 'KeyE');
    expect(input.interactPressed, 'touch').toBe(true);
    sendKey('keyup', 'KeyE');
    expect(input.isDown('KeyE')).toBe(false);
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
