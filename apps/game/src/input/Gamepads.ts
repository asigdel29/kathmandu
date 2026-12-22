/**
 * Reads the connected gamepad once a frame. The Gamepad API has no events for sticks and buttons: the browser keeps a
 * snapshot and the page asks for it. A pad may be plugged in or pulled out at any time; with none connected a frame costs
 * one comparison.
 */
import { newPadFrame, type PadFrame, readPad } from './padMap.ts';

export class Gamepads {
  /** Whether any pad may be connected: set by the browser's connect and disconnect events, cleared when a read finds none. */
  private present: boolean;
  /** The reading handed out every frame (one object, written in place). */
  private readonly frame = newPadFrame();
  /** The pad of the last read (its rumble motors are the haptics' device); undefined with none. */
  current: Gamepad | undefined;

  constructor() {
    this.present = this.pick() !== undefined;
    // the handlers only note that the set of pads changed; the next frame's read looks at it
    window.addEventListener('gamepadconnected', () => { this.present = true; }, { passive: true });
    window.addEventListener('gamepaddisconnected', () => { this.present = true; }, { passive: true });
  }

  /** The pad to read: the first connected one with the standard layout, else the first connected one. */
  private pick(): Gamepad | undefined {
    if (typeof navigator.getGamepads !== 'function') return undefined;
    let fallback: Gamepad | undefined;
    for (const pad of navigator.getGamepads()) {
      if (!pad || !pad.connected) continue;
      if (pad.mapping === 'standard') return pad;
      fallback ??= pad;
    }
    return fallback;
  }

  /** What the pad asks for in this frame; undefined with no pad connected. `exploring`: the map camera is the active one. */
  read(exploring: boolean): PadFrame | undefined {
    if (!this.present) return (this.current = undefined);
    const pad = this.pick();
    this.current = pad;
    if (!pad) {
      this.present = false;
      return undefined;
    }
    return readPad(pad, exploring, this.frame);
  }
}
