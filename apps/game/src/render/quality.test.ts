/** Checks the choice of the drawing quality and the settings of the full and the lite picture. */
import { describe, expect, it } from 'vitest';
import { pickQuality, QUALITY } from './quality.ts';

describe('pickQuality', () => {
  const env = { search: '', coarsePointer: false, capture: false };
  it('gives a mouse the full look and a finger the lite one', () => {
    expect(pickQuality(env)).toBe('full');
    expect(pickQuality({ ...env, coarsePointer: true })).toBe('lite');
  });
  it('gives a capture the full look on any device', () => {
    expect(pickQuality({ ...env, coarsePointer: true, capture: true })).toBe('full');
  });
  it('lets the query decide', () => {
    expect(pickQuality({ ...env, search: '?quality=lite' })).toBe('lite');
    expect(pickQuality({ ...env, search: '?quality=lite', capture: true })).toBe('lite');
    expect(pickQuality({ ...env, search: '?quality=full', coarsePointer: true })).toBe('full');
    expect(pickQuality({ ...env, search: '?quality=best', coarsePointer: true })).toBe('lite');
  });
});

describe('QUALITY', () => {
  it('keeps the full look as the paper spec has it', () => {
    expect(QUALITY.full).toEqual({ pixelRatioCap: 1.5, dynLevels: [1, 0.75, 0.5], shadowMap: 4096, blockerSamples: 16, filterSamples: 24, msaa: 4, maxTraffic: 60, maxPeople: 120, printShare: 1 });
  });
  it('makes lite cheaper in every part, and never dearer', () => {
    const f = QUALITY.full, l = QUALITY.lite;
    expect(l.pixelRatioCap).toBeLessThanOrEqual(f.pixelRatioCap);
    expect(l.shadowMap).toBeLessThan(f.shadowMap);
    expect(l.blockerSamples).toBeLessThan(f.blockerSamples);
    expect(l.filterSamples).toBeLessThan(f.filterSamples);
    expect(l.msaa).toBeLessThan(f.msaa);
    expect(l.maxTraffic).toBeLessThan(f.maxTraffic);
    expect(l.maxPeople).toBeLessThan(f.maxPeople);
    expect(Math.min(...l.dynLevels)).toBeLessThan(Math.min(...f.dynLevels));
    for (const levels of [f.dynLevels, l.dynLevels]) { expect(levels[0]).toBe(1); expect([...levels].sort((a, b) => b - a)).toEqual([...levels]); }
  });
});
