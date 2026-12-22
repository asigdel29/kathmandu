/**
 * The `?debug` card of the error log (boot/errors.ts): the last entries, newest first, and a button that copies the
 * log for a bug report. It loads only with `?debug`, and it shows once the first error is in.
 */
import type { ErrorEntry, ErrorLog } from '../boot/errors.ts';
import { h, pressable } from './Cards.ts';

const SHOWN = 6;
const line = (e: ErrorEntry): string => `${(e.at / 1000).toFixed(1)} s ${e.kind}${e.part ? ` (${e.part})` : ''}: ${e.message}`;

export function mountErrorsCard(root: HTMLElement, log: ErrorLog): HTMLElement {
  const rows = h('ol', { class: 'error-rows' });
  const count = h('span', { class: 'latin' });
  const copy = h('button', { class: 'btn', type: 'button' }, h('span', { text: 'Copy' }));
  const el = h('section', { class: 'tag errors-card', role: 'log', 'aria-label': 'Errors', hidden: '' }, h('header', {}, count, copy), rows);
  pressable(copy, () => { void navigator.clipboard?.writeText(JSON.stringify(log.list(), null, 1)).catch(() => undefined); });
  const draw = (): void => {
    const list = log.list();
    el.hidden = list.length === 0;
    count.textContent = `Errors ${log.total}`;
    rows.replaceChildren(...list.slice(-SHOWN).reverse().map((e) => h('li', { text: line(e), title: e.stack || undefined })));
  };
  const before = log.onChange;
  log.onChange = () => { before?.(); draw(); };
  draw();
  root.append(el);
  return el;
}
