import type { HudView, ListView } from '../missions/MissionSystem.ts';
import { Card, h, pressable } from './Cards.ts';
import { CONTROLS, EXPLORE_CONTROLS, TOUCH_EXPLORE, TOUCH_WALK } from './controls.ts';
import { soundIcon } from './icons.ts';
import type { MissionCards } from './MissionCards.ts';
import type { Trigger } from './motion.ts';
import { cap, heading, sheet } from './parts.ts';

/** What the menus ask of the game. */
export interface MenuHandlers {
  /** Toggle the game clock's pause (the pause menu follows `paused`). */
  onTogglePause(): void;
  onToggleSound(): void;
}

export interface MenuState {
  paused: boolean;
  muted: boolean;
  /** "12:02", for the pause card's line. */
  clock: string;
  place: string;
  listOpen: boolean;
  list: ListView;
  mission: HudView | undefined;
}

/** The far range heights come from open data; its terms ask for this line (docs/credits.md). */
export const TERRAIN_CREDIT = 'Terrain: Mapzen/AWS Terrain Tiles. Map data: OpenStreetMap contributors.';

/**
 * The paper cards: the pause menu and the controls card, plus the mission cards once missions have loaded
 * (`attachMissions`). All of them are `Card`s, so each opens by the motion its trigger earns (motion.ts): keys are
 * instant, a pointer press tilts the card on its hinge and the first mission banner rises once.
 * State comes in through `sync()` every frame; a card only touches the DOM when something changed.
 */
export class PaperMenus {
  private pointerNext: Trigger | null = null;
  private missionCards?: MissionCards;

  private readonly pause: Card;
  private readonly pauseLine = h('p', { class: 'line' });
  private readonly soundBtn = h('button', { class: 'btn', type: 'button' });
  private soundMuted: boolean | undefined;

  private readonly controls: Card;
  /** Build the reference for this camera only when the player asks for it. */
  private camera: 'explore' | 'walk' = 'explore';

  /** The map camera and the chase camera use different gestures. */
  setCameraMode(mode: 'explore' | 'walk'): void {
    this.camera = mode;
  }
  constructor(root: HTMLElement, handlers: MenuHandlers) {
    // Pause menu.
    const resume = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: 'Resume' }), cap('P'));
    const controlsBtn = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Controls' }));
    const pauseHinge = h('div', { class: 'stack pause' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('विराम', 'Paused'), this.pauseLine, h('div', { class: 'menu' }, resume, controlsBtn, this.soundBtn), h('div', { class: 'foot credit' }, h('span', { text: TERRAIN_CREDIT }))));
    this.pause = new Card(h('div', { class: 'center', role: 'dialog', 'aria-label': 'Paused' }, pauseHinge), pauseHinge, 'top');
    pressable(resume, () => { this.pointerNext = 'pointer'; handlers.onTogglePause(); });
    pressable(this.soundBtn, () => handlers.onToggleSound());

    const grid = h('div', { class: 'grid', role: 'region', 'aria-label': 'Controls list', tabindex: '0' });
    const context = h('p', { class: 'line' });
    const gotIt = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: 'Got it' }), cap('Esc'));
    const front = h('div', { class: 'sheet front' }, heading('नियन्त्रण', 'Controls'), context, grid, h('div', { class: 'foot' }, gotIt));
    const controlsHinge = h('div', { class: 'stack controls' }, sheet('back2'), sheet('back1'), front);
    this.controls = new Card(h('div', { class: 'bottom', role: 'dialog', 'aria-label': 'Controls', 'aria-modal': 'true' }, controlsHinge), controlsHinge, 'bottom');
    root.append(this.pause.outer, this.controls.outer);

    controlsBtn.addEventListener('click', (e) => {
      const via = e.detail ? 'pointer' : 'key';
      const explore = this.camera === 'explore';
      const touch = matchMedia('(pointer: coarse)').matches;
      context.textContent = explore ? 'Explore' : 'Walk and rides';
      grid.classList.toggle('touch', touch);
      grid.replaceChildren(...controlRows(explore, touch));
      this.pause.set(false, via);
      this.controls.set(true, via);
      grid.scrollTop = 0;
      gotIt.focus({ preventScroll: true });
    });
    const dismiss = (via: Trigger): void => {
      this.controls.set(false, via);
      this.pause.set(true, via);
      if (via === 'key') controlsBtn.focus({ preventScroll: true });
    };
    gotIt.addEventListener('click', (e) => dismiss(e.detail ? 'pointer' : 'key'));
    // The reference belongs to Pause. Do not let P resume the game under it.
    addEventListener('keydown', (e: KeyboardEvent) => {
      if (!this.controls.isOpen) return;
      e.stopImmediatePropagation();
      if (e.code === 'Tab') {
        e.preventDefault();
        const next = document.activeElement === grid ? gotIt : grid;
        next.focus({ preventScroll: true });
        return;
      }
      if (e.code !== 'Escape' && e.code !== 'Enter') return;
      e.preventDefault();
      if (!e.repeat) dismiss('key');
    }, true);
    addEventListener('keydown', (e: KeyboardEvent) => {
      if (!e.repeat && !e.defaultPrevented && e.code === 'Escape') handlers.onTogglePause();
    });
  }

  /** Pointer presses on a button count as the trigger for the next card change (a short hinge tilt instead of an instant swap). */
  markPointer(): void { this.pointerNext = 'pointer'; }

  /** Add the mission cards (they are built after the first frame, with the missions). */
  attachMissions(cards: MissionCards): void { this.missionCards = cards; }

  /** Bring every card in line with the game (call once per frame). */
  sync(s: MenuState): void {
    const via = this.pointerNext ?? 'key';
    this.pointerNext = null;

    // Pause menu: shown while paused, except while the controls card (opened from it) is up.
    if (!s.paused && this.controls.isOpen) this.controls.set(false);
    const pauseShown = s.paused && !s.listOpen && !this.controls.isOpen;
    if (s.muted !== this.soundMuted) {
      this.soundMuted = s.muted;
      this.soundBtn.innerHTML = '';
      this.soundBtn.append(h('span', { class: 'ico', html: soundIcon(s.muted) }), h('span', { text: s.muted ? 'Sound: off' : 'Sound: on' }), cap('N'));
    }
    const line = `${s.clock}  ·  ${s.place}`;
    if (this.pauseLine.textContent !== line) this.pauseLine.textContent = line;
    this.pause.set(pauseShown, via);

    this.missionCards?.sync(via, { listOpen: s.listOpen, list: s.list, mission: s.mission });
  }
}

/** Show gestures on a phone, or key groups with their alternatives on a keyboard. */
function controlRows(explore: boolean, touch: boolean): HTMLElement[] {
  if (touch) return (explore ? TOUCH_EXPLORE : TOUCH_WALK).map(([control, action]) =>
    h('div', { class: 'row' }, h('strong', { text: control }), h('span', { class: 'what', text: action })));
  return (explore ? EXPLORE_CONTROLS : CONTROLS).map((row) => {
    const keys = h('div', { class: 'keys' });
    for (const group of row.keys) {
      if (keys.childElementCount) keys.append(h('span', { class: 'or', text: '/' }));
      keys.append(h('span', { class: 'group' }, ...group.map((key) => cap(key.cap))));
    }
    return h('div', { class: row.keys.length > 1 ? 'row wide' : 'row' }, keys, h('div', { class: 'what', text: row.label }));
  });
}
