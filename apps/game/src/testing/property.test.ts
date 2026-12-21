import { describe, expect, it } from 'vitest';
import { bytes, DEFAULT_CASES, forAll, forAllAsync, int, jsonText, jsonValue, runSeed } from './property.ts';

describe('forAll', () => {
  it('runs every case and returns the count', () => {
    let n = 0;
    const run = forAll({ seed: 1 }, (r) => r(), () => { n++; });
    expect(run.cases).toBe(DEFAULT_CASES);
    expect(n).toBe(DEFAULT_CASES);
  });

  it('prints the seed, the case and the input of a failure (a known bad seed)', () => {
    const bad = () => forAll({ seed: 4242, cases: 200 }, (r) => int(r, 0, 9), (v) => { if (v === 7) throw new Error('seven'); });
    expect(bad).toThrow(/property failed: seed 4242, case \d+, input 7: seven/);
    expect(bad).toThrow(/PROPERTY_SEED=4242/);
  });

  it('repeats a failure: the same seed fails at the same case', () => {
    const message = () => {
      try { forAll({ seed: 99, cases: 500 }, (r) => jsonValue(r), (v) => { if (Array.isArray(v) && v.length > 3) throw new Error('long'); }); } catch (e) { return (e as Error).message; }
      return 'passed';
    };
    const first = message();
    expect(first).toMatch(/seed 99, case \d+/);
    expect(message()).toBe(first);
  });

  it('gives the same inputs for the same seed and other inputs for another seed', () => {
    const draw = (seed: number) => { const out: string[] = []; forAll({ seed, cases: 50 }, (r) => jsonText(r), (v) => { out.push(v); }); return out; };
    expect(draw(5)).toEqual(draw(5));
    expect(draw(5)).not.toEqual(draw(6));
  });

  it('runs an async check on every case', async () => {
    let n = 0;
    const run = await forAllAsync({ seed: 3, cases: 100 }, (r) => bytes(r, 8), async () => { n++; });
    expect(run.cases).toBe(100);
    expect(n).toBe(100);
    await expect(forAllAsync({ seed: 3, cases: 10 }, (r) => r(), async () => { throw new Error('no'); })).rejects.toThrow(/seed 3, case 0/);
  });

  it('takes the seed from PROPERTY_SEED when it is set', () => {
    const was = process.env.PROPERTY_SEED;
    try {
      process.env.PROPERTY_SEED = '17';
      expect(runSeed(1)).toBe(17);
      process.env.PROPERTY_SEED = 'x';
      expect(runSeed(1)).toBe(1);
    } finally {
      if (was === undefined) delete process.env.PROPERTY_SEED; else process.env.PROPERTY_SEED = was;
    }
  });
});
