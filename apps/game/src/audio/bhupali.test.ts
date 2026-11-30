import { describe, expect, it } from 'vitest';
import { BHUPALI_SEMITONES, bpmFor, composePhrase, degreeName, degreeToMidi, isBhupali, ScoreSequencer, SA_MIDI, scoreFor } from './bhupali.ts';

const SEEDS = [1, 17, 99, 12345];

describe('the Bhupali scale', () => {
  it('is Sa Re Ga Pa Dha: 0 2 4 7 9 semitones above Sa', () => {
    expect([...BHUPALI_SEMITONES]).toEqual([0, 2, 4, 7, 9]);
    expect([0, 1, 2, 3, 4].map((i) => degreeName(degreeToMidi(i)))).toEqual(['Sa', 'Re', 'Ga', 'Pa', 'Dha']);
  });
  it('maps ladder indices to midi in any octave, and back', () => {
    expect(degreeToMidi(0)).toBe(SA_MIDI);
    expect(degreeToMidi(5)).toBe(SA_MIDI + 12);
    expect(degreeToMidi(-5)).toBe(SA_MIDI - 12);
    expect(degreeToMidi(-1)).toBe(SA_MIDI - 3); // Dha of the octave below
    for (let i = -12; i <= 12; i++) expect(isBhupali(degreeToMidi(i))).toBe(true);
    for (const m of [SA_MIDI + 1, SA_MIDI + 3, SA_MIDI + 5, SA_MIDI + 6, SA_MIDI + 8, SA_MIDI + 10, SA_MIDI + 11]) expect(isBhupali(m)).toBe(false); // Ma and Ni and the flats are not in the raga
  });
});

describe('composePhrase', () => {
  it('plays only Bhupali degrees, in melody and bass, for every seed, phrase and hour', () => {
    for (const seed of SEEDS) for (let i = 0; i < 80; i++) for (const night of [0, 0.5, 1]) {
      const p = composePhrase(seed, i, night);
      expect(p.notes.length).toBeGreaterThan(0);
      for (const n of p.notes) {
        expect(isBhupali(n.midi), `seed ${seed} phrase ${i}: midi ${n.midi}`).toBe(true);
        expect(n.midi).toBeGreaterThanOrEqual(36);
        expect(n.midi).toBeLessThanOrEqual(72);
        expect(n.t).toBeGreaterThanOrEqual(0);
        expect(n.vel).toBeGreaterThan(0);
        expect(n.vel).toBeLessThan(0.4);
      }
    }
  });
  it('is deterministic: the same seed and index give the same phrase', () => {
    expect(composePhrase(17, 5, 0.3)).toEqual(composePhrase(17, 5, 0.3));
    expect(composePhrase(17, 5, 0.3)).not.toEqual(composePhrase(17, 6, 0.3));
    expect(composePhrase(17, 5, 0.3)).not.toEqual(composePhrase(18, 5, 0.3));
  });
  it('rests on Sa, Ga or Pa at the end of a phrase', () => {
    for (const seed of SEEDS) for (let i = 0; i < 60; i++) {
      const melody = composePhrase(seed, i, 0).notes.filter((n) => n.midi >= SA_MIDI - 5).sort((a, b) => a.t - b.t);
      expect(['Sa', 'Ga', 'Pa']).toContain(degreeName(melody[melody.length - 1]!.midi));
    }
  });
  it('is slower, quieter and sparser at night', () => {
    expect(bpmFor(1)).toBeLessThan(bpmFor(0));
    expect(bpmFor(0)).toBeLessThanOrEqual(66);
    const stats = (night: number) => {
      let vel = 0, notes = 0, rest = 0, n = 0;
      for (const seed of SEEDS) for (let i = 0; i < 60; i++) {
        const p = composePhrase(seed, i, night);
        for (const x of p.notes) { vel += x.vel; notes++; }
        rest += p.length; n++;
      }
      return { vel: vel / notes, perPhrase: notes / n, length: rest / n };
    };
    const day = stats(0), night = stats(1);
    expect(night.vel).toBeLessThan(day.vel * 0.8);
    expect(night.perPhrase).toBeLessThan(day.perPhrase);
    expect(night.length).toBeGreaterThan(day.length * 1.3);
  });
});

describe('ScoreSequencer', () => {
  const gaps = (seed: number, night: number, seconds = 600) => {
    const seq = new ScoreSequencer(seed);
    const notes = seq.take(seconds, () => night);
    const times = [...new Set(notes.map((n) => n.t))].sort((a, b) => a - b);
    return { notes, gaps: times.slice(1).map((t, i) => t - times[i]!) };
  };
  it('is sparse: pauses in long rests of 12 s or more, more of them at night', () => {
    const day = gaps(17, 0), night = gaps(17, 1);
    expect(day.gaps.filter((g) => g >= 12).length).toBeGreaterThanOrEqual(2);
    expect(night.gaps.filter((g) => g >= 12).length).toBeGreaterThanOrEqual(day.gaps.filter((g) => g >= 12).length);
    expect(day.notes.length / 600).toBeLessThan(1.2); // well under a note per second
    expect(night.notes.length).toBeLessThan(day.notes.length);
  });
  it('gives notes in time order, only Bhupali, and never schedules the same span twice', () => {
    const seq = new ScoreSequencer(17);
    const a = seq.take(60, () => 0), b = seq.take(120, () => 0);
    expect(a.every((n) => n.t < 60 + 30)).toBe(true);
    const all = [...a, ...b];
    expect(new Set(all.map((n) => `${n.t}|${n.midi}`)).size).toBe(all.length);
    expect(all.every((n) => isBhupali(n.midi))).toBe(true);
    const whole = new ScoreSequencer(17).take(120, () => 0);
    expect(whole).toEqual(all);
  });
  it('builds an offline score the kit renders: timed notes, no bars', () => {
    const s = scoreFor(17, 30, () => 0);
    expect(s.bars).toEqual([]);
    expect(s.notes!.length).toBeGreaterThan(0);
    expect(s.notes!.every((n) => isBhupali(n.midi) && n.t >= 0)).toBe(true);
  });
});
