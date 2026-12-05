import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExploreHud } from './ExploreHud.ts';

/** Just enough of an element for `h` and `pressable`: children, attributes, a class list and a click. */
class FakeEl {
  className = ''; innerHTML = ''; textContent = '';
  attrs = new Map<string, string>();
  kids: FakeEl[] = [];
  private on = new Map<string, ((e: { detail: number }) => void)[]>();
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); }
  append(...c: FakeEl[]): void { this.kids.push(...c); }
  addEventListener(t: string, f: (e: { detail: number }) => void): void { this.on.set(t, [...(this.on.get(t) ?? []), f]); }
  blur(): void {}
  click(): void { for (const f of this.on.get('click') ?? []) f({ detail: 1 }); }
  querySelector(sel: string): FakeEl | null { return this.has(sel.slice(1)) ? this : this.kids.map((k) => k.querySelector(sel)).find(Boolean) ?? null; }
  has(cls: string): boolean { return this.className.split(' ').includes(cls); }
}

const hudOf = () => {
  const hud = new FakeEl('div');
  const tl = new FakeEl('div'); tl.className = 'hud-tl';
  const cam = new FakeEl('div'); cam.className = 'hud-cam';
  hud.append(tl, cam);
  return { hud, tl, cam };
};

beforeEach(() => { vi.stubGlobal('document', { createElement: (t: string) => new FakeEl(t) }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('the explore buttons of the HUD, made in the core', () => {
  it('are in the HUD at once, with the counter as the explore chunk will show it', () => {
    const { hud, tl, cam } = hudOf();
    const x = new ExploreHud(hud as unknown as HTMLElement, 3, 42);
    expect(tl.kids).toContain(x.counter as unknown as FakeEl);
    expect(cam.kids[0]!.kids).toEqual([x.searchBtn, x.photoBtn]);
    expect((x.counter as unknown as FakeEl).attrs.get('aria-label')).toBe('Landmarks, 3/42 visited (L)');
    expect((x.counter as unknown as FakeEl).kids[1]!.textContent).toBe('3/42');
  });

  it('keep a press made before the cards exist and give it to them once, as they come', () => {
    const { hud } = hudOf();
    const x = new ExploreHud(hud as unknown as HTMLElement, 0, 42);
    (x.searchBtn as unknown as FakeEl).click();
    expect(x.pending).toBe('search');
    const seen: string[] = [];
    x.bind('search', () => seen.push('search')); x.bind('landmarks', () => seen.push('landmarks')); x.bind('photo', () => seen.push('photo'));
    expect(seen).toEqual([]);
    x.replay();
    expect(seen).toEqual(['search']);
    x.replay();
    expect(seen).toEqual(['search']); // once
    (x.photoBtn as unknown as FakeEl).click(); (x.counter as unknown as FakeEl).click();
    expect(seen).toEqual(['search', 'photo', 'landmarks']); // later presses go straight to the cards
  });

  it('keep the last press when several come before the cards', () => {
    const { hud } = hudOf();
    const x = new ExploreHud(hud as unknown as HTMLElement, 0, 42);
    (x.counter as unknown as FakeEl).click(); (x.photoBtn as unknown as FakeEl).click();
    expect(x.pending).toBe('photo');
  });
});
