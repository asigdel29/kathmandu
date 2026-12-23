import type { HudView, ListView } from '../missions/MissionSystem.ts';
import { Card, h, pressable } from './Cards.ts';
import { keymap } from '../input/keymap.ts';
import { markerIcon } from './icons.ts';
import type { Trigger } from './motion.ts';
import { cap, heading, sheet } from './parts.ts';
import { t } from './strings.late.ts';

/** What the mission cards ask of the game and of the menus they sit beside. */
export interface MissionCardsHandlers {
  onAccept(index: number): void;
  /** A pointer press on a row: the next card change tilts instead of snapping. */
  markPointer(): void;
}

export interface MissionCardsState { listOpen: boolean; list: ListView; mission: HudView | undefined }

/**
 * The mission prompt and the mission-end banner (top centre), the mission list (J) and the idle hint. They live apart
 * from the pause and controls cards because missions load after the first frame; `PaperMenus.attachMissions` adds them.
 */
export class MissionCards {
  private bannersShown = 0;

  private readonly prompt: Card;
  private readonly promptEls = { title: h('span', { class: 'm-title' }), count: h('span', { class: 'm-count' }), time: h('span', { class: 'm-time' }), line: h('div', { class: 'm-line' }), pips: h('div', { class: 'm-pips' }) };
  private promptKey = '';
  private pipCount = -1;
  private readonly idleCap = cap(keymap.capOf('KeyJ'));
  private readonly idle = h('div', { class: 'tag idle', 'data-tap-key': 'KeyJ' }, this.idleCap, h('span', { text: t('mis.idle') }));

  private readonly banner: Card;
  private readonly bannerEls = { tone: h('div', { class: 'b-tone' }), title: h('div', { class: 'b-title' }), detail: h('div', { class: 'b-detail' }) };
  private bannerKey = '';

  private readonly list: Card;
  private readonly listBody = h('div', { class: 'rows' });
  private readonly listFoot = h('p', { class: 'foot' });
  /** Gives up the active mission by touch (the keyboard has Backspace). */
  private readonly abandon = h('button', { class: 'btn touch-only', type: 'button', 'data-tap-key': 'Backspace' }, h('span', { text: t('mis.abandon') }));
  private listKey = '';

  constructor(root: HTMLElement, private handlers: MissionCardsHandlers) {
    // Mission prompt, banner and the idle hint share #mission (top centre).
    const missionEl = document.getElementById('mission') ?? h('div', { id: 'mission' });
    missionEl.textContent = '';
    const p = this.promptEls;
    const promptHinge = h('div', { class: 'tag prompt', 'data-tap-key': 'KeyJ' }, h('div', { class: 'm-head' }, p.title, p.count, p.time), p.line, p.pips);
    this.prompt = new Card(h('div', { class: 'prompt-wrap' }, promptHinge), promptHinge, 'top');
    const b = this.bannerEls;
    const bannerHinge = h('div', { class: 'banner-stack' }, sheet('back'), h('div', { class: 'sheet front' }, h('span', { class: 'hole' }), b.tone, b.title, b.detail));
    this.banner = new Card(h('div', { class: 'banner-wrap', role: 'status' }, bannerHinge), bannerHinge, 'top');
    missionEl.append(this.prompt.outer, this.banner.outer, this.idle);
    if (!missionEl.parentElement) root.append(missionEl);

    // Mission list (J). It goes first in the root, under the pause and controls cards.
    const listHinge = h('div', { class: 'stack list' }, sheet('back2'), sheet('back1'), h('div', { class: 'sheet front' }, heading('मिशन', 'Missions'), this.listBody, this.listFoot,
      this.abandon, h('button', { class: 'btn primary touch-only list-close', type: 'button', 'data-tap-key': 'KeyJ' }, h('span', { text: t('set.close') }))));
    this.list = new Card(h('div', { id: 'missions', class: 'center', role: 'dialog', 'aria-label': t('mis.aria') }, listHinge), listHinge, 'top');
    root.prepend(this.list.outer);
    keymap.onChange(() => { this.idleCap.textContent = keymap.capOf('KeyJ'); });
  }

  /** Bring the cards in line with the game; `via` is what triggered this change (motion.ts). */
  sync(via: Trigger, s: MissionCardsState): void {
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
        this.bannerEls.tone.textContent = t(m.tone === 'done' ? 'mis.complete' : 'mis.failed');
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
        cap(r.key), h('span', { class: 'what', text: r.title }), h('span', { class: 'type', text: r.type }), r.active ? h('span', { class: 'flag', 'aria-label': t('mis.active'), html: markerIcon() }) : null);
      pressable(btn, () => { this.handlers.markPointer(); this.handlers.onAccept(r.index); });
      return btn;
    }));
    this.listFoot.textContent = v.footer;
    this.abandon.hidden = !v.rows.some((r) => r.active);
  }
}
