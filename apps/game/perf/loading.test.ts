import { describe, expect, it } from 'vitest';
import { loadFigures, medianLoad, RISE_S, tileInAt, type LoadInput } from './loading.ts';

const base = (over: Partial<LoadInput> = {}): LoadInput => ({
  paintMs: 40, htmlMs: 20, readyMs: 700, lateMs: [], start: new Map([['a', 0], ['b', 1]]), tiles: {}, resources: [], frames: [], long: [], ...over,
});

describe('tileInAt', () => {
  it('is the moment a tile first stood at the detail it needs, not as a preview', () => {
    expect(tileInAt({ st: '0', at: [[100, 'p'], [900, '0']] }, 0)).toBe(900);
    expect(tileInAt({ st: 'p', at: [[100, 'p']] }, 0)).toBe(Infinity);
    expect(tileInAt(undefined, 1)).toBe(Infinity);
  });
});

describe('a build with no loading screen', () => {
  it('is loaded when the last thing the first view needs has arrived and stood', () => {
    const f = loadFigures(base({
      tiles: { a: { st: '0', at: [[300, 'p'], [1000, '0']] }, b: { st: '1', at: [[1200, '1']] } },
      lateMs: [800, 1500], resources: [{ name: 'http://h/assets/x.js', startTime: 100, responseEnd: 4000 }],
    }));
    expect(f.handoffS).toBe(0.7); // the first frame is what the player has
    expect(f.loadedS).toBe(4); // the last script
    const g = loadFigures(base({ tiles: { a: { st: '0', at: [[3000, '0']] }, b: { st: '1', at: [[1200, '1']] } } }));
    expect(g.loadedS).toBe(3 + RISE_S);
  });
  it('counts what arrives in the ten seconds after the first frame', () => {
    const f = loadFigures(base({
      tiles: { a: { st: '0', at: [[3000, '0']] }, b: { st: '1', at: [[200, '1']] }, z: { st: '1', at: [[5000, '1']] } },
      resources: [{ name: 'http://h/assets/late.js', startTime: 1000, responseEnd: 1200 }, { name: 'http://h/world/tiles/a/x.glb', startTime: 1000, responseEnd: 1200 }],
      lateMs: [900, 12_000], frames: [1000, 1016, 1100, 1116, 20_000], long: [{ start: 1050, duration: 80 }, { start: 1500, duration: 30 }],
    }));
    expect(f.startTilesAdded).toBe(1);
    expect(f.otherTilesAdded).toBe(1);
    expect(f.modules).toBe(1);
    expect(f.lateParts).toBe(1);
    expect(f.framesOver50).toBe(1);
    expect(f.worstFrameMs).toBe(84);
    expect(f.longTasks).toBe(1);
  });
});

describe('a build with a loading screen', () => {
  const f = loadFigures(base({
    readyMs: 700, handoffMs: 2000, loadedMs: 2300,
    tiles: { a: { st: '0', at: [[1800, '0']] }, b: { st: '1', at: [[1500, '1']] }, z: { st: '1', at: [[3000, '1']] } },
    resources: [{ name: 'http://h/assets/a.js', startTime: 10, responseEnd: 500 }],
    frames: [2000, 2016, 2032, 6000], long: [],
  }));
  it('is loaded when the screen is gone', () => { expect(f.loadedS).toBe(2.3); expect(f.handoffS).toBe(2); });
  it('has nothing of the first view arriving after the hand-off', () => {
    expect(f.startTilesAdded).toBe(0);
    expect(f.otherTilesAdded).toBe(1);
    expect(f.modules).toBe(0);
    expect(f.framesOver50).toBe(1); // the gap to the 6000 ms frame
  });
});

it('takes the median of runs figure by figure', () => {
  const f = (n: number) => loadFigures(base({ readyMs: n }));
  expect(medianLoad([f(900), f(700), f(800)]).firstFrameS).toBe(0.8);
});
