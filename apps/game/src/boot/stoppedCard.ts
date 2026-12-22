/** The paper card over a stopped picture (a lost drawing context), in the same sheets as the pause card (`ui/paperUi.css`). Loaded only when it is needed (boot/errors.ts). */
import { STOPPED_TEXT } from './errors.ts';

export function showStoppedCard(parent: HTMLElement): HTMLElement {
  const old = document.getElementById('picture-stopped');
  if (old) return old;
  const el = (tag: string, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const outer = el('div', 'center card'); outer.id = 'picture-stopped';
  outer.setAttribute('role', 'alertdialog'); outer.setAttribute('aria-label', 'The picture stopped');
  outer.dataset.open = 'true'; outer.dataset.hinge = 'top'; outer.dataset.motion = 'instant';
  outer.style.zIndex = '40'; // over every other card and the HUD: nothing behind it moves any more
  const stack = el('div', 'stack pause hinge');
  const front = el('div', 'sheet front');
  const h2 = el('h2'); const dev = el('span', 'dev', 'चित्र रोकियो'); dev.lang = 'ne'; h2.append(dev, el('span', 'latin', 'The picture stopped'));
  const line = el('p', 'line', STOPPED_TEXT);
  const reload = el('button', 'btn primary') as HTMLButtonElement; reload.type = 'button'; reload.append(el('span', '', 'Reload'));
  reload.addEventListener('click', () => location.reload());
  const menu = el('div', 'menu'); menu.append(reload);
  front.append(h2, line, menu);
  stack.append(el('div', 'sheet back2'), el('div', 'sheet back1'), front);
  outer.append(stack);
  parent.append(outer);
  reload.focus();
  return outer;
}
