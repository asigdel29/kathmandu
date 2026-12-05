import { describe, expect, it } from 'vitest';
import { honoured, wantsLowLatency, withLowLatency } from './lowLatency.ts';

const fakeCanvas = () => { const seen: { type: string; attrs?: Record<string, unknown> }[] = []; return { seen, getContext(type: string, attrs?: Record<string, unknown>) { seen.push({ type, attrs }); return {}; } }; };

describe('the low-latency canvas', () => {
  it('asks for a desynchronized WebGL context and keeps what the renderer asked for', () => {
    const c = withLowLatency(fakeCanvas(), true);
    c.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
    expect(c.seen[0]).toEqual({ type: 'webgl2', attrs: { antialias: false, powerPreference: 'high-performance', desynchronized: true } });
  });
  it('leaves a 2d context alone, and leaves the canvas alone when it is off', () => {
    const c = withLowLatency(fakeCanvas(), true);
    c.getContext('2d', { willReadFrequently: true });
    expect(c.seen[0]!.attrs).toEqual({ willReadFrequently: true });
    const off = withLowLatency(fakeCanvas(), false);
    off.getContext('webgl2', { antialias: false });
    expect(off.seen[0]!.attrs).toEqual({ antialias: false });
  });
  it('reads back whether the platform honoured it', () => {
    expect(honoured({ getContextAttributes: () => ({ desynchronized: true }) })).toBe(true);
    expect(honoured({ getContextAttributes: () => ({ desynchronized: false }) })).toBe(false);
    expect(honoured({ getContextAttributes: () => null })).toBe(false);
    expect(honoured(null)).toBe(false);
  });
  it('is on for a player, off for an automated run, and the query overrides both', () => {
    expect(wantsLowLatency('', false)).toBe(true);
    expect(wantsLowLatency('', true)).toBe(false);
    expect(wantsLowLatency('?desync=0', false)).toBe(false);
    expect(wantsLowLatency('?desync=1', true)).toBe(true);
  });
});
