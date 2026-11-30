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
    m.pickActivity('momo'); expect(m.vehicle).toBe('motorbike');
    m.pickActivity('bus'); expect(m.vehicle).toBe('bus');
    m.pickActivity('taxi'); expect(m.vehicle).toBe('taxi');
    m.pickActivity('free'); expect(m.vehicle).toBe('taxi'); // no preference: keeps what it had
    m.pickVehicle('tempo');
    m.pickActivity('momo'); expect(m.vehicle).toBe('tempo'); // the player's own choice stays
    expect(m.hint()).toMatch(/Momo delivery suits a motorbike/);
    expect(m.suits()).toBe(false); expect(m.suits('momo', 'motorbike')).toBe(true); expect(m.suits('free', 'truck')).toBe(true);
  });

  it('ignores a vehicle the roster does not have yet', () => {
    const m = new PickerModel();
    m.pickVehicle('scooter' as never);
    expect(m.vehicle).toBe('taxi');
  });
});
