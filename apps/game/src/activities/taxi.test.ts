import { describe, expect, it } from 'vitest';
import { Tariff } from '@ktm/schema';
import { fixedOffer, isNight, Meter, meterFare, TARIFF } from './taxi.ts';
import tariffJson from './taxi.json';

const day = (distanceM: number, waitS = 0) => meterFare(TARIFF, { distanceM, waitS, night: false });
const night = (distanceM: number, waitS = 0) => meterFare(TARIFF, { distanceM, waitS, night: true });

describe('the meter arithmetic', () => {
  it('starts at the flag fall of NPR 14', () => expect(day(0)).toBe(14));

  it('charges NPR 7.20 for every started 200 m, rounded to the rupee', () => {
    expect(day(1)).toBe(21); // 14 + 7.2 = 21.2
    expect(day(200)).toBe(21);
    expect(day(201)).toBe(28); // 14 + 14.4 = 28.4
    expect(day(400)).toBe(28);
    expect(day(1000)).toBe(50); // 14 + 5 x 7.2 = 50
    expect(day(2000)).toBe(86); // 14 + 10 x 7.2 = 86
    expect(day(2001)).toBe(93); // 14 + 11 x 7.2 = 93.2
  });

  it('adds the waiting rate per minute, and counts the sum once', () => {
    expect(day(0, 10)).toBe(14); // 10 s = 0.25 NPR, under half a rupee
    expect(day(0, 300)).toBe(22); // 14 + 5 x 1.5 = 21.5, halves round up
    expect(day(1000, 600)).toBe(65); // 50 + 10 x 1.5
  });

  it('adds 50 % at night, to the whole fare', () => {
    expect(night(0)).toBe(21);
    expect(night(1000)).toBe(75);
    expect(night(1000, 600)).toBe(98); // (50 + 15) x 1.5 = 97.5
  });

  it('knows the night: from 21:00 to 05:00, wrapping midnight', () => {
    for (const [h, n] of [[20.99, false], [21, true], [23.5, true], [0, true], [4.99, true], [5, false], [12, false]] as const) expect(isNight(TARIFF, h)).toBe(n);
  });

  it('offers a fixed price of 1.5x the estimate for the straight-line distance plus a detour', () => {
    // 1000 m straight x 1.3 = 1300 m -> 7 steps -> 14 + 50.4 = 64.4 -> 64; x 1.5 = 96
    expect(fixedOffer(TARIFF, 1000, false)).toBe(96);
    expect(fixedOffer(TARIFF, 1000, true)).toBe(Math.round(meterFare(TARIFF, { distanceM: 1300, waitS: 0, night: true }) * 1.5));
    expect(fixedOffer(TARIFF, 1000, false)).toBeGreaterThan(day(1300));
  });
});

describe('the running meter', () => {
  it('runs from distance moved and counts waiting only while crawling or standing', () => {
    const m = new Meter(TARIFF, false);
    expect(m.fare).toBe(14);
    for (let i = 0; i < 60; i++) m.update(1, 10, 10); // 60 s at 36 km/h: 600 m, no waiting
    expect(m.distanceM).toBe(600);
    expect(m.waitS).toBe(0);
    expect(m.fare).toBe(36); // 3 steps: 14 + 21.6 = 35.6
    for (let i = 0; i < 120; i++) m.update(1, 0, 0); // two minutes at a standstill
    expect(m.waitS).toBe(120);
    expect(m.fare).toBe(Math.round(14 + 3 * 7.2 + 3));
  });

  it('does not count slow movement below the waiting speed as free', () => {
    const m = new Meter(TARIFF, false);
    m.update(10, 5, 0.5); // 1.8 km/h
    expect(m.waitS).toBe(10); expect(m.distanceM).toBe(5);
  });
});

describe('taxi.json', () => {
  it('holds the card numbers, names its sources and says what is historic', () => {
    expect(TARIFF).toMatchObject({ flagFall: 14, perStep: 7.2, stepM: 200, passengerRadiusM: 300 });
    expect(TARIFF.night).toEqual({ fromH: 21, toH: 5, surchargePct: 50 });
    expect(TARIFF.haggle.fixedMultiplier).toBe(1.5);
    const j = tariffJson as unknown as { _source: string[]; _note: string };
    expect(j._source.every((u) => u.startsWith('https://'))).toBe(true);
    expect(j._note).toMatch(/historic/);
  });
  it('is rejected when a number is missing', () => {
    const { flagFall: _f, ...rest } = tariffJson;
    expect(Tariff.safeParse(rest).success).toBe(false);
  });
});
