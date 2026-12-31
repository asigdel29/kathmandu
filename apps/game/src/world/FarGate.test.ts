import { describe, expect, it, vi } from 'vitest';
import type { FarField } from './FarField.ts';
import { FAR_FROM_M } from './FarGate.ts';
import { FarGate } from './FarGate.ts';

const field = () => ({ update: vi.fn(), heightAt: vi.fn(() => 12) }) as unknown as FarField & { update: ReturnType<typeof vi.fn> };
const at = { x: 0, y: 0, z: 0 } as never;

describe('FarGate', () => {
  it('asks for nothing while the camera is nearer than the far page starts', () => {
    const make = vi.fn(async () => field());
    const gate = new FarGate(make);
    gate.update(at, FAR_FROM_M - 1, new Map());
    gate.update(at, 0, new Map());
    expect(make).not.toHaveBeenCalled();
    expect(gate.heightAt(0, 0)).toBeUndefined();
  });

  it('asks for the page once the camera is far, and the page takes over from there', async () => {
    const real = field();
    const make = vi.fn(async () => real);
    const gate = new FarGate(make);
    gate.update(at, FAR_FROM_M, new Map());
    gate.update(at, FAR_FROM_M * 2, new Map());
    await gate.load();
    expect(make).toHaveBeenCalledTimes(1);
    const loaded = new Map([['x14_y17', { lod: 1, group: {} as never }]]);
    gate.update(at, 100, loaded);
    expect(real.update).toHaveBeenCalledWith(at, 100, loaded); // once there, every update is the page's (it puts itself away near the ground)
    expect(gate.heightAt(1, 2)).toBe(12);
  });

  it('asks again for a page that did not download only on retry, not every frame', async () => {
    const make = vi.fn(async (): Promise<FarField> => { throw new Error('offline'); });
    const gate = new FarGate(make);
    await expect(gate.load()).rejects.toThrow('offline');
    gate.update(at, FAR_FROM_M, new Map());
    expect(make).toHaveBeenCalledTimes(1);
    make.mockImplementation(async () => field());
    gate.retry();
    await gate.load();
    expect(make).toHaveBeenCalledTimes(2);
    expect(gate.field).toBeDefined();
  });
});
