/**
 * The first-run steps (move, turn the view, enter a vehicle): the step model, the control each device shows, and the one HUD
 * tag that shows the step still to do. A step is done when the player does the action, so the tag reads the game, not the
 * keys. Its code comes with the interface's late chunk (`late/controlsKit.ts`).
 */
import { keymap } from '../input/keymap.ts';
import type { FirstStep } from '../state/Save.ts';
import type { Device, Prompt } from './actionPrompt.ts';
import { h } from './Cards.ts';
import { lang, num, t } from './strings.late.ts';

export type { FirstStep };

const ORDER: readonly FirstStep[] = ['move', 'look', 'enter'];
/** Walking this far is a move, metres; on the map camera, this share of the view's distance. */
const MOVED_M = 1;
const MOVED_SHARE = 0.05;
/** Turning the view this far is a look, degrees. */
const TURNED_DEG = 15;
/** A frame that carries the player farther than this is a jump (a teleport, a hand-off), not a move. */
const JUMP_M = 3;
/** A step on show this long in play, over all visits, seconds, is not wanted: the tag goes for good. */
export const STEP_LIMIT_S = 180;

/** The step after `step` when the player did `done`; any other action changes nothing. Undefined: all steps are done. */
export function advanceStep(step: FirstStep | undefined, done: FirstStep): FirstStep | undefined {
  return step === done ? ORDER[ORDER.indexOf(step) + 1] : step;
}

/** The step's words and the control to use on this device. `near`: on foot with a vehicle in reach. */
export function stepHint(step: FirstStep, mode: 'explore' | 'walk', device: Device, near: boolean): Prompt {
  const map = mode === 'explore';
  const key = (code: string, cap: string) => keymap.capOf(code, cap);
  if (step === 'move') {
    if (device === 'touch') return { control: '', text: t(map ? 'step.moveMap' : 'step.moveStick') };
    const control = device === 'pad' ? t('step.stickL') : ['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((c) => key(c, c.slice(3))).join(' ');
    return { control, text: t('step.move') };
  }
  if (step === 'look') {
    if (device === 'touch') return { control: '', text: t(map ? 'step.lookTwist' : 'step.lookDrag') };
    const control = device === 'pad' ? t('step.stickR') : map ? `${key('KeyQ', 'Q')} ${key('KeyE', 'E')}` : key('KeyQ', 'Q');
    return { control, text: t('step.look') };
  }
  const inReach = near && !map;
  if (device === 'touch') return { control: '', text: inReach ? t('step.enterNear') : t('step.enterPick', { go: t('dp.go') }) };
  if (inReach) return { control: device === 'pad' ? 'A' : key('KeyE', 'E'), text: t('step.enter') };
  return { control: device === 'pad' ? 'D-pad ↑ ↓' : key('KeyG', 'G'), text: t('step.enter') };
}

/** Every move of the thumbs, as the controls card of a touch screen lists them. */
export function touchMoves(): string[] {
  return [t('step.moveStick'), t('step.moveMap'), t('step.lookDrag'), t('step.lookTwist'), t('step.enterNear'), t('step.enterPick', { go: t('dp.go') })];
}

/** The moment the game is in, as the steps read it: where the player (or the map view) is and where the camera looks. */
export interface StepMoment {
  mode: 'explore' | 'walk' | 'drive' | 'sail' | 'fly';
  x: number;
  z: number;
  /** The camera's heading, degrees. */
  heading: number;
  /** The map camera's distance, metres. */
  dist: number;
  near: boolean;
}

/** The tag on the HUD. `show` runs every frame; it writes to the page only on a change and never animates. */
export class FirstStepTag {
  private readonly count = h('span', { class: 'count' });
  private readonly key = h('span', { class: 'key' });
  private readonly what = h('span', { class: 'what' });
  readonly el = h('div', { class: 'tag step', role: 'status', hidden: '' }, this.count, this.key, this.what);
  /** The last moment in which the player could move and look, and what he has done of the step since it began. */
  private last: StepMoment | undefined;
  private moved = 0;
  private turned = 0;
  private seen: unknown[] = [];
  private shown: number;

  /** `step`: the one still to do (undefined: none). `done` hears each step as it changes, for the save. */
  constructor(parent: HTMLElement, private step: FirstStep | undefined, private readonly done: (next: FirstStep | undefined) => void, shownS = 0) {
    this.shown = shownS;
    parent.prepend(this.el);
    // a key the player changed prints at once
    keymap.onChange(() => { this.seen = []; });
  }

  /** How long the step on show has been on the screen in play, seconds (for the save). */
  get shownS(): number { return this.shown; }

  /** The moment (undefined: the world takes no input now, e.g. a menu is open), the device the player used last and the frame's time. */
  show(m: StepMoment | undefined, device: Device, dt: number): void {
    if (this.step && m) this.watch(m);
    else this.last = undefined;
    const onFoot = m?.mode === 'walk' || m?.mode === 'explore';
    // a frame longer than a second is a stall, not play
    if (this.step && onFoot && (this.shown += Math.min(dt, 1)) >= STEP_LIMIT_S) {
      this.step = undefined;
      this.done(undefined);
    }
    const at = this.step && onFoot ? m : undefined;
    const next = [at && this.step, at?.mode, at?.near, device, lang()];
    if (next.every((v, i) => v === this.seen[i])) return;
    this.seen = next;
    this.el.hidden = !at;
    if (!at) return;
    const hint = stepHint(this.step!, at.mode as 'explore' | 'walk', device, at.near);
    this.count.textContent = `${num(ORDER.indexOf(this.step!) + 1)}/${num(ORDER.length)}`;
    this.key.textContent = hint.control;
    this.key.hidden = hint.control === '';
    this.what.textContent = hint.text;
  }

  /** Add this frame's movement and turn, and finish the step when the player has done it (a vehicle or a boat counts, the glider not). */
  private watch(m: StepMoment): void {
    const onFoot = m.mode === 'walk' || m.mode === 'explore';
    if (!onFoot) {
      this.last = undefined;
      if (m.mode !== 'fly') this.finish('enter');
      return;
    }
    const last = this.last;
    this.last = { ...m };
    if (!last || last.mode !== m.mode) return;
    const d = Math.hypot(m.x - last.x, m.z - last.z);
    if (m.mode === 'explore') this.moved += d / m.dist;
    else if (d < JUMP_M) this.moved += d;
    this.turned += Math.abs(((m.heading - last.heading + 540) % 360) - 180);
    if (this.moved >= (m.mode === 'explore' ? MOVED_SHARE : MOVED_M)) this.finish('move');
    if (this.turned >= TURNED_DEG) this.finish('look');
  }

  /** The player did this action: move on if it is the step on show, and count the next step from here. */
  private finish(action: FirstStep): void {
    const next = advanceStep(this.step, action);
    if (next === this.step) return;
    this.step = next;
    this.moved = this.turned = this.shown = 0;
    this.done(next);
  }
}
