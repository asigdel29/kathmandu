import { expect, it } from 'vitest';
import { parseRide } from './ride.ts';

it('reads a boat and its launch', () => {
  expect(parseRide('?sail=pedal&launch=taudaha')).toEqual({ kind: 'sail', boat: 'pedal', launch: 'taudaha' });
  expect(parseRide('?sail=dunga')).toEqual({ kind: 'sail', boat: 'dunga', launch: 'pashupati' });
});
it('reads a flyer and its launch', () => {
  expect(parseRide('?fly=pigeon')).toEqual({ kind: 'fly', flight: 'pigeon' });
  expect(parseRide('?fly=glider&launch=nagarkot')).toEqual({ kind: 'fly', flight: 'glider', launch: 'nagarkot' });
  expect(parseRide('?fly=glider')).toEqual({ kind: 'fly', flight: 'glider', launch: 'chandragiri' });
});
it('ignores what it does not know', () => {
  expect(parseRide('')).toBeUndefined();
  expect(parseRide('?sail=canoe')).toBeUndefined();
  expect(parseRide('?sail=dunga&launch=nowhere')).toBeUndefined();
  expect(parseRide('?fly=balloon')).toBeUndefined();
  expect(parseRide('?fly=glider&launch=taudaha')).toBeUndefined();
});
