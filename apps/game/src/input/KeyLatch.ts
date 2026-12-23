/**
 * Turns "these keys are held now" (a pad read every frame, the touch stick) into the key down and key up events the game
 * already listens for: one of each per press. The keys then take the path of the keyboard, with nothing new to read them.
 */

/** Sends one key event to the page. */
export type KeyEmit = (type: 'keydown' | 'keyup', code: string) => void;

/** A key event of the pad or the touch layout: its code names the action, so the player's key map does not apply to it. */
export type ControlsKeyEvent = KeyboardEvent & { fromControls?: boolean };

/** A key event as the keyboard sends it: the listeners of the game (and of its cards) read it as a key, `Input` as its action. */
export const sendKey: KeyEmit = (type, code) => {
  const e: ControlsKeyEvent = new KeyboardEvent(type, { code, bubbles: true, cancelable: true });
  e.fromControls = true;
  document.body.dispatchEvent(e);
};

export class KeyLatch {
  /** The keys this latch holds down now. */
  private readonly held = new Set<string>();

  constructor(private readonly emit: KeyEmit) {}

  /** How many keys are held. */
  get size(): number { return this.held.size; }

  /** The keys held now: a key new to the list goes down, a key no longer in it goes up. */
  set(codes: readonly string[]): void {
    if (codes.length === 0 && this.held.size === 0) return;
    for (const code of this.held) {
      if (codes.includes(code)) continue;
      this.held.delete(code);
      this.emit('keyup', code);
    }
    for (const code of codes) {
      if (this.held.has(code)) continue;
      this.held.add(code);
      this.emit('keydown', code);
    }
  }
}
