import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input } from './Input.ts';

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
