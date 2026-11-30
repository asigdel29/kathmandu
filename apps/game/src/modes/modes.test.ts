import { VehicleType } from '@ktm/schema';
import { describe, expect, it } from 'vitest';
import { BOAT_CHOICES, DRIVE_CHOICES, FLY_CHOICES, MODE_KEYS, driveLabel, modeOf } from './modes.ts';

describe('mode choices', () => {
  it('offer every vehicle type exactly once in the Drive picker', () => {
    expect(DRIVE_CHOICES.map((c) => c.type).sort()).toEqual([...VehicleType.options].sort());
    expect(new Set(DRIVE_CHOICES.map((c) => c.label)).size).toBe(DRIVE_CHOICES.length);
    expect(driveLabel('police')).toBe('Police jeep');
  });

  it('offer a dunga and a pedal boat, a pigeon and a paraglider', () => {
    expect(BOAT_CHOICES.map((c) => c.kind)).toEqual(['dunga', 'pedal']);
    expect(FLY_CHOICES.map((c) => c.kind)).toEqual(['pigeon', 'glider']);
  });

  it('give each picker its own key, none of them a key the game already reads', () => {
    const taken = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyP', 'KeyM', 'KeyH', 'KeyN', 'KeyJ', 'KeyF', 'Space', 'Escape']);
    const codes = Object.values(MODE_KEYS).map((k) => k.code);
    expect(new Set(codes).size).toBe(3);
    for (const c of codes) expect(taken.has(c)).toBe(false);
  });

  it('name the active mode, flying before sailing before driving', () => {
    expect(modeOf({ driving: false, sailing: false, flying: false })).toBe('walk');
    expect(modeOf({ driving: true, sailing: false, flying: false })).toBe('drive');
    expect(modeOf({ driving: false, sailing: true, flying: false })).toBe('sail');
    expect(modeOf({ driving: false, sailing: false, flying: true })).toBe('fly');
    expect(modeOf({ driving: true, sailing: true, flying: true })).toBe('fly');
  });
});
