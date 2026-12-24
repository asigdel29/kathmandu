import * as THREE from 'three';
import { latency } from '../perf/latency.ts';
import { keymap as gameKeys, type KeyMap } from './keymap.ts';
import { responseCurve, STEER_RESPONSE, THROTTLE_RESPONSE } from '../vehicles/driveMath.ts';
import type { ControlsKeyEvent } from './KeyLatch.ts';
import type { Device } from '../ui/actionPrompt.ts';

const DIGITS = ['Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'];
export const TRACKED = new Set(['KeyG', 'KeyB', 'KeyT', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'Space', 'KeyE', 'KeyP', 'KeyM', 'KeyH', 'KeyN', 'KeyJ', 'KeyF', 'KeyQ', 'KeyR', 'KeyV', 'PageUp', 'PageDown', 'Home', 'Backspace', ...DIGITS]);
/** One-shot keys read every frame rather than by a physics step, so they are cleared every frame. */
const PER_FRAME = ['KeyG', 'KeyB', 'KeyT', 'KeyP', 'KeyM', 'KeyH', 'KeyN', 'KeyJ', 'KeyF', 'KeyV', 'Home', 'Backspace', ...DIGITS];

export interface DriveAxes { throttle: number; steer: number; handbrake: boolean }

/** A value held to full travel either way. */
const unit = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);

export class Input {
  readonly lookDelta = { x: 0, y: 0 };
  /** Wheel movement this frame, pixels (positive = toward the user): tilts the diorama camera. */
  wheelDelta = 0;
  /** A scripted walk direction on the page (the capture hook's walkPath); overrides the keys while set. */
  steer: { x: number; z: number } | null = null;
  /** When set, driveAxes() holds full throttle regardless of the keys (scripted checks). */
  autodrive = false;
  /**
   * The analog controls of a gamepad and the touch stick, read with the keys in `moveVector` and `driveAxes`: `x` right and `y`
   * forward (-1 to 1) move the walker and steer, `throttle` (-1 to 1) drives. Whatever owns a device writes them; zero at rest.
   */
  readonly analog = { x: 0, y: 0, throttle: 0 };
  /**
   * Reads the devices that have no events (a gamepad is polled). The game calls it at the start of a frame, before anything
   * reads the state, so a stick lands in the frame it is read in. Unset until the controls' code has loaded.
   */
  poll: (() => void) | undefined;
  /**
   * The device the player used last, for the prompts: a key of the keyboard or a mouse press is `key`, a finger is `touch`;
   * the gamepad's reader sets `pad` (its buttons arrive as key events the page sends, which are not trusted, so they leave this as it is).
   * On a touch screen (a coarse pointer) there are no keys to name, so what counts as `key` elsewhere is `touch` there.
   */
  lastDevice: Device;
  /** The device a trusted key or a mouse press stands for on this screen. */
  private readonly keyDevice: Device = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'key';
  private axes: DriveAxes = { throttle: 0, steer: 0, handbrake: false };
  private down = new Set<string>();
  private pressed = new Set<string>();
  private locked = false;
  private fwd = new THREE.Vector3();
  private out = new THREE.Vector3();

  /**
   * `keys`: the player's key map. The game reads the codes of the actions (`KeyW`, `Space`, ...) whatever keys they are bound to:
   * a key pressed is turned into its action's code here, and a key an action has left answers to nothing.
   */
  constructor(private canvas: HTMLElement, readonly keys: KeyMap = gameKeys) {
    this.lastDevice = this.keyDevice;
    window.addEventListener('keydown', (e) => {
      const t0 = performance.now();
      if (e.isTrusted) this.lastDevice = this.keyDevice;
      const code = this.codeOf(e);
      if (code === undefined || !TRACKED.has(code) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (code === 'Space' || code === 'Backspace' || code.startsWith('Arrow') || code.startsWith('Page') || code === 'Home' || code !== e.code) e.preventDefault();
      if (!e.repeat && !this.down.has(code)) this.pressed.add(code);
      this.down.add(code);
      latency.input('key', e.timeStamp, t0);
    });
    window.addEventListener('keyup', (e) => { const t0 = performance.now(); const code = this.codeOf(e); if (code !== undefined) this.down.delete(code); latency.input('key', e.timeStamp, t0); });
    window.addEventListener('pointerdown', (e) => { this.lastDevice = e.pointerType === 'touch' ? 'touch' : this.keyDevice; }, { capture: true, passive: true });
    // a binding changed while a key was held: let go of everything, so no action stays down
    this.keys.onChange(() => { this.down.clear(); this.pressed.clear(); });
    window.addEventListener('blur', () => { this.down.clear(); });
    canvas.addEventListener('click', () => { if (this.lockEnabled && !this.locked) void canvas.requestPointerLock(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.canvas; });
    // passive: ExploreInput's listener on the same canvas is the one that cancels the wheel (so a pinch does not zoom the page)
    canvas.addEventListener('wheel', (e) => { const t0 = performance.now(); this.wheelDelta += e.deltaY; latency.input('wheel', e.timeStamp, t0); }, { passive: true });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const t0 = performance.now();
      this.lookDelta.x += e.movementX;
      this.lookDelta.y += e.movementY;
      latency.input('drag', e.timeStamp, t0);
    }, { passive: true });
  }

  /** The code the game reads for a key event: a keyboard key goes through the key map, a pad or touch button already names its action. */
  private codeOf(e: ControlsKeyEvent): string | undefined { return e.fromControls ? e.code : this.keys.logical(e.code); }

  /** Whether a click on the canvas locks the mouse (Walk turns the camera with it; Explore drags, so it stays free). */
  lockEnabled = true;
  /**
   * Keys that stay pressed from frame to frame until whatever reads them exists (a part of the game that is still loading):
   * a press made before then is kept, not lost. The game adds a key here while its reader is missing and removes it when the reader is up.
   */
  readonly carry = new Set<string>();
  /** A key is held. */
  isDown(code: string): boolean { return this.down.has(code); }
  /** A key went down since the last frame ended. */
  wasPressed(code: string): boolean { return this.pressed.has(code); }
  /** Forget a pressed key (the camera took it). */
  consume(code: string): void { this.pressed.delete(code); }

  get run(): boolean { return this.down.has('ShiftLeft'); }
  get jumpPressed(): boolean { return this.pressed.has('Space'); }
  /** The jump key is down now (the keyboard, the pad's bumper and the touch button all hold the same key): a jump is cut short when it is not. */
  get jumpHeld(): boolean { return this.down.has('Space'); }
  get interactPressed(): boolean { return this.pressed.has('KeyE'); }
  get pausePressed(): boolean { return this.pressed.has('KeyP'); }
  get mapPressed(): boolean { return this.pressed.has('KeyM'); }
  /** G: open or close the Drive picker. */
  get drivePickerPressed(): boolean { return this.pressed.has('KeyG'); }
  get hornPressed(): boolean { return this.pressed.has('KeyH'); }
  /** N toggles sound (M is reserved for the map). */
  get mutePressed(): boolean { return this.pressed.has('KeyN'); }
  /** J: open or close the mission list. */
  get journalPressed(): boolean { return this.pressed.has('KeyJ'); }
  /** F: take a photo (mission photo steps). */
  get photoPressed(): boolean { return this.pressed.has('KeyF'); }
  /** B and T: open or close the Sail and Fly pickers (G is Drive's; V is the camera's Walk / Exit). */
  get sailPickerPressed(): boolean { return this.pressed.has('KeyB'); }
  get flyPickerPressed(): boolean { return this.pressed.has('KeyT'); }
  /** Backspace: abandon the active mission (from the list). */
  get abandonPressed(): boolean { return this.pressed.has('Backspace'); }
  /** The digit key pressed this frame, 0-9. */
  digitPressed(): number | undefined {
    const i = DIGITS.findIndex((d) => this.pressed.has(d));
    return i < 0 ? undefined : i;
  }
  get pointerLocked(): boolean { return this.locked; }

  /** Give the mouse back, e.g. while the map screen is open. */
  releasePointer(): void { if (this.locked) document.exitPointerLock(); }

  /** Camera-relative unit vector on the XZ plane; zero when no movement key is held and the stick is at rest. */
  moveVector(camera: THREE.Camera): THREE.Vector3 {
    if (this.steer) { this.out.set(this.steer.x, 0, this.steer.z); return this.out.lengthSq() > 0 ? this.out.normalize() : this.out; }
    const f = (this.down.has('KeyW') || this.down.has('ArrowUp') ? 1 : 0) - (this.down.has('KeyS') || this.down.has('ArrowDown') ? 1 : 0) + this.analog.y;
    const s = (this.down.has('KeyD') || this.down.has('ArrowRight') ? 1 : 0) - (this.down.has('KeyA') || this.down.has('ArrowLeft') ? 1 : 0) + this.analog.x;
    this.out.set(0, 0, 0);
    if (f === 0 && s === 0) return this.out;
    camera.getWorldDirection(this.fwd);
    this.fwd.y = 0;
    if (this.fwd.lengthSq() < 1e-8) this.fwd.set(0, 0, -1);
    this.fwd.normalize();
    // right = forward x up = (-fz, 0, fx)
    this.out.set(this.fwd.x * f - this.fwd.z * s, 0, this.fwd.z * f + this.fwd.x * s);
    return this.out.lengthSq() > 0 ? this.out.normalize() : this.out;
  }

  /** Vehicle controls: W/S throttle (S brakes, then reverses), A/D steer (+ = left), Space handbrake; the analog throttle and stick add to the keys, through their response curves (`driveMath.ts`). */
  driveAxes(): DriveAxes {
    const a = this.axes;
    a.throttle = this.autodrive ? 1 : unit((this.down.has('KeyW') || this.down.has('ArrowUp') ? 1 : 0) - (this.down.has('KeyS') || this.down.has('ArrowDown') ? 1 : 0) + responseCurve(this.analog.throttle, THROTTLE_RESPONSE));
    a.steer = unit((this.down.has('KeyA') || this.down.has('ArrowLeft') ? 1 : 0) - (this.down.has('KeyD') || this.down.has('ArrowRight') ? 1 : 0) - responseCurve(this.analog.x, STEER_RESPONSE));
    a.handbrake = !this.autodrive && this.down.has('Space');
    return a;
  }

  /** Clear per-frame state: look deltas and one-shot presses. keepPresses carries the presses over when no physics step consumed them. */
  endFrame(keepPresses = false): void {
    this.lookDelta.x = 0;
    this.lookDelta.y = 0;
    this.wheelDelta = 0;
    const kept = this.carry.size === 0 ? [] : [...this.carry].filter((k) => this.pressed.has(k));
    if (!keepPresses) this.pressed.clear();
    else for (const k of PER_FRAME) this.pressed.delete(k); // pause, map, horn, mute and the mission keys are read every frame, not by a physics step
    for (const k of kept) this.pressed.add(k);
  }
}
