import { describe, expect, it } from 'vitest';
import { isVehicleType, VEHICLE_TYPES } from '@ktm/schema/vehicle-types';
import { parseSave, type SaveData, serialiseSave } from './Save.ts';
import { bool, finite, forAll, int, jsonText, jsonValue, oneOf, type Rand, text } from '../testing/property.ts';

/** Each property runs 1,000 cases within this budget (docs/quality-bar.md, gap 14). */
const BUDGET_MS = 2000;

const NUMBER_FIELDS = ['x', 'y', 'z', 'heading', 'timeOfDay', 'savedAt'] as const;
const FIELDS = ['version', ...NUMBER_FIELDS, 'vehicle', 'controlsSeen', 'playing', 'visited'] as const;
const OPTIONAL = new Set(['controlsSeen', 'playing', 'visited']);

function saveOf(r: Rand): SaveData {
  const s: SaveData = {
    version: 1, x: finite(r), y: finite(r), z: finite(r), heading: finite(r), timeOfDay: finite(r),
    vehicle: bool(r) ? null : oneOf(r, VEHICLE_TYPES), savedAt: finite(r),
  };
  if (bool(r)) s.controlsSeen = true;
  if (bool(r)) s.playing = true;
  if (bool(r)) s.visited = Array.from({ length: int(r, 0, 6) }, () => text(r, 10));
  return s;
}

/** What `parseSave` may return: null, or a save whose every field holds a value the game can use. */
function expectValid(s: SaveData | null): void {
  if (s === null) return;
  expect(s.version).toBe(1);
  for (const k of NUMBER_FIELDS) expect(Number.isFinite(s[k]), `${k} = ${s[k]}`).toBe(true);
  expect(s.vehicle === null || isVehicleType(s.vehicle), `vehicle = ${String(s.vehicle)}`).toBe(true);
  expect(s.controlsSeen === undefined || s.controlsSeen === true).toBe(true);
  expect(s.playing === undefined || s.playing === true).toBe(true);
  expect(s.visited === undefined || (Array.isArray(s.visited) && s.visited.every((v) => typeof v === 'string'))).toBe(true);
  for (const k of Object.keys(s)) expect((FIELDS as readonly string[]).includes(k), `unknown field ${k}`).toBe(true);
}

/** Reads `raw`: it must not throw, and its result must be null or a valid save that reads back the same. */
function readsSafely(raw: string): SaveData | null {
  let s: SaveData | null = null;
  expect(() => { s = parseSave(raw); }).not.toThrow();
  expectValid(s);
  // what it gives is written as it was read (JSON writes -0 as 0, so the text is compared)
  if (s !== null) expect(serialiseSave(parseSave(serialiseSave(s))!)).toBe(serialiseSave(s));
  return s;
}

/** A valid save as JSON text with one field changed to random JSON text, or taken away. */
function mutantOf(r: Rand): { field: string; raw: string } {
  const s = saveOf(r) as unknown as Record<string, unknown>;
  const field = oneOf(r, FIELDS);
  if (r() < 0.1) { delete s[field]; return { field, raw: JSON.stringify(s) }; }
  s[field] = '@@field@@';
  return { field, raw: JSON.stringify(s).replace('"@@field@@"', jsonText(r, 2, VEHICLE_TYPES)) };
}

describe('parseSave properties', () => {
  it('reads back every save it writes', () => {
    const run = forAll({ seed: 0x5a7e01 }, saveOf, (s) => { expect(parseSave(serialiseSave(s))).toEqual(s); });
    expect(run.cases).toBe(1000);
  }, BUDGET_MS);

  it('gives null or a valid save for any JSON value, and does not throw', () => {
    // a random value is almost never a whole save, so this property checks the refusals; the mutant property below
    // reaches both outcomes
    const run = forAll({ seed: 0x5a7e02 }, (r) => {
      // a random object with the save's own keys half the time, so some of them come close to a save
      const v = jsonValue(r, 3, FIELDS);
      if (v && typeof v === 'object' && !Array.isArray(v) && bool(r)) (v as Record<string, unknown>).version = 1;
      return JSON.stringify(v) ?? 'null';
    }, readsSafely);
    expect(run.cases).toBe(1000);
  }, BUDGET_MS);

  it('gives null or a valid save for any text, and does not throw', () => {
    const run = forAll({ seed: 0x5a7e03 }, (r) => {
      const k = int(r, 0, 2);
      if (k === 0) return text(r, 40);
      const raw = serialiseSave(saveOf(r));
      return k === 1 ? raw.slice(0, int(r, 0, raw.length)) : jsonText(r, 3, FIELDS);
    }, readsSafely);
    expect(run.cases).toBe(1000);
  }, BUDGET_MS);

  it('gives null or a valid save when one field of a valid save holds a random value', () => {
    let kept = 0, refused = 0;
    const run = forAll({ seed: 0x5a7e04 }, mutantOf, ({ field, raw }) => {
      const s = readsSafely(raw);
      if (s === null) { refused++; expect(OPTIONAL.has(field), `a save without a valid ${field} is refused`).toBe(false); } else kept++;
    });
    expect(run.cases).toBe(1000);
    // both outcomes are reached, so the property checks something on each side
    expect(kept).toBeGreaterThan(50);
    expect(refused).toBeGreaterThan(50);
  }, BUDGET_MS);

  it('refuses a number field that JSON reads as infinity', () => {
    for (const k of NUMBER_FIELDS) {
      const raw = serialiseSave({ version: 1, x: 1, y: 2, z: 3, heading: 0, timeOfDay: 12, vehicle: null, savedAt: 1 }).replace(`"${k}":`, `"${k}":1e999,"_":`);
      expect(parseSave(raw), k).toBeNull();
    }
  });
});
