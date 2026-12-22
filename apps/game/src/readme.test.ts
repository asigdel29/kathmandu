// Tests for the README: it carries the parts the release checklist asks for, and its gamepad table matches the code.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAD_BUTTON_KEYS } from './input/padMap.ts';

const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8');

/** The text of one `## ` or `### ` section of the README, up to the next heading of the same or a higher level. */
function section(title: string): string {
  const lines = readme.split('\n');
  const start = lines.findIndex((l) => /^#{2,3} /.test(l) && l.replace(/^#+ /, '') === title);
  if (start < 0) return '';
  const level = lines[start]!.indexOf(' ');
  const end = lines.findIndex((l, i) => i > start && /^#{2,3} /.test(l) && l.indexOf(' ') <= level);
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n');
}

describe('the README', () => {
  it('has the sections of the release checklist', () => {
    for (const title of ['How to play', 'Gamepad', 'Touch', 'How the world is built', 'Credits', 'Fonts', 'Assets']) {
      expect(section(title), title).not.toBe('');
    }
  });
  it('names the open data and the live feeds the release must credit', () => {
    const credits = section('Credits');
    for (const name of ['OpenStreetMap', 'ODbL', 'Terrain Tiles', 'Open-Meteo', 'adsb.lol', 'CC0']) expect(credits, name).toContain(name);
  });
  it('explains the tile grid, the open data and one pull request for each tile', () => {
    const world = section('How the world is built');
    for (const words of ['1,530 tiles', 'OpenStreetMap', 'pull request for each tile', 'pipeline defaults']) expect(world, words).toContain(words);
  });
  it('lists a gamepad row for every button the game maps', () => {
    const pad = section('Gamepad');
    const names: Record<number, string> = {
      0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'Left bumper', 5: 'Right bumper', 8: 'Back', 9: 'Start', 10: 'Left stick press', 11: 'Right stick press',
      12: 'D-pad up', 13: 'D-pad down', 14: 'D-pad left', 15: 'D-pad right',
    };
    for (const index of Object.keys(PAD_BUTTON_KEYS).map(Number)) {
      expect(names[index], `a name for button ${index}`).toBeDefined();
      expect(pad, names[index]).toContain(names[index]!);
    }
    for (const stick of ['Left stick', 'Right stick', 'Right trigger', 'Left trigger']) expect(pad, stick).toContain(stick);
  });
  it('describes the touch layout: the stick, the camera drag and the buttons', () => {
    const touch = section('Touch');
    for (const words of ['stick', 'Drag', 'Enter', 'Exit', 'Jump', 'pointer: coarse']) expect(touch, words).toContain(words);
  });
});
