import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModeBar } from './ModeBar.ts';

/** Just enough of an element for `h` and the bar: children, attributes, a dataset and a click. */
class FakeEl {
  className = ''; innerHTML = ''; textContent = '';
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  kids: FakeEl[] = [];
  private on = new Map<string, ((e: { detail: number; pointerType?: string }) => void)[]>();
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); }
  append(...c: FakeEl[]): void { this.kids.push(...c); }
  appendChild(c: FakeEl): void { this.kids.push(c); }
  addEventListener(t: string, f: (e: { detail: number }) => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  blur(): void {}
  click(): void { for (const f of this.on.get('click') ?? []) f({ detail: 1 }); }
}

beforeEach(() => { vi.stubGlobal('document', { createElement: (t: string) => new FakeEl(t) }); });
afterEach(() => { vi.unstubAllGlobals(); });

const tabOf = (bar: ModeBar, m: 'walk' | 'drive' | 'sail' | 'fly') => bar.button(m) as unknown as FakeEl;

describe('the mode bar, made in the core before what its tabs open exists', () => {
  it('is in the page with its four tabs at once, Walk selected', () => {
    const parent = new FakeEl('div');
    const bar = new ModeBar(parent as unknown as HTMLElement);
    expect(parent.kids).toContain(bar.root as unknown as FakeEl);
    expect((bar.root as unknown as FakeEl).kids.filter((k) => k.tag === 'button')).toHaveLength(4);
    expect(bar.current).toBe('walk');
    expect(tabOf(bar, 'walk').dataset.selected).toBe('true');
  });

  it('keeps a tab pressed before the actions are bound and runs it once they are', () => {
    const bar = new ModeBar(new FakeEl('div') as unknown as HTMLElement);
    tabOf(bar, 'sail').click();
    expect(bar.pending).toBe('sail');
    const seen: string[] = [];
    bar.bind({ onWalk: () => seen.push('walk'), onDrive: () => seen.push('drive'), onSail: () => seen.push('sail'), onFly: () => seen.push('fly') });
    expect(seen).toEqual([]);
    bar.replay();
    expect(seen).toEqual(['sail']);
    bar.replay();
    expect(seen).toEqual(['sail']); // once
    tabOf(bar, 'fly').click(); tabOf(bar, 'drive').click();
    expect(seen).toEqual(['sail', 'fly', 'drive']); // later presses go straight to the actions
    expect(bar.pending).toBeUndefined();
  });

  it('keeps the last of several tabs pressed early', () => {
    const bar = new ModeBar(new FakeEl('div') as unknown as HTMLElement);
    tabOf(bar, 'drive').click(); tabOf(bar, 'walk').click();
    expect(bar.pending).toBe('walk');
  });
});
