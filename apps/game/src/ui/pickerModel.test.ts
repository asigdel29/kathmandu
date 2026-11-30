import { describe, expect, it } from 'vitest';
import { PickerModel } from './pickerModel.ts';

describe('the Drive picker model', () => {
  it('starts on a free-drive taxi and builds the choice', () => {
    const m = new PickerModel();
    expect(m.choice()).toEqual({ vehicle: 'taxi', activity: 'free' });
    m.setStart({ x: 10, z: 20, label: 'Thamel' });
    expect(m.choice()).toEqual({ vehicle: 'taxi', activity: 'free', start: { x: 10, z: 20, label: 'Thamel' } });
    m.setStart(undefined);
    expect(m.choice().start).toBeUndefined();
  });

  it('brings the vehicle an activity prefers until the player picks one themselves', () => {
    const m = new PickerModel();
    m.pickActivity('momo'); expect(m.vehicle).toBe('delivery');
    m.pickActivity('bus'); expect(m.vehicle).toBe('bus');
    m.pickActivity('taxi'); expect(m.vehicle).toBe('taxi');
    m.pickActivity('free'); expect(m.vehicle).toBe('taxi'); // no preference: keeps what it had
    m.pickVehicle('tempo');
    m.pickActivity('momo'); expect(m.vehicle).toBe('tempo'); // the player's own choice stays
    expect(m.hint()).toMatch(/Momo delivery suits a delivery scooter/);
    expect(m.suits()).toBe(false); expect(m.suits('momo', 'delivery')).toBe(true); expect(m.suits('free', 'truck')).toBe(true);
  });

  it('offers the whole roster and ignores a vehicle that is not on it', () => {
    const m = new PickerModel();
    m.pickVehicle('tractor'); expect(m.vehicle).toBe('tractor');
    m.pickVehicle('hovercraft' as never);
    expect(m.vehicle).toBe('tractor');
  });
});
