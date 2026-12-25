import { describe, expect, it, vi } from 'vitest';
import type { Manifest } from '@ktm/schema';
import type { HeroLoader } from './HeroLoader.ts';
import { HeroGate } from './HeroGate.ts';

const manifest = { heroes: { stupa: { tile: 'x21_y19' }, temple: { tile: 'x19_y18' } } } as unknown as Manifest;
const loader = () => ({ update: vi.fn(() => Promise.resolve()), surfaceAt: vi.fn(() => 2.5), groups: vi.fn(() => new Map([['stupa', {}]])), paper: vi.fn(), get: vi.fn() }) as unknown as HeroLoader & { update: ReturnType<typeof vi.fn> };

describe('HeroGate', () => {
  it('does not ask for the loader while no hero tile is in', async () => {
    const make = vi.fn(async () => loader());
    const gate = new HeroGate(make, manifest);
    await gate.update(new Map([['x14_y17', 1]]));
    expect(make).not.toHaveBeenCalled();
    expect(gate.surfaceAt(0, 0)).toBeUndefined();
    expect(gate.groups().size).toBe(0);
  });

  it('asks for it once, when a hero tile is in, and hands the update to it', async () => {
    const real = loader();
    const make = vi.fn(async () => real);
    const gate = new HeroGate(make, manifest);
    const loaded = new Map([['x14_y17', 1], ['x21_y19', 1]]);
    await Promise.all([gate.update(loaded), gate.update(loaded)]);
    expect(make).toHaveBeenCalledTimes(1);
    expect(real.update).toHaveBeenCalledTimes(2);
    await gate.update(new Map());
    expect(real.update).toHaveBeenCalledTimes(3); // once there, every update is the loader's (it removes the heroes of tiles that left)
    expect(gate.surfaceAt(1, 1)).toBe(2.5);
    expect(gate.groups().size).toBe(1);
  });

  it('prefetches the loader after the first frame, without an update', async () => {
    const real = loader();
    const make = vi.fn(async () => real);
    const gate = new HeroGate(make, manifest);
    gate.prefetch(); gate.prefetch();
    await Promise.resolve(); await Promise.resolve();
    expect(make).toHaveBeenCalledTimes(1);
    await gate.update(new Map());
    expect(real.update).toHaveBeenCalled();
  });

  it('asks again for a loader that did not download only when told to, and updates go on without it', async () => {
    const make = vi.fn(async (): Promise<HeroLoader> => { throw new Error('offline'); });
    const gate = new HeroGate(make, manifest);
    const loaded = new Map([['x21_y19', 1]]);
    await gate.update(loaded);
    await gate.update(loaded);
    expect(make).toHaveBeenCalledTimes(1);
    make.mockImplementation(async () => loader());
    gate.prefetch();
    await vi.waitFor(() => expect(gate.surfaceAt(0, 0)).toBe(2.5));
    expect(make).toHaveBeenCalledTimes(2);
  });
});
