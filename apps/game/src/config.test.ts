import { expect, it } from 'vitest';
import { readConfig } from './config.ts';
it('parses debug params', () => {
  const c = readConfig('?tile=x14_y17&t=06:15&view=iso&freeze=1', '/world/');
  expect(c).toMatchObject({ tile: 'x14_y17', timeOfDay: 6.25, view: 'iso', freeze: true, worldBase: '/world/' });
  expect(readConfig('', '/world/')).toMatchObject({ view: 'follow', timeOfDay: 16.5, freeze: false, tile: 'x14_y17' });
  expect(readConfig('?x=10&z=-20', '/world/').spawn).toEqual({ x: 10, z: -20 });
});
it('parses hero slug', () => {
  expect(readConfig('?tile=x12_y18&hero=test', '/world/')).toMatchObject({ hero: 'test', tile: 'x12_y18' });
  expect(readConfig('', '/world/').hero).toBeUndefined();
  expect(readConfig('?hero=Bad Slug!', '/world/').hero).toBeUndefined();
});
it('parses vehicle params', () => {
  expect(readConfig('?vehicle=taxi&autodrive=1', '/world/')).toMatchObject({ vehicle: 'taxi', autodrive: true });
  expect(readConfig('?vehicle=motorbike', '/world/')).toMatchObject({ vehicle: 'motorbike', autodrive: false });
  expect(readConfig('', '/world/')).toMatchObject({ vehicle: undefined, autodrive: false });
  expect(readConfig('?vehicle=bus', '/world/')).toMatchObject({ vehicle: 'bus' });
  expect(readConfig('?vehicle=hovercraft&autodrive=yes', '/world/')).toMatchObject({ vehicle: undefined, autodrive: false });
});
it('enables traffic unless traffic=0', () => {
  expect(readConfig('', '/world/').traffic).toBe(true);
  expect(readConfig('?traffic=1', '/world/').traffic).toBe(true);
  expect(readConfig('?traffic=0', '/world/').traffic).toBe(false);
});
it('enables pedestrians unless peds=0', () => {
  expect(readConfig('', '/world/').peds).toBe(true);
  expect(readConfig('?peds=1', '/world/').peds).toBe(true);
  expect(readConfig('?peds=0', '/world/').peds).toBe(false);
});
it('parses the paper switches: test card, key-only light, held mood', () => {
  expect(readConfig('', '/world/')).toMatchObject({ test: false, diagKey: false, mood: undefined });
  expect(readConfig('?test&diag=key&mood=night', '/world/')).toMatchObject({ test: true, diagKey: true, mood: 'night' });
  expect(readConfig('?mood=noir', '/world/').mood).toBeUndefined();
});
it('parses the debug mission param and whether a tile was given', () => {
  expect(readConfig('?mission=thamel-to-patan&autodrive=1', '/world/')).toMatchObject({ mission: 'thamel-to-patan', autodrive: true, tileGiven: false });
  expect(readConfig('?tile=x15_y18', '/world/')).toMatchObject({ mission: undefined, tileGiven: true });
  expect(readConfig('?mission=', '/world/').mission).toBeUndefined();
});
it('parses the garage line-up: all types, a list, or nothing', () => {
  expect(readConfig('', '/world/').garage).toEqual([]);
  expect(readConfig('?garage=1', '/world/').garage.length).toBe(14);
  expect(readConfig('?garage=scooter,bus,flying,tractor', '/world/').garage).toEqual(['scooter', 'bus', 'tractor']);
});
it('keeps the ambient pigeons on unless ?pigeons=0', () => {
  expect(readConfig('', '/world/').pigeons).toBe(true);
  expect(readConfig('?pigeons=0', '/world/').pigeons).toBe(false);
});
it('parses the clock and weather params: live unless ?t= is given', () => {
  expect(readConfig('', '/world/')).toMatchObject({ timeGiven: false, date: undefined, weather: undefined, clearAir: false, tihar: undefined });
  expect(readConfig('?t=14:00&date=2026-11-08&weather=rain&clearair=1&tihar=1', '/world/')).toMatchObject({
    timeGiven: true, timeOfDay: 14, date: { year: 2026, month: 11, day: 8 }, weather: 'rain', clearAir: true, tihar: true,
  });
  expect(readConfig('?date=soon&weather=snow&tihar=0', '/world/')).toMatchObject({ date: undefined, weather: undefined, tihar: false });
});
it('parses the exposure test flag (a positive scale up to 8)', () => {
  expect(readConfig('', '/world/').exposureScale).toBeUndefined();
  expect(readConfig('?exposure=2', '/world/').exposureScale).toBe(2);
  expect(readConfig('?exposure=0', '/world/').exposureScale).toBeUndefined();
  expect(readConfig('?exposure=99', '/world/').exposureScale).toBeUndefined();
  expect(readConfig('?exposure=big', '/world/').exposureScale).toBeUndefined();
});

it('reads the camera shake switch: on unless `shake=0`', () => {
  expect(readConfig('', '/world/').shake).toBe(true);
  expect(readConfig('?shake=0', '/world/').shake).toBe(false);
  expect(readConfig('?shake=1', '/world/').shake).toBe(true);
});
