import type { HudView, ListView } from '../missions/MissionSystem.ts';
import { Card, h, pressable } from './Cards.ts';
import { keymap } from '../input/keymap.ts';
import { CONTROLS, EXPLORE_CONTROLS, MOVE_CODES } from './controls.ts';
import { markerIcon, soundIcon } from './icons.ts';
import type { MissionCards } from './MissionCards.ts';
import type { Trigger } from './motion.ts';
import { cap, heading, sheet } from './parts.ts';
import { t } from './strings.ts';

/** What the menus ask of the game. */
export interface MenuHandlers {
  /** Toggle the game clock's pause (the pause menu follows `paused`). */
  onTogglePause(): void;
  onToggleSound(): void;
  /** The controls card was dismissed: remember it. */
  onControlsSeen(): void;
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
 * instant, a pointer press tilts the card on its hinge, the first-load controls card and the first mission banner
 * rise once. State comes in through `sync()` every frame; a card only touches the DOM when something changed.
 */
export class PaperMenus {
  private pointerNext: Trigger | null = null;
  private missionCards?: MissionCards;

  private readonly pause: Card;
  private readonly pauseLine = h('p', { class: 'line' });
  private readonly soundBtn = h('button', { class: 'btn', type: 'button' });
  private soundMuted: boolean | undefined;

  private readonly controls: Card;
  private controlsFirst = false;
  private controlsOpenedFromPause = false;
  private readonly walkGrid: HTMLElement;
  private readonly exploreGrid: HTMLElement;

  /** The controls card lists the keys of the active camera: Explore (the map camera) or Walk. Instant. */
  setCameraMode(mode: 'explore' | 'walk'): void {
    this.exploreGrid.hidden = mode !== 'explore';
    this.walkGrid.hidden = mode !== 'walk';
  }
  constructor(root: HTMLElement, private handlers: MenuHandlers) {
    // Pause menu.
    const resumeCap = cap(keymap.capOf('KeyP'));
    const resume = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: t('pause.resume') }), resumeCap);
    const controlsBtn = h('button', { class: 'btn', type: 'button' }, h('span', { text: t('pause.controls') }));
    const pauseHinge = h('div', { class: 'stack pause' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('विराम', 'Paused'), this.pauseLine, h('div', { class: 'menu' }, resume, controlsBtn, this.soundBtn), h('div', { class: 'foot credit' }, h('span', { text: TERRAIN_CREDIT }))));
    this.pause = new Card(h('div', { class: 'center', role: 'dialog', 'aria-label': t('pause.title'), 'data-card': 'pause' }, pauseHinge), pauseHinge, 'top');
    pressable(resume, () => { this.pointerNext = 'pointer'; handlers.onTogglePause(); });
    pressable(controlsBtn, () => this.openControls('pointer', true));
    pressable(this.soundBtn, () => handlers.onToggleSound());

    // Controls card (bottom centre, standing up from its lower crease): one grid per camera mode, the active one shown.
    const rowsOf = (list: typeof CONTROLS) => list.map((r) => {
      const keys = h('div', { class: 'keys' }, ...r.keys.flatMap((g, i) => [i > 0 ? h('span', { class: 'or', text: '/' }) : null, h('span', { class: 'group' }, ...g.map((c) => cap(keymap.capOf(c.code, c.cap))))]));
      const what = h('div', { class: 'what', text: t(r.label) });
      // A row with more than one way to do it (WASD or the arrows) takes the full width, label after the keys.
      return r.keys.length > 1 ? h('div', { class: 'row wide' }, h('div', { class: 'wrap' }, keys, what)) : h('div', { class: 'row' }, keys, what);
    });
    this.walkGrid = h('div', { class: 'grid' }, ...rowsOf(CONTROLS));
    this.exploreGrid = h('div', { class: 'grid' }, ...rowsOf(EXPLORE_CONTROLS));
    // A key the player changed shows on the card and the buttons at once.
    keymap.onChange(() => {
      this.walkGrid.replaceChildren(...rowsOf(CONTROLS));
      this.exploreGrid.replaceChildren(...rowsOf(EXPLORE_CONTROLS));
      resumeCap.textContent = keymap.capOf('KeyP');
      this.soundMuted = undefined;
    });
    this.setCameraMode('explore');
    const gotIt = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: t('controls.gotIt') }), cap('Esc'));
    const controlsHinge = h('div', { class: 'stack controls' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('नियन्त्रण', 'Controls'), this.exploreGrid, this.walkGrid, h('div', { class: 'foot' }, h('span', { text: t('controls.stays') }), gotIt)));
    this.controls = new Card(h('div', { class: 'bottom', role: 'dialog', 'aria-label': t('controls.title'), 'data-card': 'controls' }, controlsHinge), controlsHinge, 'bottom');
    pressable(gotIt, () => this.dismissControls('pointer'));

    root.append(this.pause.outer, this.controls.outer);

    addEventListener('keydown', (e: KeyboardEvent) => this.onKey(e));
  }

  /** Pointer presses on a button count as the trigger for the next card change (a short hinge tilt instead of an instant swap). */
  markPointer(): void { this.pointerNext = 'pointer'; }

  /** Add the mission cards (they are built after the first frame, with the missions). */
  attachMissions(cards: MissionCards): void { this.missionCards = cards; }

  get controlsOpen(): boolean { return this.controls.isOpen; }

  /** Show the controls card: on first load it rises once (`first`); from the pause menu it tilts in. */
  openControls(trigger: Trigger, fromPause = false): void {
    this.controlsFirst = trigger === 'first-time';
    this.controlsOpenedFromPause = fromPause;
    this.controls.set(true, trigger);
  }

  private dismissControls(trigger: Trigger): void {
    if (!this.controls.isOpen) return;
    this.controls.set(false, trigger);
    this.controlsFirst = false;
    this.handlers.onControlsSeen();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.controls.isOpen) {
      if (e.code === 'Escape' || e.code === 'Enter') { this.dismissControls('key'); e.preventDefault(); return; }
      if (this.controlsFirst && MOVE_CODES.has(e.code)) this.dismissControls('key');
      return;
    }
    if (e.code === 'Escape') this.handlers.onTogglePause();
  }

  /** Bring every card in line with the game (call once per frame). */
  sync(s: MenuState): void {
    const via = this.pointerNext ?? 'key';
    this.pointerNext = null;

    // Pause menu: shown while paused, except while the controls card (opened from it) is up.
    if (!s.paused) this.controlsOpenedFromPause = false;
    const pauseShown = s.paused && !s.listOpen && !(this.controls.isOpen && this.controlsOpenedFromPause);
    if (s.muted !== this.soundMuted) {
      this.soundMuted = s.muted;
      this.soundBtn.innerHTML = '';
      this.soundBtn.append(h('span', { class: 'ico', html: soundIcon(s.muted) }), h('span', { text: t(s.muted ? 'pause.soundOff' : 'pause.soundOn') }), cap(keymap.capOf('KeyN')));
    }
    const line = `${s.clock}  ·  ${s.place}`;
    if (this.pauseLine.textContent !== line) this.pauseLine.textContent = line;
    this.pause.set(pauseShown, via);

    this.missionCards?.sync(via, { listOpen: s.listOpen, list: s.list, mission: s.mission });
  }
}
