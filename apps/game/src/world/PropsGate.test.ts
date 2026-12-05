import { describe, expect, it, vi } from 'vitest';
import type { PropsRenderer } from './PropsRenderer.ts';
import type { LoadedTile } from './TileLoader.ts';
import { PropsGate } from './PropsGate.ts';

const tile = (id: string, withProps = true) => ({ id, props: withProps ? { props: [] } : undefined }) as unknown as LoadedTile;
const renderer = () => ({ addTile: vi.fn(), removeTile: vi.fn(), restart: vi.fn(), lamps: vi.fn(() => [{ key: 'a', x: 1, y: 2, z: 3 }]), budgetMs: Infinity }) as unknown as PropsRenderer & { addTile: ReturnType<typeof vi.fn>; removeTile: ReturnType<typeof vi.fn>; restart: ReturnType<typeof vi.fn> };

describe('PropsGate', () => {
  it('holds the tiles that arrive before the renderer and hands them over in the order they came', () => {
    const gate = new PropsGate();
    gate.addTile(tile('x14_y17')); gate.addTile(tile('x15_y17'));
    const r = renderer();
    gate.attach(r);
    expect(r.addTile.mock.calls.map(([t]) => (t as LoadedTile).id)).toEqual(['x14_y17', 'x15_y17']);
    gate.addTile(tile('x16_y17'));
    expect(r.addTile).toHaveBeenCalledTimes(3);
  });

  it('never hands over a tile that left first, or one with no props', () => {
    const gate = new PropsGate();
    gate.addTile(tile('x14_y17')); gate.addTile(tile('x15_y17')); gate.addTile(tile('x16_y17', false));
    gate.removeTile('x14_y17' as never);
    const r = renderer();
    gate.attach(r);
    expect(r.addTile.mock.calls.map(([t]) => (t as LoadedTile).id)).toEqual(['x15_y17']);
    gate.removeTile('x15_y17' as never);
    expect(r.removeTile).toHaveBeenCalledWith('x15_y17');
  });

  it('gives the renderer the bake budget set before it existed, and lets the props rise around a focus when given one', () => {
    const gate = new PropsGate();
    gate.budgetMs = 8;
    const r = renderer();
    const focus = { x: 1, y: 0, z: 2 } as never;
    gate.attach(r, focus);
    expect(r.budgetMs).toBe(8);
    expect(r.restart).toHaveBeenCalledWith(focus, 8);
    const quiet = renderer();
    new PropsGate().attach(quiet);
    expect(quiet.restart).not.toHaveBeenCalled();
  });

  it('has no lamps until the renderer is up, then the renderer\'s', () => {
    const gate = new PropsGate();
    expect([...gate.lamps()]).toEqual([]);
    gate.attach(renderer());
    expect([...gate.lamps()]).toHaveLength(1);
  });
});
