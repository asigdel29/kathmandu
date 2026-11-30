import { describe, expect, it } from 'vitest';
import { launchXZ, SAIL_LAUNCHES } from './launches.ts';
import { PickerState, driveRows, flyRows, pickerRows, sailRows } from './pickers.ts';

const taudaha = launchXZ(SAIL_LAUNCHES.find((l) => l.id === 'taudaha')!);

describe('picker rows', () => {
  it('lists every vehicle in Drive, each choosing its own type', () => {
    const rows = driveRows();
    expect(rows.length).toBe(14);
    for (const r of rows) expect(r.action).toEqual({ kind: 'drive', type: r.id });
  });

  it('lists the boat launches nearest first, each carrying the chosen boat and its distance', () => {
    const rows = sailRows(taudaha, 'pedal');
    expect(rows[0]!.id).toBe('taudaha');
    expect(rows[0]!.sub).toContain('Taudaha');
    expect(rows[0]!.action).toEqual({ kind: 'sail', boat: 'pedal', launch: 'taudaha' });
    expect(rows.length).toBe(SAIL_LAUNCHES.length);
    const km = rows.map((r) => r.sub.split('· ')[1]!).map((s) => (s.endsWith('km') ? parseFloat(s) * 1000 : parseFloat(s)));
    for (let i = 1; i < km.length; i++) expect(km[i]!).toBeGreaterThanOrEqual(km[i - 1]! - 10);
  });

  it('lists the pigeon first in Fly, then the three hill launches nearest first', () => {
    const rows = flyRows({ x: -16000, z: 3000 });
    expect(rows[0]!.action).toEqual({ kind: 'fly', flight: 'pigeon' });
    expect(rows.slice(1).map((r) => r.id)[0]).toBe('chandragiri');
    expect(rows.length).toBe(4);
    for (const r of rows.slice(1)) expect(r.action).toEqual({ kind: 'fly', flight: 'glider', launch: r.id });
  });

  it('dispatches by mode', () => {
    expect(pickerRows('drive', { x: 0, z: 0 }).length).toBe(14);
    expect(pickerRows('sail', { x: 0, z: 0 }, 'dunga')[0]!.action.kind).toBe('sail');
    expect(pickerRows('fly', { x: 0, z: 0 })[0]!.action.kind).toBe('fly');
  });
});

describe('PickerState', () => {
  it('opens one picker at a time; the same mode again closes it and another swaps', () => {
    const s = new PickerState();
    expect(s.toggle('drive', 'key')).toEqual({ open: 'drive', via: 'key', changed: true });
    expect(s.toggle('sail', 'pointer').open).toBe('sail');
    expect(s.toggle('sail', 'pointer').open).toBeNull();
    expect(s.open).toBeNull();
  });
  it('closing reports whether anything was open', () => {
    const s = new PickerState();
    expect(s.close().changed).toBe(false);
    s.toggle('fly', 'key');
    expect(s.close('pointer')).toEqual({ open: null, via: 'pointer', changed: true });
  });
  it('remembers the boat last chosen', () => {
    const s = new PickerState();
    expect(s.boat).toBe('dunga');
    s.setBoat('pedal');
    expect(s.boat).toBe('pedal');
  });
});
