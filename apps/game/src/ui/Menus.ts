import type { HudView, ListView } from '../missions/MissionSystem.ts';
import { Card, h, pressable } from './Cards.ts';
import { CONTROLS, EXPLORE_CONTROLS, MOVE_CODES } from './controls.ts';
import { markerIcon, soundIcon } from './icons.ts';
import type { Trigger } from './motion.ts';

/** What the menus ask of the game. */
export interface MenuHandlers {
  /** Toggle the game clock's pause (the pause menu follows `paused`). */
  onTogglePause(): void;
  onToggleSound(): void;
  onAccept(index: number): void;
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

const sheet = (cls: string) => h('div', { class: `sheet ${cls}` });
const heading = (dev: string, latin: string) => h('h2', {}, h('span', { class: 'dev', lang: 'ne', text: dev }), h('span', { class: 'latin', text: latin }));
const cap = (text: string) => h('kbd', { class: 'key', text });

/** The far range heights come from open data; its terms ask for this line (docs/credits.md). */
export const TERRAIN_CREDIT = 'Terrain: Mapzen/AWS Terrain Tiles. Map data: OpenStreetMap contributors.';

/**
 * The paper cards: the mission prompt and the mission-end banner (top centre), the mission list (J), the pause menu
 * and the controls card. All of them are `Card`s, so each opens by the motion its trigger earns (motion.ts): keys are
 * instant, a pointer press tilts the card on its hinge, the first-load controls card and the first mission banner
 * rise once. State comes in through `sync()` every frame; a card only touches the DOM when something changed.
 */
export class PaperMenus {
  private pointerNext: Trigger | null = null;
  private bannersShown = 0;

  private readonly prompt: Card;
  private readonly promptEls = { title: h('span', { class: 'm-title' }), count: h('span', { class: 'm-count' }), time: h('span', { class: 'm-time' }), line: h('div', { class: 'm-line' }), pips: h('div', { class: 'm-pips' }) };
  private promptKey = '';
  private pipCount = -1;
  private readonly idle = h('div', { class: 'tag idle' }, cap('J'), h('span', { text: 'missions' }));

  private readonly banner: Card;
  private readonly bannerEls = { tone: h('div', { class: 'b-tone' }), title: h('div', { class: 'b-title' }), detail: h('div', { class: 'b-detail' }) };
  private bannerKey = '';

  private readonly list: Card;
  private readonly listBody = h('div', { class: 'rows' });
  private readonly listFoot = h('p', { class: 'foot' });
  private listKey = '';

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
    // Mission prompt, banner and the idle hint share #mission (top centre).
    const missionEl = document.getElementById('mission') ?? h('div', { id: 'mission' });
    missionEl.textContent = '';
    const p = this.promptEls;
    const promptHinge = h('div', { class: 'tag prompt' }, h('div', { class: 'm-head' }, p.title, p.count, p.time), p.line, p.pips);
    this.prompt = new Card(h('div', { class: 'prompt-wrap' }, promptHinge), promptHinge, 'top');
    const b = this.bannerEls;
    const bannerHinge = h('div', { class: 'banner-stack' }, sheet('back'), h('div', { class: 'sheet front' }, h('span', { class: 'hole' }), b.tone, b.title, b.detail));
    this.banner = new Card(h('div', { class: 'banner-wrap', role: 'status' }, bannerHinge), bannerHinge, 'top');
    missionEl.append(this.prompt.outer, this.banner.outer, this.idle);
    if (!missionEl.parentElement) root.append(missionEl);

    // Mission list (J).
    const listHinge = h('div', { class: 'stack list' }, sheet('back2'), sheet('back1'), h('div', { class: 'sheet front' }, heading('मिशन', 'Missions'), this.listBody, this.listFoot));
    this.list = new Card(h('div', { id: 'missions', class: 'center', role: 'dialog', 'aria-label': 'Missions' }, listHinge), listHinge, 'top');

    // Pause menu.
    const resume = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: 'Resume' }), cap('P'));
    const controlsBtn = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Controls' }));
    const pauseHinge = h('div', { class: 'stack pause' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('विराम', 'Paused'), this.pauseLine, h('div', { class: 'menu' }, resume, controlsBtn, this.soundBtn), h('div', { class: 'foot credit' }, h('span', { text: TERRAIN_CREDIT }))));
    this.pause = new Card(h('div', { class: 'center', role: 'dialog', 'aria-label': 'Paused' }, pauseHinge), pauseHinge, 'top');
    pressable(resume, () => { this.pointerNext = 'pointer'; handlers.onTogglePause(); });
    pressable(controlsBtn, () => this.openControls('pointer', true));
    pressable(this.soundBtn, () => handlers.onToggleSound());

    // Controls card (bottom centre, standing up from its lower crease): one grid per camera mode, the active one shown.
    const rowsOf = (list: typeof CONTROLS) => list.map((r) => {
      const keys = h('div', { class: 'keys' }, ...r.keys.flatMap((g, i) => [i > 0 ? h('span', { class: 'or', text: '/' }) : null, h('span', { class: 'group' }, ...g.map((c) => cap(c.cap)))]));
      const what = h('div', { class: 'what', text: r.label });
      // A row with more than one way to do it (WASD or the arrows) takes the full width, label after the keys.
      return r.keys.length > 1 ? h('div', { class: 'row wide' }, h('div', { class: 'wrap' }, keys, what)) : h('div', { class: 'row' }, keys, what);
    });
    this.walkGrid = h('div', { class: 'grid' }, ...rowsOf(CONTROLS));
    this.exploreGrid = h('div', { class: 'grid' }, ...rowsOf(EXPLORE_CONTROLS));
    this.setCameraMode('explore');
    const gotIt = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: 'Got it' }), cap('Esc'));
    const controlsHinge = h('div', { class: 'stack controls' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('नियन्त्रण', 'Controls'), this.exploreGrid, this.walkGrid, h('div', { class: 'foot' }, h('span', { text: 'This stays under Pause › Controls.' }), gotIt)));
    this.controls = new Card(h('div', { class: 'bottom', role: 'dialog', 'aria-label': 'Controls' }, controlsHinge), controlsHinge, 'bottom');
    pressable(gotIt, () => this.dismissControls('pointer'));

    root.append(this.list.outer, this.pause.outer, this.controls.outer);

    addEventListener('keydown', (e: KeyboardEvent) => this.onKey(e));
  }

  /** Pointer presses on a button count as the trigger for the next card change (a short hinge tilt instead of an instant swap). */
  markPointer(): void { this.pointerNext = 'pointer'; }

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
      this.soundBtn.append(h('span', { class: 'ico', html: soundIcon(s.muted) }), h('span', { text: s.muted ? 'Sound: off' : 'Sound: on' }), cap('N'));
    }
    const line = `${s.clock}  ·  ${s.place}`;
    if (this.pauseLine.textContent !== line) this.pauseLine.textContent = line;
    this.pause.set(pauseShown, via);

    // Mission list (J).
    const lk = JSON.stringify(s.list);
    if (lk !== this.listKey) { this.listKey = lk; this.buildList(s.list); }
    this.list.set(s.listOpen, via);

    // Mission prompt / banner / idle hint.
    const m = s.mission;
    this.prompt.set(m?.kind === 'step', via);
    if (m?.kind === 'step') this.fillPrompt(m);
    if (m?.kind === 'banner') {
      const key = `${m.tone}|${m.title}|${m.detail}`;
      if (key !== this.bannerKey) {
        this.bannerKey = key;
        this.bannerEls.tone.textContent = m.tone === 'done' ? 'Mission complete' : 'Mission failed';
        this.bannerEls.title.textContent = m.title;
        this.bannerEls.detail.textContent = m.detail;
        this.banner.outer.dataset.tone = m.tone;
      }
      if (!this.banner.isOpen) this.bannersShown++;
      // The first banner of a session is a first-time moment: it rises; later ones tilt in.
      this.banner.set(true, this.bannersShown <= 1 ? 'first-time' : 'system');
    } else {
      this.banner.set(false, 'system');
      if (!this.banner.isOpen) this.bannerKey = '';
    }
    this.idle.hidden = !!m || s.listOpen;
  }

  private fillPrompt(m: Extract<HudView, { kind: 'step' }>): void {
    const key = `${m.title}|${m.step}|${m.steps}|${m.remaining ?? ''}|${m.line}`;
    if (key === this.promptKey) return;
    this.promptKey = key;
    const e = this.promptEls;
    e.title.textContent = m.title;
    e.count.textContent = `${m.step}/${m.steps}`;
    e.time.textContent = m.remaining ?? '';
    e.time.hidden = m.remaining === undefined;
    e.line.textContent = m.line;
    if (this.pipCount !== m.steps) {
      this.pipCount = m.steps;
      e.pips.replaceChildren(...Array.from({ length: m.steps }, () => h('i')));
    }
    [...e.pips.children].forEach((pip, i) => { pip.className = i < m.step - 1 ? 'done' : i === m.step - 1 ? 'now' : ''; });
  }

  private buildList(v: ListView): void {
    this.listBody.replaceChildren(...v.rows.map((r) => {
      const btn = h('button', { class: `row${r.active ? ' active' : ''}`, type: 'button', 'aria-pressed': String(r.active) },
        cap(r.key), h('span', { class: 'what', text: r.title }), h('span', { class: 'type', text: r.type }), r.active ? h('span', { class: 'flag', 'aria-label': 'active', html: markerIcon() }) : null);
      pressable(btn, () => { this.pointerNext = 'pointer'; this.handlers.onAccept(r.index); });
      return btn;
    }));
    this.listFoot.textContent = v.footer;
  }
}
