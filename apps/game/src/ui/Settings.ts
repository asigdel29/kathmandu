/**
 * The settings card: text size, motion comfort, the language and the keys. A "Settings" button in the pause menu opens it
 * (it is part of the late interface chunk, like the credits, and adds its button to the pause menu when it arrives). Everything
 * on it works with the keyboard: Tab moves between its buttons, Enter or Space presses one, Esc closes the card. To change a key,
 * press its row, then the new key; Esc leaves the key as it was. A key another action has, or one the menus need, is refused with a line
 * that says why. The choices are kept at once in their own storage entry (`state/settings.ts`).
 */
import { ACTIONS, keymap, RESERVED, type ActionId } from '../input/keymap.ts';
import { motionNow, settingsNow, TEXT_SCALES, updateSettings, type MotionChoice, type TextScale } from '../state/settings.ts';
import { Card, h, pressable } from './Cards.ts';
import type { Trigger } from './motion.ts';
import { cap, heading, sheet } from './parts.ts';
import { lang, t, type Key } from './strings.late.ts';

/** The pause menu's dialog, as `Menus.ts` marks it. */
const PAUSE_DIALOG = '[data-card="pause"]';
const OPEN_CLASS = 'settings-open';
const SIZE_LABEL: Record<TextScale, Key> = { 1: 'set.normal', 1.25: 'set.large', 1.5: 'set.largest' };
const MOTION: readonly { id: keyof MotionChoice; label: Key }[] = [
  { id: 'shake', label: 'set.shake' }, { id: 'lead', label: 'set.lead' }, { id: 'ui', label: 'set.uiMotion' },
];
/** Each language in its own name. */
const LANGS = { en: 'English', ne: 'नेपाली' } as const;

const press = (b: HTMLElement, on: boolean) => b.setAttribute('aria-pressed', String(on));

export interface SettingsUi { card: Card; open(trigger: Trigger): void; close(trigger: Trigger): void }

function build(root: HTMLElement, pause: HTMLElement, menu: HTMLElement): SettingsUi {
  const note = h('p', { class: 'set-note', role: 'status', 'aria-live': 'polite' });

  // text size
  const sizes = TEXT_SCALES.map((s) => {
    const b = h('button', { class: 'btn', type: 'button', 'data-text': String(s) }, h('span', { text: t(SIZE_LABEL[s]) }));
    pressable(b, () => { updateSettings({ text: s }); sync(); });
    return b;
  });

  // motion: each switch shows what moves now (the system's choice until the player makes one)
  const motion = MOTION.map((m) => {
    const state = h('span', { class: 'set-state' });
    const b = h('button', { class: 'btn set-switch', type: 'button', 'data-motion': m.id }, h('span', { text: t(m.label) }), state);
    pressable(b, () => { updateSettings({ motion: { [m.id]: !motionNow()[m.id] } }); sync(); });
    return { m, b, state };
  });
  const system = h('button', { class: 'btn', type: 'button', 'data-motion': 'system' }, h('span', { text: t('set.system') }));
  pressable(system, () => { updateSettings({ motion: { shake: null, lead: null, ui: null } }); sync(); });

  // language: applies when the game next loads
  const langs = (['en', 'ne'] as const).map((l) => {
    const b = h('button', { class: 'btn', type: 'button', 'data-lang': l, lang: l }, h('span', { text: LANGS[l] }));
    pressable(b, () => { updateSettings({ lang: l }); sync(); note.textContent = l === lang() ? '' : t('set.langNote'); });
    return b;
  });

  // keys: a row per action; pressing one waits for the next key
  let waiting: { id: ActionId; row: HTMLButtonElement } | undefined;
  const keyRows = ACTIONS.map((a) => {
    const capEl = cap('');
    const row = h('button', { class: 'row set-key', type: 'button', 'data-action': a.id }, h('span', { class: 'what', text: t(a.label) }), capEl);
    pressable(row, () => { waiting = { id: a.id, row }; note.textContent = t('set.press'); row.dataset.waiting = 'true'; capEl.textContent = '…'; });
    return { a, row, capEl };
  });
  const resetKeys = h('button', { class: 'btn', type: 'button' }, h('span', { text: t('set.resetKeys') }));
  pressable(resetKeys, () => { keymap.reset(); note.textContent = ''; sync(); });

  const closeBtn = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: t('set.close') }), cap('Esc'));
  const body = h('div', { class: 'set-body', tabindex: '-1' },
    h('div', { class: 'set-label', text: t('set.text') }), h('div', { class: 'set-grid three' }, ...sizes),
    h('div', { class: 'set-label', text: t('set.motion') }), h('div', { class: 'set-grid one' }, ...motion.map((x) => x.b), system),
    h('div', { class: 'set-label', text: t('set.lang') }), h('div', { class: 'set-grid two' }, ...langs),
    h('div', { class: 'set-label', text: t('set.keys') }), h('div', { class: 'rows set-keys' }, ...keyRows.map((k) => k.row)), resetKeys);
  const hinge = h('div', { class: 'stack settings' }, sheet('back2'), sheet('back1'),
    h('div', { class: 'sheet front' }, heading('सेटिङ', 'Settings'), body, note, h('div', { class: 'foot' }, closeBtn)));
  const card = new Card(h('div', { class: 'center settings-wrap', role: 'dialog', 'aria-label': t('set.aria'), 'data-card': 'settings' }, hinge), hinge, 'top');

  function sync(): void {
    const s = settingsNow(), now = motionNow();
    for (const b of sizes) press(b, Number(b.dataset.text) === s.text);
    for (const { m, b, state } of motion) { press(b, now[m.id]); state.textContent = t(now[m.id] ? 'set.on' : 'set.off'); }
    press(system, s.motion.shake === null && s.motion.lead === null && s.motion.ui === null);
    for (const b of langs) press(b, b.dataset.lang === (s.lang ?? lang()));
    for (const k of keyRows) {
      const c = keymap.capOf(k.a.code);
      k.capEl.textContent = c;
      k.row.setAttribute('aria-label', t('set.rowAria', { action: t(k.a.label), key: c }));
      delete k.row.dataset.waiting;
    }
  }

  const stopWaiting = (): void => { waiting = undefined; sync(); };
  const open = (trigger: Trigger): void => {
    sync();
    note.textContent = '';
    card.set(true, trigger);
    document.body.classList.add(OPEN_CLASS);
    queueMicrotask(() => sizes[0]!.parentElement!.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true }));
  };
  const close = (trigger: Trigger): void => {
    if (!card.isOpen) return;
    waiting = undefined;
    card.set(false, trigger);
    document.body.classList.remove(OPEN_CLASS);
    if (trigger === 'key' && pause.dataset.open === 'true') openBtn.focus({ preventScroll: true });
  };
  const triggerOf = (e: MouseEvent): Trigger => (e.detail > 0 ? 'pointer' : 'key');
  const openBtn = h('button', { class: 'btn', type: 'button' }, h('span', { text: t('set.open') }));
  openBtn.addEventListener('click', (e) => open(triggerOf(e)));
  closeBtn.addEventListener('click', (e) => close(triggerOf(e)));

  // While the card is open the keys are its own: a key being changed takes the next key, Esc closes, and no key reaches the game.
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (!card.isOpen) return;
    e.stopImmediatePropagation();
    if (waiting) {
      e.preventDefault();
      if (e.code === 'Escape') { note.textContent = ''; stopWaiting(); return; }
      const { id, row } = waiting;
      const other = keymap.owner(e.code);
      const capText = keymap.capOf(other ? ACTIONS.find((x) => x.id === other)!.code : e.code, e.code.replace(/^Key|^Digit/, ''));
      if (RESERVED.has(e.code)) note.textContent = t('set.reserved', { key: capText });
      else if (other && other !== id) note.textContent = t('set.taken', { key: capText, action: t(ACTIONS.find((x) => x.id === other)!.label) });
      else { keymap.set(id, e.code); note.textContent = ''; }
      stopWaiting();
      row.focus({ preventScroll: true });
      return;
    }
    if (e.code === 'Escape') { e.preventDefault(); close('key'); }
  }, { capture: true });
  // the settings belong to the pause menu: they go when it does
  new MutationObserver(() => { if (pause.dataset.open !== 'true') close('key'); }).observe(pause, { attributes: true, attributeFilter: ['data-open'] });

  menu.append(openBtn);
  root.append(card.outer);
  return { card, open, close };
}

/** Add the settings card to the paper interface in `root`, once the pause menu is there. */
export function mountSettings(root: HTMLElement | null = document.getElementById('paper-ui')): void {
  if (!root) return;
  const tryBuild = (): boolean => {
    const pause = root.querySelector<HTMLElement>(PAUSE_DIALOG);
    const menu = pause?.querySelector<HTMLElement>('.menu');
    if (!pause || !menu) return false;
    build(root, pause, menu);
    return true;
  };
  if (tryBuild()) return;
  const waiting = new MutationObserver(() => { if (tryBuild()) waiting.disconnect(); });
  waiting.observe(root, { childList: true });
}
