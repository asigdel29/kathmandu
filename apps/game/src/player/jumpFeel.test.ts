/**
 * The jump on foot as the player feels it: coyote time after a ledge, a press kept until the landing, a short hop for a
 * tap, and no second jump in the air. Every case drives the Character in fixed steps of 1/60 s, as the game does.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { KinematicWalker, WalkWorld } from '../physics/walker.ts';
import type { Input } from '../input/Input.ts';
import { Character, COYOTE_TIME_S, JUMP_BUFFER_S } from './Character.ts';

const STEP = 1 / 60;
/** Height of the body centre over the feet, m. */
const CENTRE = 0.9;
/** Top of the ledge, m: the ground is this high west of x = 0 and at 0 east of it. */
const LEDGE_M = 2;
const camera = new THREE.PerspectiveCamera();
const EAST = new THREE.Vector3(1, 0, 0);

/** The keys of one step: the walk direction, a jump press that arrived, and the jump key held. */
interface Keys { dir: THREE.Vector3 | null; pressed: boolean; held: boolean }

/** A hero with no paper model on a ground function, and the keys the test writes before each step. */
function stage(ground: (x: number, z: number) => number | undefined, x: number, feet: number): { hero: Character; keys: Keys; step: () => void } {
  const keys: Keys = { dir: null, pressed: false, held: false };
  const input = {
    moveVector: () => (keys.dir ? keys.dir.clone() : new THREE.Vector3()),
    run: false,
    get jumpPressed() { return keys.pressed; },
    get jumpHeld() { return keys.held; },
  } as unknown as Input;
  const hero = new Character(new THREE.Scene(), new KinematicWalker(new WalkWorld(), ground), new THREE.Vector3(x, feet + CENTRE, 0));
  return { hero, keys, step: () => hero.update(STEP, input, camera) };
}

const flat = (): number => 0;
const ledge = (x: number): number => (x < 0 ? LEDGE_M : 0);

/** A hero who stands on the flat ground. */
function standing(): ReturnType<typeof stage> {
  const s = stage(flat, 0, 0);
  for (let i = 0; i < 10; i++) s.step();
  expect(s.hero.isGrounded).toBe(true);
  return s;
}

/** Walks a hero east off the ledge and returns the stage in the step in which he left the ground. */
function offTheLedge(): ReturnType<typeof stage> {
  const s = stage(ledge, -1.5, LEDGE_M);
  s.keys.dir = EAST;
  for (let i = 0; i < 10; i++) s.step();
  expect(s.hero.isGrounded).toBe(true);
  for (let i = 0; i < 200 && s.hero.isGrounded; i++) s.step();
  expect(s.hero.isGrounded).toBe(false);
  expect(s.hero.position.y - CENTRE).toBeGreaterThan(LEDGE_M - 0.1);
  return s;
}

/** The highest body centre in the next `steps` steps. */
function apex(s: ReturnType<typeof stage>, steps: number, each?: (i: number) => void): number {
  let top = -Infinity;
  for (let i = 0; i < steps; i++) { each?.(i); s.step(); top = Math.max(top, s.hero.position.y); }
  return top;
}

describe('coyote time', () => {
  it('is about a tenth of a second', () => {
    expect(COYOTE_TIME_S).toBeGreaterThanOrEqual(0.09);
    expect(COYOTE_TIME_S).toBeLessThanOrEqual(0.11);
  });

  it('lets a press 5 steps (83 ms) after the ledge jump', () => {
    const s = offTheLedge();
    for (let i = 0; i < 4; i++) s.step();
    const before = s.hero.position.y;
    s.keys.pressed = true; s.keys.held = true;
    s.step();
    expect(s.hero.position.y).toBeGreaterThan(before);
    s.keys.pressed = false;
    expect(apex(s, 40)).toBeGreaterThan(LEDGE_M + CENTRE + 0.5);
  });

  it('does not let a press 8 steps (133 ms) after the ledge jump', () => {
    const s = offTheLedge();
    for (let i = 0; i < 7; i++) s.step();
    const before = s.hero.position.y;
    s.keys.pressed = true; s.keys.held = true;
    s.step();
    s.keys.pressed = false;
    expect(s.hero.position.y).toBeLessThan(before);
    // he falls to the ground below, and the press is too old to count at the landing
    for (let i = 0; i < 20; i++) { const y = s.hero.position.y; s.step(); expect(s.hero.position.y).toBeLessThanOrEqual(y); }
  });

  it('gives one jump only: a second press in the air does nothing', () => {
    const s = offTheLedge();
    s.keys.pressed = true; s.keys.held = true;
    s.step();
    s.keys.pressed = false;
    s.step();
    const reference = offTheLedge();
    reference.keys.pressed = true; reference.keys.held = true;
    reference.step();
    reference.keys.pressed = false;
    reference.step();
    for (let i = 0; i < 30; i++) {
      s.keys.pressed = i === 3;
      s.step(); reference.step();
      expect(s.hero.position.y).toBe(reference.hero.position.y);
    }
  });
});

describe('the jump buffer', () => {
  /** Drops a hero from 1.5 m and returns the index of the step in which he lands, with the press sent `early` steps before it. */
  function drop(early?: number, landing?: number): { s: ReturnType<typeof stage>; landing: number } {
    const s = stage(flat, 0, 1.5);
    let at = -1;
    for (let i = 0; i < 80 && at < 0; i++) {
      s.keys.pressed = early !== undefined && i === landing! - early;
      s.step();
      if (s.hero.isGrounded || (landing !== undefined && i === landing)) at = i;
    }
    s.keys.pressed = false;
    return { s, landing: at };
  }

  it('is about 120 ms', () => {
    expect(JUMP_BUFFER_S).toBeGreaterThanOrEqual(0.11);
    expect(JUMP_BUFFER_S).toBeLessThanOrEqual(0.13);
  });

  it('starts the jump in the landing step for a press 6 steps before the landing', () => {
    const { landing } = drop();
    expect(landing).toBeGreaterThan(12);
    const { s } = drop(6, landing);
    // the landing step put his feet on the ground and started the jump: the next step moves him up, with no step of standing between
    expect(s.hero.position.y).toBeCloseTo(CENTRE, 6);
    expect(s.hero.isGrounded).toBe(false);
    const y = s.hero.position.y;
    s.step();
    expect(s.hero.position.y).toBeGreaterThan(y + 0.03);
  });

  it('forgets a press 10 steps before the landing', () => {
    const { landing } = drop();
    const { s } = drop(10, landing);
    expect(s.hero.isGrounded).toBe(true);
    for (let i = 0; i < 20; i++) { s.step(); expect(s.hero.position.y).toBeCloseTo(CENTRE, 6); }
  });

  it('takes a press that two steps of one frame both read as one press', () => {
    const s = standing();
    s.keys.pressed = true; s.keys.held = true;
    s.step(); s.step();
    s.keys.pressed = false;
    // the hero comes down and stands: the second reading is not a press kept for the landing
    for (let i = 0; i < 120; i++) s.step();
    expect(s.hero.isGrounded).toBe(true);
    expect(s.hero.position.y).toBeCloseTo(CENTRE, 6);
  });

  it('does not jump again at the landing while the key stays held', () => {
    const s = standing();
    s.keys.pressed = true; s.keys.held = true;
    s.step();
    s.keys.pressed = false;
    for (let i = 0; i < 120; i++) s.step();
    expect(s.hero.isGrounded).toBe(true);
    expect(s.hero.position.y).toBeCloseTo(CENTRE, 6);
  });
});

describe('the short hop', () => {
  it('gives a tap an apex lower than 60 % of the apex of a hold', () => {
    const hold = standing();
    hold.keys.pressed = true; hold.keys.held = true;
    const high = apex(hold, 90, (i) => { hold.keys.pressed = i === 0; }) - CENTRE;
    const tap = standing();
    const low = apex(tap, 90, (i) => { tap.keys.pressed = i === 0; tap.keys.held = i === 0; }) - CENTRE;
    expect(high).toBeGreaterThan(1.4); // the full jump is the jump the game had
    expect(low).toBeGreaterThan(0.25); // a tap still clears a kerb
    expect(low).toBeLessThan(0.6 * high);
  });

  it('gives a tap that goes down and up between two steps the short hop', () => {
    const tap = standing();
    const low = apex(tap, 90, (i) => { tap.keys.pressed = i === 0; }) - CENTRE;
    expect(low).toBeGreaterThan(0.25);
    expect(low).toBeLessThan(0.6 * 1.54);
  });

  it('gives a later release a jump between the tap and the hold', () => {
    const tap = standing();
    const low = apex(tap, 90, (i) => { tap.keys.pressed = i === 0; tap.keys.held = i === 0; });
    const mid = standing();
    const middle = apex(mid, 90, (i) => { mid.keys.pressed = i === 0; mid.keys.held = i < 12; });
    const hold = standing();
    const high = apex(hold, 90, (i) => { hold.keys.pressed = i === 0; hold.keys.held = true; });
    expect(middle).toBeGreaterThan(low + 0.1);
    expect(middle).toBeLessThan(high - 0.1);
  });

  it('does not cut a fall or a walk off a ledge', () => {
    const a = offTheLedge(), b = offTheLedge();
    b.keys.held = true;
    for (let i = 0; i < 30; i++) { a.step(); b.step(); expect(a.hero.position.y).toBe(b.hero.position.y); }
  });
});
