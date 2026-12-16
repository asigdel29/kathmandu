/**
 * Which input device the player used last: the keyboard and mouse, a gamepad, or a finger. The prompt shows the control of
 * that device.
 */
import { describe, expect, it } from 'vitest';
import { DeviceWatch } from './DeviceWatch.ts';
import { newPadFrame } from './padMap.ts';

/** A page stand-in that keeps the listeners, so a test can send events. */
function page(): { target: EventTarget; send(type: string, init: Record<string, unknown>): void } {
  const target = new EventTarget();
  return {
    target,
    send(type, init) {
      const e = new Event(type);
      for (const [k, v] of Object.entries(init)) Object.defineProperty(e, k, { value: v });
      target.dispatchEvent(e);
    },
  };
}

describe('DeviceWatch', () => {
  it('starts with the device the page is made for', () => {
    expect(new DeviceWatch(new EventTarget(), false).device).toBe('keys');
    expect(new DeviceWatch(new EventTarget(), true).device).toBe('touch');
  });

  it('follows the device used last', () => {
    const p = page();
    const watch = new DeviceWatch(p.target, false);
    watch.readPad({ ...newPadFrame(), moveX: 1 });
    expect(watch.device).toBe('pad');
    p.send('keydown', { isTrusted: true });
    expect(watch.device).toBe('keys');
    p.send('pointerdown', { isTrusted: true, pointerType: 'touch' });
    expect(watch.device).toBe('touch');
    p.send('pointerdown', { isTrusted: true, pointerType: 'mouse' });
    expect(watch.device).toBe('keys');
  });

  it('does not take the key events that a gamepad or a touch button sends for the keyboard', () => {
    const p = page();
    const watch = new DeviceWatch(p.target, false);
    watch.readPad({ ...newPadFrame(), keys: ['KeyE'] });
    p.send('keydown', { isTrusted: false });
    expect(watch.device).toBe('pad');
  });

  it('does not let a held button or stick take the prompt back from a newer input', () => {
    const p = page();
    const watch = new DeviceWatch(p.target, true);
    const pad = newPadFrame();
    watch.readPad(pad);
    expect(watch.device).toBe('touch');
    pad.keys.push('KeyE');
    watch.readPad(pad);
    expect(watch.device).toBe('pad');
    p.send('keydown', { isTrusted: true });
    watch.readPad(pad);
    expect(watch.device).toBe('keys');
    pad.lookX = 0.7;
    watch.readPad(pad);
    expect(watch.device).toBe('pad');
    p.send('pointerdown', { isTrusted: true, pointerType: 'touch' });
    pad.keys.length = 0;
    watch.readPad(pad);
    expect(watch.device).toBe('touch');
    pad.keys.push('KeyH');
    watch.readPad(pad);
    expect(watch.device).toBe('pad');
    watch.readPad(undefined);
    expect(watch.device).toBe('touch');
  });

  it('ignores keyboard auto-repeat and restores the keyboard after a pad disconnects', () => {
    const p = page();
    const watch = new DeviceWatch(p.target, false);
    const pad = newPadFrame();
    pad.throttle = 0.5;
    watch.readPad(pad);
    p.send('keydown', { isTrusted: true, repeat: true });
    expect(watch.device).toBe('pad');
    watch.readPad(undefined);
    expect(watch.device).toBe('keys');
    watch.readPad(pad);
    expect(watch.device).toBe('pad');
  });

  it('ignores small stick drift but notices a new direction without a neutral frame', () => {
    const p = page();
    const watch = new DeviceWatch(p.target, true);
    const pad = newPadFrame();
    pad.moveY = 0.5;
    watch.readPad(pad);
    p.send('keydown', { isTrusted: true });
    pad.moveY = 0.51;
    watch.readPad(pad);
    expect(watch.device).toBe('keys');
    pad.moveY = -0.5;
    watch.readPad(pad);
    expect(watch.device).toBe('pad');
    watch.readPad(undefined);
    expect(watch.device).toBe('keys');
  });
});
