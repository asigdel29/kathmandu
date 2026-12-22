import { h, pressable } from './Cards.ts';
import { cameraIcon, flagIcon, searchIcon } from './icons.ts';
import { num, t } from './strings.ts';

export type ExploreHudButton = 'landmarks' | 'search' | 'photo';

/**
 * The three buttons of the tour, the search and Photo mode that sit in the HUD (the landmark counter beside the place tag, the
 * search and camera buttons under the camera cluster). They are part of the first frame's HUD, so they are made here, in the
 * core, and are in place when it is drawn; the cards they open come with the explore chunk. A press before that chunk is
 * up is kept and goes to the card once it is (the keys L, / and C are kept the same way in `main.ts`).
 */
export class ExploreHud {
  readonly counter: HTMLButtonElement;
  readonly searchBtn: HTMLButtonElement;
  readonly photoBtn: HTMLButtonElement;
  private handlers: Partial<Record<ExploreHudButton, () => void>> = {};
  private waiting: ExploreHudButton | undefined;

  /** `visited` and `total`: the counter's figures as the explore chunk will show them, so it does not change when that chunk arrives. */
  constructor(hud: HTMLElement, visited: number, total: number) {
    const n = `${num(visited)}/${num(total)}`;
    this.counter = h('button', { class: 'btn ex-counter', type: 'button', 'aria-label': t('ex.counterAria', { n, k: 'L' }), title: t('ex.counterTitle', { k: 'L' }) },
      h('span', { class: 'ico', html: flagIcon() }), h('span', { class: 'n', text: n }));
    this.searchBtn = h('button', { class: 'btn icon', type: 'button', 'aria-label': t('ex.searchBtn', { k: '/' }), title: t('ex.searchBtn', { k: '/' }), html: searchIcon() });
    this.photoBtn = h('button', { class: 'btn icon', type: 'button', 'aria-label': t('ex.photoBtn', { k: 'C' }), title: t('ex.photoBtn', { k: 'C' }), html: cameraIcon() });
    hud.querySelector('.hud-tl')?.append(this.counter);
    hud.querySelector('.hud-cam')?.append(h('div', { class: 'cam-row ex-tools' }, this.searchBtn, this.photoBtn));
    const press = (kind: ExploreHudButton) => () => { const run = this.handlers[kind]; if (run) run(); else this.waiting = kind; };
    pressable(this.counter, press('landmarks'));
    pressable(this.searchBtn, press('search'));
    pressable(this.photoBtn, press('photo'));
  }

  /** What a button does once its card exists. */
  bind(kind: ExploreHudButton, run: () => void): void { this.handlers[kind] = run; }

  /** The press made before the cards were there goes to them now. */
  replay(): void {
    const kind = this.waiting;
    this.waiting = undefined;
    if (kind) this.handlers[kind]?.();
  }

  /** The press kept so far, if any. */
  get pending(): ExploreHudButton | undefined { return this.waiting; }
}
