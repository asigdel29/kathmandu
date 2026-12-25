import type { Stop } from '../explore/landmarks.ts';
import type { Entry } from '../explore/search.ts';
import { Card, h, pressable } from './Cards.ts';
import { nextIcon, pauseIcon, prevIcon, stampIcon, stopIcon } from './icons.ts';
import { ExploreHud } from './ExploreHud.ts';
import type { Trigger } from './motion.ts';
import { num, t, type Key, type Vars } from './strings.late.ts';

/** What the paper cards ask of the game. */
export interface ExploreUiHandlers {
  /** Prefix search over places and landmarks (empty string: nothing). */
  query(q: string): Entry[];
  /** A result or a landmark row was chosen: swoop there. */
  go(e: Entry): void;
  /** Start the guided tour, at a named landmark or (undefined) the one nearest the camera. */
  tourStart(slug?: string): void;
  tourEnd(): void; tourPrev(): void; tourNext(): void; tourPause(): void;
  /** Photo mode on or off (the keys and the camera button). */
  photo(on: boolean): void;
  save(): void;
  copyLink(): void;
  /** A card is opening: the pointer leaves the canvas. */
  releasePointer(): void;
}

export type IndexState = 'loading' | 'ready' | 'missing';

const heading = (dev: string, latin: string) => h('h2', {}, h('span', { class: 'dev', lang: 'ne', text: dev }), h('span', { class: 'latin', text: latin }));
const sheet = (cls: string) => h('div', { class: `sheet ${cls}` });
const cap = (text: string) => h('kbd', { class: 'key', text });
const KINDS = new Set(['landmark', 'place', 'historic', 'tourism', 'worship', 'amenity', 'food', 'shop']);
const kindText = (kind: string): string => (KINDS.has(kind) ? t(`kind.${kind}` as Key) : kind);

/** Keys the cards listen for; none of them is used by a camera mode. */
export const EXPLORE_KEYS = { search: 'Slash', landmarks: 'KeyL', photo: 'KeyC', prev: 'Comma', next: 'Period', pause: 'Space', close: 'Escape' } as const;

/**
 * The paper cards of the tour, Photo mode and place search (docs/paper-spec.md, Interface motion):
 * - the landmark counter (top left) and the search and camera buttons (with the camera cluster, top right);
 * - the Landmarks card (L): the list of forty-two with a stamp on each one visited, and a Start tour button;
 * - the tour caption (bottom centre): the name in Devanagari and Latin, one line of fact, previous / pause / next / end;
 * - the search card (/): a field and the places that begin with what was typed, each with a Go button;
 * - the Photo panel (bottom centre) while Photo mode hides the rest of the interface.
 * Every card is a `Card`, so a key opens it at once, a pointer press tilts it open on its hinge, and the first tour
 * caption of a session rises once. What changes while a card is up (results, the caption's name, a stamp) changes in place.
 */
export class ExploreUi {
  private risen = false;
  // counter and buttons: made in the core with the rest of the HUD (`ExploreHud`), taken over here
  private readonly buttons: ExploreHud;
  private get counter(): HTMLButtonElement { return this.buttons.counter; }
  // search
  readonly search: Card;
  private readonly input = h('input', { class: 'ex-input', type: 'text', placeholder: t('ex.placeholder'), autocomplete: 'off', spellcheck: 'false', 'aria-label': t('ex.searchAria'), role: 'combobox', 'aria-expanded': 'false' });
  private readonly results = h('div', { class: 'rows ex-results', role: 'listbox' });
  private readonly searchNote = h('p', { class: 'foot ex-note' });
  private shown: Entry[] = [];
  private sel = 0;
  private indexState: IndexState = 'loading';
  // landmarks
  readonly landmarks: Card;
  private readonly lmRows = new Map<string, HTMLElement>();
  private readonly lmLine = h('p', { class: 'line' });
  // tour caption
  readonly caption: Card;
  private readonly capEls = { count: h('span', { class: 'ex-n' }), dev: h('div', { class: 'dev', lang: 'ne' }), latin: h('div', { class: 'latin' }), fact: h('p', { class: 'ex-fact' }), pause: h('button', { class: 'btn icon', type: 'button' }) };
  private capKey = '';
  private capPaused: boolean | undefined;
  // photo
  readonly photo: Card;
  private readonly photoNote = h('p', { class: 'ex-note', 'aria-live': 'polite' });
  private photoOn = false;

  /** `buttons`: the HUD's counter and search and camera buttons when the core made them already; without, they are made here. */
  constructor(root: HTMLElement, hud: HTMLElement, private stops: readonly Stop[], private handlers: ExploreUiHandlers, buttons?: ExploreHud) {
    // ---- HUD pieces: the counter beside the place tag, search and photo under the camera buttons
    this.buttons = buttons ?? new ExploreHud(hud, 0, stops.filter((s) => s.tour).length);
    this.buttons.bind('landmarks', () => { this.handlers.releasePointer(); this.toggleLandmarks('pointer'); });
    this.buttons.bind('search', () => { this.handlers.releasePointer(); this.openSearch('pointer'); });
    this.buttons.bind('photo', () => this.handlers.photo(true));

    // a touch screen has no Esc: each of the two cards has its own close button
    const touchClose = (close: () => void) => {
      const b = h('button', { class: 'btn touch-only touch-close', type: 'button' }, h('span', { text: t('set.close') }));
      pressable(b, close);
      return b;
    };
    // ---- search
    const searchHinge = h('div', { class: 'stack ex-search' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('खोज', 'Search'), this.input, this.results, this.searchNote,
        h('div', { class: 'ex-keys' }, cap('↑'), cap('↓'), h('span', { text: t('ex.choose') }), cap('Enter'), h('span', { text: t('ex.go') }), cap('Esc'), h('span', { text: t('ex.close') })),
        touchClose(() => this.closeSearch('pointer'))));
    this.search = new Card(h('div', { class: 'center ex-top', role: 'dialog', 'aria-label': t('ex.searchAria') }, searchHinge), searchHinge, 'top');
    this.input.addEventListener('input', () => this.render());
    this.input.addEventListener('keydown', (e) => this.onInputKey(e));
    this.input.addEventListener('keyup', (e) => e.stopPropagation());

    // ---- landmarks
    const rows = h('div', { class: 'rows ex-landmarks' });
    for (const s of stops.filter((x) => x.tour)) {
      const row = h('button', { class: 'row ex-lm', type: 'button', 'data-slug': s.slug, 'data-visited': 'false' },
        h('span', { class: 'stamp', html: '' }), h('span', { class: 'what' }, h('b', { class: 'latin-name', text: s.name }), h('i', { class: 'dev-name', lang: 'ne', text: s.nameNe })), h('span', { class: 'type', text: t('ex.tier', { n: s.tier }) }));
      pressable(row, () => { this.closeAll('pointer'); this.handlers.go({ name: s.name, nameNe: s.nameNe, kind: 'landmark', x: s.x, z: s.z, slug: s.slug }); });
      this.lmRows.set(s.slug, row);
      rows.append(row);
    }
    const start = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: t('ex.startTour') }));
    pressable(start, () => { this.landmarks.set(false, 'pointer'); this.handlers.tourStart(); });
    const lmHinge = h('div', { class: 'stack ex-lmstack' }, sheet('back2'), sheet('back1'),
      h('div', { class: 'sheet front' }, heading('स्थलचिह्न', 'Landmarks'), this.lmLine, rows, h('div', { class: 'foot ex-foot' }, start, touchClose(() => this.landmarks.set(false, 'pointer')), h('span', { class: 'ex-keys' }, cap('L'), h('span', { text: t('ex.closes') })))));
    this.landmarks = new Card(h('div', { class: 'center', role: 'dialog', 'aria-label': t('ex.landmarks') }, lmHinge), lmHinge, 'top');

    // ---- tour caption
    const c = this.capEls;
    const mk = (cls: string, html: string, label: string, onPress: () => void, keycap?: string) => {
      const b = h('button', { class: `btn ${cls}`, type: 'button', 'aria-label': label, title: label, html });
      pressable(b, onPress);
      if (keycap) b.append(h('kbd', { class: 'key', text: keycap }));
      return b;
    };
    c.pause.setAttribute('aria-label', t('ex.pauseTour', { k: 'Space' }));
    pressable(c.pause, () => this.handlers.tourPause());
    const capHinge = h('div', { class: 'stack ex-caption' }, sheet('back1'),
      h('div', { class: 'sheet front' }, h('span', { class: 'hole' }), h('div', { class: 'ex-head' }, h('span', { class: 'ex-tag', text: t('ex.tour') }), c.count), c.dev, c.latin, c.fact,
        h('div', { class: 'ex-controls' }, mk('icon', prevIcon(), t('ex.prev', { k: ',' }), () => this.handlers.tourPrev()), c.pause, mk('icon', nextIcon(), t('ex.next', { k: '.' }), () => this.handlers.tourNext()),
          mk('ex-end', stopIcon(), t('ex.end', { k: 'Esc' }), () => this.handlers.tourEnd()))));
    capHinge.querySelector('.ex-end')?.append(h('span', { text: t('ex.endShort') }));
    this.caption = new Card(h('div', { class: 'bottom ex-bottom', role: 'region', 'aria-label': t('ex.tour') }, capHinge), capHinge, 'bottom');

    // ---- photo panel
    const save = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: t('ex.savePhoto') }));
    const copy = h('button', { class: 'btn', type: 'button' }, h('span', { text: t('ex.copyLink') }));
    const done = h('button', { class: 'btn', type: 'button' }, h('span', { text: t('ex.done') }), cap('Esc'));
    pressable(save, () => this.handlers.save());
    pressable(copy, () => this.handlers.copyLink());
    pressable(done, () => this.handlers.photo(false));
    const photoHinge = h('div', { class: 'tag ex-photo' }, h('span', { class: 'hole' }), h('div', { class: 'ex-photo-row' }, save, copy, done), this.photoNote);
    this.photo = new Card(h('div', { id: 'photo-ui', class: 'bottom ex-bottom', role: 'toolbar', 'aria-label': t('ex.photoMode') }, photoHinge), photoHinge, 'bottom');

    root.append(this.search.outer, this.landmarks.outer, this.caption.outer, this.photo.outer);
    window.addEventListener('keydown', (e: KeyboardEvent) => this.onKey(e), true);
  }

  /** Whether the thing now happening was started by a key (it then takes no time) or by a pointer. */
  private keyAt = -1e9;
  private get via(): Trigger { return performance.now() - this.keyAt < 150 ? 'key' : 'pointer'; }

  // ---- state in -------------------------------------------------------------------------------------------------

  /** The counter tag and the Landmarks card's line and stamps. */
  setProgress(visited: ReadonlySet<string>, total: number): void {
    const n = `${num(visited.size)}/${num(total)}`;
    const el = this.counter.querySelector('.n')!;
    if (el.textContent !== n) el.textContent = n;
    this.counter.setAttribute('aria-label', t('ex.counterAria', { n, k: 'L' }));
    const line = visited.size === 0 ? t('ex.toFind', { n: total }) : visited.size >= total ? t('ex.allVisited', { n: total }) : t('ex.someVisited', { a: visited.size, n: total });
    if (this.lmLine.textContent !== line) this.lmLine.textContent = line;
    for (const [slug, row] of this.lmRows) {
      const on = visited.has(slug);
      if (row.dataset.visited === String(on)) continue;
      row.dataset.visited = String(on);
      row.querySelector('.stamp')!.innerHTML = on ? stampIcon() : '';
      const name = row.querySelector('.latin-name')!.textContent ?? '';
      row.setAttribute('aria-label', on ? t('ex.visited', { name }) : name);
    }
  }

  setIndexState(s: IndexState): void { this.indexState = s; if (this.search.isOpen) this.render(); }

  /** The tour caption: the stop on show (or none), its place in the list, and whether the tour is paused. */
  setTour(stop: Stop | undefined, index: number, total: number, paused: boolean, via: Trigger = this.via): void {
    if (!stop) { this.caption.set(false, via); return; }
    const key = `${stop.slug}|${index}|${total}`;
    if (key !== this.capKey) {
      this.capKey = key;
      this.capEls.count.textContent = `${num(index + 1)} / ${num(total)}`;
      this.capEls.dev.textContent = stop.nameNe;
      this.capEls.latin.textContent = stop.name;
      this.capEls.fact.textContent = stop.fact;
    }
    if (paused !== this.capPaused) {
      this.capPaused = paused;
      this.capEls.pause.innerHTML = pauseIcon(paused);
      this.capEls.pause.setAttribute('aria-pressed', String(paused));
      this.capEls.pause.title = t(paused ? 'ex.resumeTour' : 'ex.pauseTour', { k: 'Space' });
    }
    if (!this.caption.isOpen) {
      // the first caption of a session is a first-time moment: it rises once; later ones follow how they were asked for
      const t: Trigger = !this.risen && via !== 'key' ? 'first-time' : via;
      if (t === 'first-time') this.risen = true;
      this.caption.set(true, t);
    }
  }

  setPhoto(on: boolean, via: Trigger = this.via): void {
    this.photoOn = on;
    document.body.classList.toggle('photo', on);
    if (!on) this.photoNote.textContent = '';
    else this.photoNote.textContent = t(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'ex.photoNoteTouch' : 'ex.photoNote');
    this.photo.set(on, via);
  }

  /** A line under the photo buttons ("Saved kathmandu-boudhanath-1630.png", "Link copied"). */
  say(key: Key, vars?: Vars): void { this.photoNote.textContent = t(key, vars); }

  get photoActive(): boolean { return this.photoOn; }
  get anyOpen(): boolean { return this.search.isOpen || this.landmarks.isOpen; }
  get tourShown(): boolean { return this.caption.isOpen; }

  closeAll(via: Trigger = 'key'): void { this.search.set(false, via); this.landmarks.set(false, via); }

  // ---- search ---------------------------------------------------------------------------------------------------

  openSearch(via: Trigger): void {
    this.landmarks.set(false, via);
    this.search.set(true, via);
    this.handlers.releasePointer();
    this.input.value = '';
    this.render();
    // a card that opens inert and invisible takes focus once it is live
    queueMicrotask(() => this.input.focus({ preventScroll: true }));
  }

  closeSearch(via: Trigger): void {
    if (!this.search.isOpen) return;
    this.search.set(false, via);
    this.input.blur();
  }

  toggleLandmarks(via: Trigger): void {
    if (this.landmarks.isOpen) { this.landmarks.set(false, via); return; }
    this.closeSearch(via);
    this.handlers.releasePointer();
    this.landmarks.set(true, via);
  }

  private render(): void {
    const q = this.input.value;
    this.shown = this.handlers.query(q);
    if (this.sel >= this.shown.length) this.sel = 0;
    this.results.replaceChildren(...this.shown.map((e, i) => {
      const row = h('div', { class: 'ex-hit', role: 'option', 'aria-selected': String(i === this.sel), 'data-sel': String(i === this.sel) },
        h('span', { class: 'what' }, h('b', { class: 'latin-name', text: e.name }), e.nameNe ? h('i', { class: 'dev-name', lang: 'ne', text: e.nameNe }) : null),
        h('span', { class: 'type', text: kindText(e.kind) }));
      const go = h('button', { class: 'btn ex-go', type: 'button', 'aria-label': t('ex.goTo', { name: e.name }) }, h('span', { text: t('ex.goBtn') }));
      pressable(go, () => this.choose(e));
      row.append(go);
      row.addEventListener('pointermove', () => { if (this.sel !== i) { this.sel = i; this.mark(); } });
      return row;
    }));
    this.input.setAttribute('aria-expanded', String(this.shown.length > 0));
    const note = q.trim() === '' ? t(this.indexState === 'loading' ? 'ex.indexLoading' : this.indexState === 'missing' ? 'ex.indexMissing' : 'ex.typeHint')
      : this.shown.length === 0 ? t('ex.nothing', { q: q.trim() }) : '';
    if (this.searchNote.textContent !== note) this.searchNote.textContent = note;
  }

  private mark(): void {
    [...this.results.children].forEach((r, i) => { (r as HTMLElement).dataset.sel = String(i === this.sel); r.setAttribute('aria-selected', String(i === this.sel)); });
  }

  private choose(e: Entry): void {
    this.closeSearch('pointer');
    this.handlers.go(e);
  }

  private onInputKey(e: KeyboardEvent): void {
    e.stopPropagation(); // the game's keys (WASD...) stay out of the field
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (this.shown.length === 0) return;
      this.sel = (this.sel + (e.code === 'ArrowDown' ? 1 : this.shown.length - 1)) % this.shown.length;
      this.mark();
      this.results.children[this.sel]?.scrollIntoView({ block: 'nearest' });
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      const hit = this.shown[this.sel];
      if (hit) { this.closeSearch('key'); this.handlers.go(hit); }
    }
  }

  // ---- keys -----------------------------------------------------------------------------------------------------

  private onKey(e: KeyboardEvent): void {
    this.keyAt = performance.now();
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === EXPLORE_KEYS.close) {
      // the innermost thing first; the pause menu never sees an Esc that closed something here
      if (this.search.isOpen) { this.closeSearch('key'); }
      else if (this.landmarks.isOpen) { this.landmarks.set(false, 'key'); }
      else if (this.photoOn) { this.handlers.photo(false); }
      else if (this.caption.isOpen) { this.handlers.tourEnd(); }
      else return;
      e.stopImmediatePropagation(); e.preventDefault();
      return;
    }
    const t = e.target;
    if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.code === EXPLORE_KEYS.search && !e.shiftKey) { e.preventDefault(); if (!this.photoOn) this.openSearch('key'); }
    else if (e.code === EXPLORE_KEYS.landmarks && !this.photoOn) { this.toggleLandmarks('key'); }
    else if (e.code === EXPLORE_KEYS.photo) { this.handlers.photo(!this.photoOn); }
    else if (this.caption.isOpen && !this.search.isOpen) {
      if (e.code === EXPLORE_KEYS.prev) this.handlers.tourPrev();
      else if (e.code === EXPLORE_KEYS.next) this.handlers.tourNext();
      else if (e.code === EXPLORE_KEYS.pause) { e.preventDefault(); this.handlers.tourPause(); }
    }
  }
}
