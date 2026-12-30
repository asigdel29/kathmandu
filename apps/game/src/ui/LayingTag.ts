/** The tag that says ground in the picture is still on its way. Nothing of the first frame needs it: it comes with the late UI chunk. */
import { h } from './Cards.ts';
import { t } from './strings.ts';

/** Ground in view must be missing this long before the tag says so, and be there this long before the tag goes, ms: it never flickers. */
const AFTER_MS = 400, GONE_MS = 500;

/** The tag on the HUD, and the wait before it comes and goes. */
export class LayingTag {
  private readonly el = h('div', { class: 'tag laying', role: 'status', hidden: '' });
  /** The last time that what is shown agreed with what is so, ms. */
  private since = 0;

  constructor(hud: HTMLElement) { hud.append(this.el); }

  /** Told each frame whether a part of the picture still waits for its tiles; the tag comes and goes in place, and only for a wait that lasts. */
  set(waiting: boolean, nowMs: number): void {
    if (waiting === !this.el.hidden) { this.since = nowMs; return; }
    if (nowMs - this.since < (waiting ? AFTER_MS : GONE_MS)) return;
    this.since = nowMs;
    this.el.textContent = waiting ? t('hud.laying') : ''; // a text that changes is what a screen reader hears
    this.el.hidden = !waiting;
  }
}
