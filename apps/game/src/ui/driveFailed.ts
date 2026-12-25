// The notice for driving code that did not download. It is part of the first frame's code: a chunk for it could fail too.
import { h, pressable } from './Cards.ts';
import { t } from './strings.ts';

/** How long the notice stays, ms: long enough to read it and reach the button. */
const SHOWN_MS = 10_000;

/**
 * Says that driving did not load, with a Reload button: after a new release the old chunk is gone, so only a reload helps.
 * One notice at a time. Returns the call that takes it down.
 */
export function showDriveFailed(parent: HTMLElement, reload: () => void): () => void {
  parent.querySelector('.drive-failed')?.remove();
  const button = h('button', { class: 'btn', type: 'button', text: t('drive.reload') });
  pressable(button, reload);
  const notice = h('div', { class: 'notice-wrap drive-failed' }, h('div', { class: 'tag notice', role: 'alert' }, h('span', { text: t('drive.failed') }), button));
  parent.append(notice);
  setTimeout(() => notice.remove(), SHOWN_MS);
  return () => notice.remove();
}
