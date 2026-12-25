// The notice for game code that did not download. It is part of the first frame's code: a chunk for it could fail too.
import { h, pressable } from './Cards.ts';
import { t, type Key } from './strings.ts';

/** How long the notice stays in play, ms: long enough to read it and reach the button. */
const SHOWN_MS = 10_000;

/**
 * Says what did not load, with a Reload button: after a new release the old chunk is gone, so only a reload helps. One notice at
 * a time. `stays`: the game cannot go on without it, so the notice does not leave. Returns the call that takes it down.
 */
export function showLoadFailed(parent: HTMLElement, key: Key, reload: () => void, stays = false): () => void {
  parent.querySelector('.load-failed')?.remove();
  const button = h('button', { class: 'btn', type: 'button', text: t('load.reload') });
  pressable(button, reload);
  const notice = h('div', { class: 'notice-wrap load-failed' }, h('div', { class: 'tag notice', role: 'alert' }, h('span', { text: t(key) }), button));
  parent.append(notice);
  if (!stays) setTimeout(() => notice.remove(), SHOWN_MS);
  return () => notice.remove();
}
