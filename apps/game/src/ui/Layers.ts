/**
 * The layers panel: a small paper button and a card of switches for the optional layers of the world. Today it holds
 * "Air traffic". The choice is kept in localStorage; `L` opens and closes the card. Repeated actions do not animate
 * (docs/paper-spec.md, Interface motion): the card appears at once.
 */
import { t } from './strings.ts';

export interface LayerState { air: boolean }
export const LAYERS_KEY = 'ktm.layers';
export const DEFAULT_LAYERS: LayerState = { air: true };

interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function loadLayers(store: Store | undefined, search = ''): LayerState {
  const out = { ...DEFAULT_LAYERS };
  try { const raw = store?.getItem(LAYERS_KEY); if (raw) { const j = JSON.parse(raw) as Partial<LayerState>; if (typeof j.air === 'boolean') out.air = j.air; } } catch { /* a bad value: defaults */ }
  const q = new URLSearchParams(search).get('air');
  if (q === '0') out.air = false; else if (q === '1') out.air = true;
  return out;
}

export function saveLayers(store: Store | undefined, s: LayerState): void { try { store?.setItem(LAYERS_KEY, JSON.stringify(s)); } catch { /* storage denied */ } }

export class Layers {
  private readonly btn: HTMLButtonElement;
  private readonly card: HTMLElement;
  private readonly air: HTMLInputElement;

  constructor(parent: HTMLElement, private state: LayerState, private readonly onChange: (s: LayerState) => void, private readonly store?: Store) {
    this.btn = document.createElement('button'); this.btn.id = 'layers-btn'; this.btn.type = 'button'; this.btn.textContent = t('layers.title'); this.btn.setAttribute('aria-expanded', 'false');
    this.card = document.createElement('div'); this.card.id = 'layers-panel'; this.card.hidden = true;
    const title = document.createElement('div'); title.className = 'title'; title.textContent = t('layers.title');
    const row = document.createElement('label'); row.className = 'row';
    this.air = document.createElement('input'); this.air.type = 'checkbox'; this.air.id = 'layer-air'; this.air.checked = state.air;
    const text = document.createElement('span'); text.textContent = t('layers.air');
    // shown while the feed's banner is up (air/layers.css): a phone has no room for the banner itself
    const down = document.createElement('span'); down.className = 'feed-note'; down.textContent = t('layers.feedDown');
    row.append(this.air, text, down);
    this.card.append(title, row);
    parent.append(this.btn, this.card);
    this.btn.addEventListener('click', () => this.toggle());
    this.air.addEventListener('change', () => this.set({ ...this.state, air: this.air.checked }));
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code !== 'KeyL' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      this.toggle();
    });
  }

  toggle(open = this.card.hidden): void { this.card.hidden = !open; this.btn.setAttribute('aria-expanded', String(open)); }
  get isOpen(): boolean { return !this.card.hidden; }
  get value(): LayerState { return this.state; }

  set(next: LayerState): void {
    this.state = next; this.air.checked = next.air;
    saveLayers(this.store, next);
    this.onChange(next);
  }
}
