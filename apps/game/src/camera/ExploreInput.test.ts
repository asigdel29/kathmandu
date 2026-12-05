import { afterEach, describe, expect, it, vi } from 'vitest';
import { latency } from '../perf/latency.ts';
import { ExploreInput } from './ExploreInput.ts';

type Handler = (e: unknown) => void;

/** A canvas that keeps its listeners, so a test can call them with plain events. */
function fakeCanvas() {
  const handlers = new Map<string, Handler[]>();
  const options = new Map<string, unknown>();
  const rect = vi.fn(() => ({ left: 100, top: 50, width: 800, height: 400 }));
  const canvas = {
    style: {} as Record<string, string>,
    addEventListener: (type: string, f: Handler, opt?: unknown) => { handlers.set(type, [...(handlers.get(type) ?? []), f]); options.set(type, opt); },
    setPointerCapture: vi.fn(),
    getBoundingClientRect: rect,
  };
  const fire = (type: string, e: Record<string, unknown>) => { for (const f of handlers.get(type) ?? []) f({ preventDefault: () => undefined, timeStamp: performance.now(), pointerId: 1, pointerType: 'mouse', button: 0, ...e }); };
  return { canvas: canvas as unknown as HTMLElement, rect, fire, options, handlers };
}

afterEach(() => { latency.drag.clear(); latency.wheel.clear(); latency.dragRun.clear(); latency.wheelRun.clear(); });

describe('ExploreInput', () => {
  it('reads the canvas box once, not in the handlers', () => {
    const { canvas, rect, fire } = fakeCanvas();
    const input = new ExploreInput(canvas);
    expect(rect).toHaveBeenCalledTimes(1);
    fire('pointerdown', { clientX: 500, clientY: 250 });
    for (let i = 0; i < 10; i++) fire('pointermove', { clientX: 500 + i, clientY: 250 });
    fire('wheel', { clientX: 500, clientY: 250, deltaY: 100, deltaMode: 0 });
    fire('dblclick', { clientX: 500, clientY: 250 });
    expect(rect).toHaveBeenCalledTimes(1);
    expect(input.drain().dragAt).toBeDefined();
  });

  it('turns a pointer position into the view\'s coordinates from the box it has', () => {
    const { canvas, fire } = fakeCanvas();
    const input = new ExploreInput(canvas);
    fire('pointerdown', { clientX: 500, clientY: 250 }); // the box centre: (100 + 400, 50 + 200)
    const g = input.drain();
    expect(g.dragStart!.x).toBeCloseTo(0, 6);
    expect(g.dragStart!.y).toBeCloseTo(0, 6);
    fire('pointermove', { clientX: 900, clientY: 50 }); // the top right corner
    const m = input.drain();
    expect(m.dragAt!.x).toBeCloseTo(1, 6);
    expect(m.dragAt!.y).toBeCloseTo(1, 6);
  });

  it('times a drag and a wheel notch from the event stamp to the end of the handler', () => {
    const { canvas, fire } = fakeCanvas();
    new ExploreInput(canvas);
    fire('pointerdown', { clientX: 500, clientY: 250 });
    fire('pointermove', { clientX: 510, clientY: 250, timeStamp: performance.now() - 5 });
    fire('wheel', { clientX: 500, clientY: 250, deltaY: -100, deltaMode: 0, timeStamp: performance.now() - 7 });
    expect(latency.drag.read().v[0]).toBeGreaterThanOrEqual(5);
    expect(latency.wheel.read().v[0]).toBeGreaterThanOrEqual(7);
    expect(latency.dragRun.read().v[0]).toBeLessThan(5);
  });

  it('keeps the wheel cancelable (a pinch must not zoom the page) and the other listeners out of the way', () => {
    const { canvas, options } = fakeCanvas();
    new ExploreInput(canvas);
    expect(options.get('wheel')).toEqual({ passive: false });
  });
});
