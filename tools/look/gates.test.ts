import { describe, expect, it } from 'vitest';
import { FRAMES, SIZE, BREAKS, groupByPage, shotArg, withQuery } from './frames.ts';
import { HARD_METRICS, diffTable, missing, overall, summaryTable, verdict, type Check, type Row } from './gates.ts';
import known from './known.json' with { type: 'json' };

const pass = (metric: string, value: number | string | null = 0.5): Check => ({ metric, value, status: 'PASS' });
const warn = (metric: string, value: number | string | null = 0.5): Check => ({ metric, value, status: 'WARN' });

describe('verdict', () => {
  it('passes when every gated metric passes; info rows are ignored', () => {
    const v = verdict([pass('lumaP50'), pass('satMean'), { metric: 'lumaMean', value: 0.5, status: 'info' }]);
    expect(v).toMatchObject({ result: 'PASS', pass: 2, warn: [], fail: [], known: [] });
  });

  it('a WARN on a detail metric passes with a note', () => {
    const v = verdict([pass('lumaP50'), warn('printDetail'), warn('barePct'), warn('cornerCentre')]);
    expect(v.result).toBe('WARN');
    expect(v.warn).toEqual(['printDetail', 'barePct', 'cornerCentre']);
    expect(v.fail).toEqual([]);
  });

  it('a WARN on every hard metric fails', () => {
    for (const m of HARD_METRICS) expect(verdict([warn(m)])).toMatchObject({ result: 'FAIL', fail: [m] });
  });

  it('a known gap is tolerated inside its limit and fails outside it', () => {
    const k = { lumaP95: { min: 0.4, why: 'interim' } };
    expect(verdict([warn('lumaP95', 0.45)], { known: k })).toMatchObject({ result: 'WARN', known: ['lumaP95'], fail: [] });
    expect(verdict([warn('lumaP95', 0.39)], { known: k })).toMatchObject({ result: 'FAIL', fail: ['lumaP95'] });
    expect(verdict([warn('clipPct', 3)], { known: k })).toMatchObject({ result: 'FAIL', fail: ['clipPct'] });
    expect(verdict([warn('lumaP95', 0.95)], { known: { lumaP95: { max: 0.99, why: 'x' } } }).result).toBe('WARN');
  });

  it('a diagnostic frame never fails on a hard metric', () => {
    expect(verdict([warn('lumaP5', 0), warn('shadowWarmth', 0), warn('barePct')], { diagnostic: true })).toMatchObject({ result: 'WARN', fail: [], warn: ['lumaP5', 'shadowWarmth', 'barePct'] });
  });

  it('a missing frame fails', () => {
    expect(missing('no frame saved')).toMatchObject({ result: 'FAIL', fail: ['no frame saved'] });
  });
});

describe('report', () => {
  const rows: Row[] = [
    { name: 'a', profile: 'storybook', what: '', verdict: verdict([pass('lumaP50')]) },
    { name: 'b', profile: 'night', what: '', verdict: verdict([warn('lumaP95', 0.3), warn('barePct')]) },
  ];
  it('lists every frame, failures first in the notes', () => {
    const t = summaryTable(rows);
    expect(t).toContain('| a | storybook | PASS | 1 | - |');
    expect(t).toContain('| b | night | FAIL | 0 | FAIL: lumaP95; warn: barePct |');
  });
  it('the run fails when any frame fails, warns when any warns', () => {
    expect(overall(rows)).toBe('FAIL');
    expect(overall([rows[0]!])).toBe('PASS');
    expect(overall([{ ...rows[0]!, verdict: verdict([warn('barePct')]) }])).toBe('WARN');
  });
  it('the frame diff counts in the run result: a failed diff fails, no baseline warns', () => {
    const ok = rows[0]!;
    expect(overall([{ ...ok, diff: { result: 'PASS', note: '-', changedPct: 0, mad: 0 } }])).toBe('PASS');
    expect(overall([{ ...ok, diff: { result: 'FAIL', note: 'changed 3.00 % > 0.10 %', changedPct: 3, mad: 0.01 } }])).toBe('FAIL');
    expect(overall([{ ...ok, diff: { result: 'WARN', note: 'no baseline' } }])).toBe('WARN');
  });
  it('lists the diff of every frame against its reference', () => {
    const t = diffTable([
      { ...rows[0]!, diff: { result: 'PASS', note: '-', changedPct: 0, mad: 0 } },
      { ...rows[1]!, diff: { result: 'WARN', note: 'no baseline' } },
      { ...rows[1]!, name: 'c' },
    ], 'linux-swiftshader');
    expect(t).toContain('linux-swiftshader');
    expect(t).toContain('| a | PASS | 0.00 % | 0.0000 | - |');
    expect(t).toContain('| b | WARN | - | - | no baseline |');
    expect(t).toContain('| c | - | - | - | not compared |');
  });
});

describe('frames', () => {
  it('has unique names and a known profile each', () => {
    expect(new Set(FRAMES.map((f) => f.name)).size).toBe(FRAMES.length);
    for (const f of FRAMES) expect(['storybook', 'dusk', 'night']).toContain(f.profile);
    expect(SIZE).toBe('1920x1080');
  });
  it('covers the spec QA frames: Hanuman overview, midrise and key, Thamel at night, Swayambhu at dusk, the test card', () => {
    const byName = Object.fromEntries(FRAMES.map((f) => [f.name, f]));
    expect(byName['hanuman-overview']).toMatchObject({ shot: 'overview', profile: 'storybook' });
    expect(byName['hanuman-midrise']).toMatchObject({ shot: 'midrise' });
    expect(byName['hanuman-key']).toMatchObject({ shot: 'key', diagnostic: true });
    expect(byName['thamel-night']).toMatchObject({ profile: 'night' });
    expect(byName['thamel-night']?.page).toContain('t=20:30');
    expect(byName['swayambhu-dusk']).toMatchObject({ profile: 'dusk' });
    expect(byName['swayambhu-dusk']?.page).toContain('t=16:45');
    expect(byName['test-card']?.shot).toBe('test');
  });
  it('groups the three Hanuman shots into one page session, in order', () => {
    const g = groupByPage(FRAMES);
    const h = g.find((x) => x.page.includes('x14_y17'))!;
    expect(h.frames.map((f) => f.name)).toEqual(['hanuman-overview', 'hanuman-midrise', 'hanuman-key']);
    expect(g.reduce((n, x) => n + x.frames.length, 0)).toBe(FRAMES.length);
  });
  it('adds a query and names the saved file', () => {
    expect(withQuery('index.html', 'exposure=2')).toBe('index.html?exposure=2');
    expect(withQuery('index.html?tile=x14_y17', 'exposure=2')).toBe('index.html?tile=x14_y17&exposure=2');
    expect(withQuery('index.html', '')).toBe('index.html');
    expect(shotArg(FRAMES[1]!)).toBe('hanuman-overview:overview');
    expect(BREAKS.exposure).toBe('exposure=2');
  });
  it('known gaps name frames and metrics that exist and are hard', () => {
    const names = new Set(FRAMES.map((f) => f.name));
    for (const [frame, gaps] of Object.entries(known)) {
      expect(names.has(frame)).toBe(true);
      for (const m of Object.keys(gaps)) expect(HARD_METRICS as readonly string[]).toContain(m);
    }
  });
});
