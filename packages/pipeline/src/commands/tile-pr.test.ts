// Tests for the pull request body of a tile.
import { describe, expect, it } from 'vitest';
import { parseArgs, prBody } from './tile-pr.ts';
import { checkTile } from '../tilekit/check.ts';
import { FIXTURE_ID, fixtureInput } from '../tilekit/fixture.ts';

describe('parseArgs', () => {
  it('reads one tile and the issue number', () => {
    expect(parseArgs(['x14_y17'])).toEqual({ id: 'x14_y17', issue: 208 });
    expect(parseArgs(['x14_y17', '--issue', '300'])).toEqual({ id: 'x14_y17', issue: 300 });
    expect(() => parseArgs([])).toThrow(/usage/);
    expect(() => parseArgs(['x14_y17', '--draft'])).toThrow(/usage/);
    expect(() => parseArgs(['x45_y34'])).toThrow();
    for (const bad of ['Infinity', '1.5', '0', '1e3']) {
      expect(() => parseArgs(['x14_y17', '--issue', bad])).toThrow(/usage/);
    }
  });
});

describe('prBody', () => {
  const input = fixtureInput({ overridesText: JSON.stringify({ zone: 'suburb', defaultLevels: 3, buildings: { a200001: { style: 'institutional', levels: 3 }, a200004: { remove: true } } }) });
  const result = checkTile(input);
  const body = prBody({ input, result, validateLines: [`OK ${FIXTURE_ID}`], issue: 208 });
  it('has the four sections in order and ends with the Test Evidence section', () => {
    const heads = [...body.matchAll(/^## .*$/gm)].map((m) => m[0]);
    expect(heads).toEqual(['## Why', '## What', '## How to Review', '## Test Evidence']);
    const evidence = body.slice(body.indexOf('## Test Evidence'));
    expect(evidence).toMatch(/^## Test Evidence\n\n```\n[\s\S]*\n```\n*$/);
  });
  it('carries no email address and no author footer', () => {
    expect(body).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
    expect(body).not.toMatch(/Human author/);
  });
  it('names the tile, counts the files and quotes the rule of each removal', () => {
    expect(body).toMatch(/Tile x10_y10 \(Fixture Tole\)/);
    expect(body).toMatch(/Part of #208/);
    expect(body).toMatch(/`overrides\.json`: zone `suburb`, 3 default storeys, 1 building with a style, 1 removal/);
    expect(body).toMatch(/remove a200004 \(4\.0 m2\): under 6 m2/);
    expect(body).toMatch(/`props\.extra\.json`: 2 taxi_spawn, 6 ped_spawn, 1 shrine, 1 sign/);
    expect(body).toMatch(/`tile\.md`: 3 facts, 2 POIs, 2 mission hooks/);
    expect(body).toMatch(/each removal.*map/i);
  });
  it('does not claim a missing file or assume the tile has never had edits', () => {
    const partial = fixtureInput({ overridesText: undefined });
    const result = checkTile(partial);
    const draft = prBody({ input: partial, result, validateLines: [`OK ${FIXTURE_ID}`], issue: 208 });
    expect(draft).not.toMatch(/Three files|had only the pipeline defaults|`overrides\.json`:/);
  });
  it('quotes the check and the validate output as evidence', () => {
    expect(body).toMatch(/\$ bun run pipeline check x10_y10\n[\s\S]*OK x10_y10: 0 errors, 0 warnings/);
    expect(body).toContain('check: 1 tile, 0 failed, 0 errors, 0 warnings');
    expect(body).toMatch(/\$ bun run pipeline validate x10_y10\nOK x10_y10/);
  });
});
