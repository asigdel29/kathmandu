import { describe, expect, it } from 'vitest';
import { airlinePrefix, classifyType, DEFAULT_WINGSPAN_M, flightPhase, wingspanM, type Phase } from './classify.ts';

describe('classifyType', () => {
  const table: [string | undefined, string | undefined, string][] = [
    ['A320', undefined, 'airliner'], ['A19N', undefined, 'airliner'], ['B738', undefined, 'airliner'], ['B77W', undefined, 'airliner'], ['E190', undefined, 'airliner'],
    ['AT75', undefined, 'turboprop'], ['AT72', undefined, 'turboprop'], ['DHC6', undefined, 'turboprop'], ['DH8D', undefined, 'turboprop'], ['L410', undefined, 'turboprop'], ['D228', undefined, 'turboprop'], ['PC12', undefined, 'turboprop'],
    ['AS50', undefined, 'helicopter'], ['B407', undefined, 'helicopter'], ['H125', undefined, 'helicopter'], ['MI17', undefined, 'helicopter'], ['R44', undefined, 'helicopter'],
    ['at75', undefined, 'turboprop'], [' a320 ', undefined, 'airliner'],
    [undefined, undefined, 'airliner'], ['', undefined, 'airliner'], ['ZZZZ', undefined, 'airliner'],
    ['ZZZZ', 'A7', 'helicopter'], [undefined, 'A7', 'helicopter'], ['A320', 'A7', 'airliner'], ['AT75', 'A0', 'turboprop'],
  ];
  it.each(table)('%s / %s -> %s', (t, cat, cls) => { expect(classifyType(t, cat)).toBe(cls); });
});

describe('wingspanM', () => {
  it('reads the real span by type and falls back to the class default', () => {
    expect(wingspanM('A320', 'airliner')).toBe(35.8);
    expect(wingspanM('at75', 'turboprop')).toBe(27.1);
    expect(wingspanM('B407', 'helicopter')).toBe(10.7);
    expect(wingspanM('ZZZZ', 'airliner')).toBe(DEFAULT_WINGSPAN_M.airliner);
    expect(wingspanM(undefined, 'turboprop')).toBe(27);
    expect(wingspanM(undefined, 'helicopter')).toBe(11);
  });
});

describe('airlinePrefix', () => {
  it('takes three letters followed by a digit', () => {
    expect(airlinePrefix('BHA953')).toBe('BHA');
    expect(airlinePrefix(' yti401 ')).toBe('YTI');
    expect(airlinePrefix('9NAMN')).toBe('');
    expect(airlinePrefix('')).toBe('');
    expect(airlinePrefix('ABCD12')).toBe('');
  });
});

describe('flightPhase (reference: KTM 27.6966, 85.3591)', () => {
  const cases: [string, Parameters<typeof flightPhase>[0], Phase][] = [
    ['arrival on a southern final, descending', { lat: 27.55, lon: 85.31, alt_baro: 6500, track: 22, baro_rate: -700 }, 'arriving'],
    ['departure climbing out to the north', { lat: 27.78, lon: 85.39, alt_baro: 7800, track: 25, baro_rate: 1800 }, 'departing'],
    ['high overflight crossing the circle', { lat: 27.9, lon: 85.0, alt_baro: 36000, track: 120, baro_rate: 0 }, 'passing'],
    ['on the ground', { lat: 27.6966, lon: 85.3591, alt_baro: 'ground', track: 200 }, 'ground'],
    ['missing track', { lat: 27.55, lon: 85.31, alt_baro: 6500, baro_rate: -700 }, 'passing'],
    ['approaching but climbing', { lat: 27.55, lon: 85.31, alt_baro: 9000, track: 22, baro_rate: 1500 }, 'passing'],
    ['receding, low and level', { lat: 27.78, lon: 85.39, alt_baro: 6000, track: 25, baro_rate: 0 }, 'departing'],
    ['receding, high and level', { lat: 27.78, lon: 85.39, alt_baro: 15000, track: 25, baro_rate: 0 }, 'passing'],
    ['approaching from far away', { lat: 26.2, lon: 84.9, alt_baro: 20000, track: 22, baro_rate: -500 }, 'passing'],
    ['crossing abeam', { lat: 27.7, lon: 85.6, alt_baro: 8000, track: 180, baro_rate: 0 }, 'passing'],
    ['just lifted off, climbing hard 2 km from the field', { lat: 27.68, lon: 85.352, alt_baro: 4900, track: 22, baro_rate: 1900 }, 'departing'],
  ];
  it.each(cases)('%s -> %s', (_name, ac, want) => { expect(flightPhase(ac)).toBe(want); });
});
