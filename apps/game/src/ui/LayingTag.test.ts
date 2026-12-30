/** When the tag for ground that is on its way comes and goes. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayingTag } from './LayingTag.ts';

/** Just enough of an element for the tag. */
interface FakeEl { hidden: boolean; textContent: string; className: string; setAttribute(k: string): void }

beforeEach(() => {
  vi.stubGlobal('document', { createElement: (): FakeEl => ({ hidden: false, textContent: '', className: '', setAttribute(k) { if (k === 'hidden') this.hidden = true; } }) });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('says so only for a wait that lasts, and does not flicker over a short gap', () => {
  let el: FakeEl | undefined;
  const tag = new LayingTag({ append: (e: FakeEl) => { el = e; } } as unknown as HTMLElement);
  const shown = (waiting: boolean, ms: number): boolean => { tag.set(waiting, ms); return !el!.hidden; };
  expect(shown(false, 1000)).toBe(false);
  expect(shown(true, 1399)).toBe(false);
  expect(shown(false, 1400)).toBe(false); // over before it was due
  expect(shown(true, 1500)).toBe(false);
  expect(shown(true, 1800)).toBe(true);
  expect(el!.textContent).toBe('Laying out the city');
  expect(shown(false, 1900)).toBe(true);
  expect(shown(true, 2100)).toBe(true); // a gap of a moment
  expect(shown(false, 2500)).toBe(true);
  expect(shown(false, 2600)).toBe(false);
  expect(el!.textContent).toBe('');
});
