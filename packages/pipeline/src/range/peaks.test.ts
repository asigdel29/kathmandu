import { expect, it, describe } from 'vitest';
import { lonLatToLocal } from '@ktm/geo';
import { buildPeaks, CURATED_PEAKS, parseEle, peaksJson } from './peaks.ts';

/** The curated nodes' `ele` tags as the Nepal extract has them (OSM values, in the order of the list). */
const ELE: Record<string, string> = {
  n2662582253: '2732', n3490869705: '2782', n6333301847: '2551', n5554703308: '2128', n5554697988: '2241', n5554725036: '2150',
  n565159949: '8163', n1781744530: '7893', n4085224089: '7422', n3426381138: '7227', n3495849773: '6500', n982202124: '6966', n2686511084: '7134',
};

/** OPL text of the curated nodes, one per line, as `osmium tags-filter -f opl` writes them. Positions step east and north. */
function opl(skip: string[] = [], overrides: Record<string, string> = {}): string {
  return CURATED_PEAKS.map((c, i) => {
    if (skip.includes(c.id)) return '';
    const ele = overrides[c.id] ?? ELE[c.id];
    const tags = ['natural=peak', 'name=%4e0a%%6d77%'];
    if (ele !== undefined) tags.push(`ele=${ele}`);
    return `${c.id} v1 dV c0 t0 i0 u T${tags.join(',')} x${(85 + i * 0.1).toFixed(6)} y${(27.5 + i * 0.05).toFixed(6)}`;
  }).filter(Boolean).join('\n');
}

describe('peaks', () => {
  it('reads the curated nodes, highest first, with the curated names and positions from lonLatToLocal', () => {
    const peaks = buildPeaks(opl());
    expect(peaks).toHaveLength(CURATED_PEAKS.length);
    expect(peaks.map((p) => p.ele)).toEqual([...peaks.map((p) => p.ele)].sort((a, b) => b - a));
    expect(peaks[0]).toMatchObject({ en: 'Manaslu', ne: 'मनास्लु', kind: 'himal', ele: 8163 });
    expect(peaks.at(-1)).toMatchObject({ en: 'Nagarjun', ne: 'नागार्जुन', kind: 'rim', ele: 2128 });
    const idx = CURATED_PEAKS.findIndex((c) => c.id === 'n5554703308');
    const local = lonLatToLocal(85 + idx * 0.1, 27.5 + idx * 0.05);
    const p = peaks.find((q) => q.id === 'n5554703308')!;
    expect(p.x).toBeCloseTo(local.x, 0);
    expect(p.z).toBeCloseTo(local.z, 0);
  });

  it('keeps the Devanagari display names, not the OSM name tags', () => {
    const peaks = buildPeaks(opl());
    for (const p of peaks) expect(p.ne).toMatch(/[\u0900-\u097F]/);
    expect(peaks.find((p) => p.id === 'n2662582253')!.ne).toBe('शिवपुरी');
    expect(peaks.find((p) => p.id === 'n2686511084')!.ne).toBe('गौरीशङ्कर');
    expect(peaks.find((p) => p.id === 'n2662582253')!.en).toBe('Shivapuri');
  });

  it('throws, naming the peak, when a curated node is missing from the extract', () => {
    expect(() => buildPeaks(opl(['n565159949']))).toThrow(/n565159949 \(Manaslu\) is not in the extract/);
  });

  it('throws, naming the peak, when a curated node has no ele tag or an unparsable one', () => {
    expect(() => buildPeaks(opl([], { n565159949: '' }))).toThrow(/Manaslu.*ele/);
    expect(() => buildPeaks(opl().replace(',ele=2732', ''))).toThrow(/Shivapuri.*ele/);
    expect(() => buildPeaks(opl([], { n982202124: 'high' }))).toThrow(/Dorje Lakpa.*ele.*high/);
  });

  it('parses ele tags with a metre value or a plain number', () => {
    expect(parseEle('2732')).toBe(2732);
    expect(parseEle('2732.5')).toBe(2732.5);
    expect(parseEle('2732 m')).toBe(2732);
    expect(parseEle('~2700')).toBeUndefined();
    expect(parseEle('')).toBeUndefined();
    expect(parseEle(undefined)).toBeUndefined();
  });

  it('writes compact JSON of version 1', () => {
    const text = peaksJson(buildPeaks(opl()));
    expect(text).not.toMatch(/\n|  /);
    const parsed = JSON.parse(text) as { version: number; peaks: { id: string; ele: number; kind: string }[] };
    expect(parsed.version).toBe(1);
    expect(parsed.peaks).toHaveLength(13);
    expect(Object.keys(parsed.peaks[0]!)).toEqual(['id', 'en', 'ne', 'kind', 'ele', 'x', 'z']);
  });

  it('the curated list has 13 unique node ids with Devanagari names', () => {
    expect(new Set(CURATED_PEAKS.map((c) => c.id)).size).toBe(13);
    expect(CURATED_PEAKS.every((c) => /^n\d+$/.test(c.id))).toBe(true);
    expect(CURATED_PEAKS.filter((c) => c.kind === 'rim')).toHaveLength(6);
  });
});
