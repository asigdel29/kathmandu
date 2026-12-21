// Tests for every rule of the mechanical tile check, each on the small synthetic tile of fixture.ts.
import { describe, expect, it } from 'vitest';
import { checkTile, formatResult, type CheckResult, type Finding } from './check.ts';
import { FIXTURE_GROUND_M, FIXTURE_ID, FIXTURE_NOTES, FIXTURE_Y, area, building, fixtureFeatures, fixtureInput, fixtureProps, flatHeight, prop, road } from './fixture.ts';

/** The findings of one rule at one level. */
function found(result: CheckResult, rule: string, level: Finding['level']): Finding[] {
  return result.findings.filter((f) => f.rule === rule && f.level === level);
}
const withProps = (props: unknown[]): { propsText: string } => ({ propsText: JSON.stringify({ props }) });
const withOverrides = (o: unknown): { overridesText: string } => ({ overridesText: JSON.stringify(o) });

describe('a tile that follows every rule', () => {
  it('has no error and no warning', () => {
    const r = checkTile(fixtureInput());
    expect(r.findings.filter((f) => f.level !== 'info')).toEqual([]);
    expect(r).toMatchObject({ id: FIXTURE_ID, errors: 0, warnings: 0 });
  });
});

describe('files', () => {
  it('fails without the features file, and checks nothing else', () => {
    const r = checkTile(fixtureInput({ features: undefined }));
    expect(found(r, 'files', 'error')).toHaveLength(1);
    expect(r.findings).toHaveLength(1);
  });
  it('fails without tile.md and warns without overrides.json', () => {
    expect(found(checkTile(fixtureInput({ notesText: undefined })), 'files', 'error')).toHaveLength(1);
    expect(found(checkTile(fixtureInput({ overridesText: undefined })), 'files', 'warning')).toHaveLength(1);
  });
  it('warns when the terrain is not from a build', () => {
    expect(found(checkTile(fixtureInput({ heightIsBuilt: false })), 'props.terrain', 'warning')).toHaveLength(1);
  });
});

describe('overrides', () => {
  it('fails on a value the schema does not allow', () => {
    for (const bad of [{ style: 'marble' }, { levels: 0 }, { roof: 'dome' }, { floors: 2 }]) {
      const r = checkTile(fixtureInput(withOverrides({ buildings: { a200001: bad } })));
      expect(found(r, 'overrides.schema', 'error').length).toBeGreaterThan(0);
    }
    expect(found(checkTile(fixtureInput({ overridesText: '{ not json' })), 'overrides.schema', 'error')).toHaveLength(1);
    expect(found(checkTile(fixtureInput(withOverrides({ zone: 'downtown' }))), 'overrides.schema', 'error')).toHaveLength(1);
  });
  it('fails on a building id or a road id that the features do not have, and on an id of the wrong kind', () => {
    const r = checkTile(fixtureInput(withOverrides({ buildings: { a999999: { levels: 2 }, w100001: { levels: 2 } }, roads: { w999999: { lanes: 2 } } })));
    expect(found(r, 'overrides.id', 'error').map((f) => f.message).join('\n')).toMatch(/a999999[\s\S]*w100001[\s\S]*w999999/);
  });
  it('accepts the removal of a footprint under 6 m2 and names the rule', () => {
    const r = checkTile(fixtureInput(withOverrides({ buildings: { a200004: { remove: true } } })));
    expect(found(r, 'overrides.remove', 'error')).toEqual([]);
    expect(found(r, 'overrides.remove', 'info')[0]!.message).toMatch(/a200004.*4\.0 m2.*under 6 m2/);
  });
  it('accepts the removal of a footprint that a vehicle road centreline crosses and names the road', () => {
    const features = [...fixtureFeatures(), building('a200005', 400, 395, 10, 10)];
    const r = checkTile(fixtureInput({ features, ...withOverrides({ buildings: { a200005: { remove: true } } }) }));
    expect(found(r, 'overrides.remove', 'error')).toEqual([]);
    expect(found(r, 'overrides.remove', 'info')[0]!.message).toMatch(/a200005.*residential w100001/);
  });
  it('fails the removal of a footprint of 6 m2 or more that no vehicle road crosses', () => {
    const features = [...fixtureFeatures(), building('a200006', 400, 295, 10, 10)];
    const r = checkTile(fixtureInput({ features, ...withOverrides({ buildings: { a200002: { remove: true }, a200006: { remove: true } } }) }));
    const errors = found(r, 'overrides.remove', 'error').map((f) => f.message);
    expect(errors).toHaveLength(2);
    expect(errors[1]).toMatch(/a200006.*footway/);
    // A footprint with a corner on the carriageway, but not across the centreline, is not a removal case.
    const beside = [...fixtureFeatures(), building('a200007', 400, 402, 10, 10)];
    const kerb = checkTile(fixtureInput({ features: beside, ...withOverrides({ buildings: { a200007: { remove: true } } }) }));
    expect(found(kerb, 'overrides.remove', 'error')[0]!.message).toMatch(/reaches 1\.0 m into the carriageway of residential w100001/);
  });
  it('fails the removal of a footprint over a covered, tunnel or layered road', () => {
    const passages: Record<string, string>[] = [{ covered: 'yes' }, { tunnel: 'building_passage' }, { layer: '-1' }];
    for (const tags of passages) {
      const features = [...fixtureFeatures().filter((f) => f.id !== 'w100001'), road('w100001', 'residential', [[100, 400], [700, 400]], tags), building('a200005', 400, 395, 10, 10)];
      const r = checkTile(fixtureInput({ features, ...withOverrides({ buildings: { a200005: { remove: true } } }) }));
      expect(found(r, 'overrides.remove', 'error')[0]!.message).toMatch(new RegExp(Object.keys(tags)[0]!));
    }
  });
  it('warns on commercial_glass in a zone that is not commercial or old-core', () => {
    const glass = { buildings: { a200002: { style: 'commercial_glass' } } };
    expect(found(checkTile(fixtureInput(withOverrides({ zone: 'suburb', ...glass }))), 'overrides.glass', 'warning')).toHaveLength(1);
    expect(found(checkTile(fixtureInput(withOverrides({ zone: 'commercial', ...glass }))), 'overrides.glass', 'warning')).toEqual([]);
    expect(found(checkTile(fixtureInput(withOverrides({ zone: 'old-core', ...glass }))), 'overrides.glass', 'warning')).toEqual([]);
    expect(found(checkTile(fixtureInput({ defaultZone: 'hills', ...withOverrides(glass) })), 'overrides.glass', 'warning')).toHaveLength(1);
    const two = { buildings: { a200002: { style: 'commercial_glass' }, a200003: { style: 'commercial_glass' } } };
    expect(found(checkTile(fixtureInput(withOverrides(two))), 'overrides.glass', 'warning').map((f) => f.message)).toEqual([expect.stringMatching(/^2 buildings .*a200002, a200003$/)]);
  });
});

describe('props', () => {
  it('fails on a file the schema does not allow', () => {
    expect(found(checkTile(fixtureInput(withProps([{ type: 'fountain', x: 1, y: 1, z: 1 }]))), 'props.schema', 'error')).toHaveLength(1);
  });
  it('fails on a prop outside the tile', () => {
    const r = checkTile(fixtureInput(withProps([...fixtureProps(), prop('shrine', 800, 350), prop('shrine', 400, -1)])));
    expect(found(r, 'props.tile', 'error')).toHaveLength(2);
  });
  it('fails on a prop more than 0.3 m off the terrain and accepts 0.3 m', () => {
    const r = checkTile(fixtureInput(withProps([...fixtureProps(), prop('shrine', 420, 350, FIXTURE_Y + 0.3), prop('shrine', 440, 350, FIXTURE_Y - 0.4)])));
    const errors = found(r, 'props.terrain', 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toMatch(/440.*0\.40 m/);
  });
  it('fails on a prop inside a footprint of the tile or of a neighbour', () => {
    const inside = checkTile(fixtureInput(withProps([...fixtureProps(), prop('ped_spawn', 245, 415)])));
    expect(found(inside, 'props.footprint', 'error')[0]!.message).toMatch(/a200002/);
    // The neighbour to the east: its footprint at local x -5..5 lies at x 795..805 in the frame of this tile.
    const neighbours = [{ id: 'x11_y10', features: [building('a400001', -5, 290, 10, 20)] }];
    const near = checkTile(fixtureInput({ neighbours, ...withProps([...fixtureProps(), prop('ped_spawn', 798, 300)]) }));
    expect(found(near, 'props.footprint', 'error')[0]!.message).toMatch(/a400001.*x11_y10/);
  });
  it('does not count a removed footprint', () => {
    const r = checkTile(fixtureInput({ ...withProps([...fixtureProps(), prop('ped_spawn', 501, 441)]), ...withOverrides({ buildings: { a200004: { remove: true } } }) }));
    expect(found(r, 'props.footprint', 'error')).toEqual([]);
  });
  it('does not count a footprint under a landmark, which the build does not draw', () => {
    const heroes = [{ slug: 'fixture-stupa', ring: [[230, 400], [260, 400], [260, 430], [230, 430]] as [number, number][] }];
    const r = checkTile(fixtureInput({ heroes, ...withProps([...fixtureProps().filter((p) => p.type !== 'sign'), prop('prayer_flags', 245, 415)]) }));
    expect(found(r, 'props.footprint', 'error')).toEqual([]);
  });
  it('fails on a spawn under 1.2 m from a wall and on a shrine under 2 m', () => {
    const r = checkTile(fixtureInput(withProps([...fixtureProps(), prop('ped_spawn', 245, 409), prop('ped_spawn', 245, 408.8), prop('shrine', 305, 408.5), prop('shrine', 305, 407.9)])));
    const errors = found(r, 'props.wall', 'error').map((f) => f.message);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/ped_spawn.*1\.00 m.*1\.2 m/);
    expect(errors[1]).toMatch(/shrine.*1\.50 m.*2 m/);
  });
  it('warns on a sign or an awning outside 0.3 to 0.6 m from a wall', () => {
    const r = checkTile(fixtureInput(withProps([...fixtureProps(), prop('sign', 305, 409.9), prop('awning', 305, 409.2), prop('awning', 305, 409.6)])));
    const warnings = found(r, 'props.band', 'warning').map((f) => f.message);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^2 signs or awnings .*prop 10 sign 0\.10 m, prop 11 awning 0\.80 m$/);
  });
  it('fails on a shrine under 4.5 m and prayer flags under 3 m from a vehicle road centreline, not from a footway', () => {
    const r = checkTile(fixtureInput(withProps([...fixtureProps(), prop('shrine', 420, 396), prop('prayer_flags', 440, 397.5), prop('prayer_flags', 460, 396.9), prop('shrine', 480, 303)])));
    const errors = found(r, 'props.road', 'error').map((f) => f.message);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/shrine.*4\.00 m.*w100001.*4\.5 m/);
    expect(errors[1]).toMatch(/prayer_flags.*2\.50 m.*3 m/);
  });
  it('asks a shrine for 1.5 m from the edge of a wide road', () => {
    const features = [...fixtureFeatures(), road('w100003', 'primary', [[100, 600], [700, 600]])];
    const r = checkTile(fixtureInput({ features, ...withProps([...fixtureProps(), prop('shrine', 400, 607), prop('shrine', 440, 608)]) }));
    expect(found(r, 'props.road', 'error').map((f) => f.message)).toEqual([expect.stringMatching(/shrine \(400, 607\) is 7\.00 m .*primary w100003; keep 7\.5 m/)]);
  });
  it('accepts a sign at the base of its building on a slope, and fails a sign 3 m above the ground', () => {
    // The ground rises 1 m for each 12.5 m to the south, so the building at z 410 to 420 stands on its north edge.
    const height = flatHeight();
    for (let row = 0; row < 65; row++) for (let col = 0; col < 65; col++) height[row * 65 + col] = FIXTURE_GROUND_M + row;
    const y = (z: number): number => FIXTURE_Y + z / 12.5;
    const props = fixtureProps().map((p) => ({ ...p, y: y(p.z) }));
    const base = y(410);
    const r = checkTile(fixtureInput({ height, ...withProps([...props, prop('sign', 250.5, 415, base), prop('awning', 250.5, 416, y(416) + 3)]) }));
    expect(found(r, 'props.terrain', 'error').map((f) => f.message)).toEqual([expect.stringMatching(/awning .*3\.00 m off/)]);
  });
  it('fails on spawn counts outside 2-4 taxis and 6-10 walkers', () => {
    const few = checkTile(fixtureInput(withProps(fixtureProps().slice(1, 7))));
    expect(found(few, 'props.count', 'error').map((f) => f.message).join('\n')).toMatch(/taxi_spawn: 1[\s\S]*ped_spawn: 5/);
    const many = checkTile(fixtureInput(withProps([...fixtureProps(), ...[0, 1, 2].map((k) => prop('taxi_spawn', 200 + 20 * k, 398)), ...[0, 1, 2, 3, 4].map((k) => prop('ped_spawn', 160 + 20 * k, 300))])));
    expect(found(many, 'props.count', 'error')).toHaveLength(2);
  });
  it('relaxes the spawn counts to a warning when the tile has under 150 m of vehicle road', () => {
    const features = [...fixtureFeatures().filter((f) => f.id !== 'w100001'), road('w100001', 'residential', [[100, 400], [249, 400]])];
    const r = checkTile(fixtureInput({ features, ...withProps(fixtureProps().slice(2)) }));
    expect(found(r, 'props.count', 'error')).toEqual([]);
    expect(found(r, 'props.count', 'warning')[0]!.message).toMatch(/taxi_spawn: 0.*149 m/);
  });
});

describe('airport rule', () => {
  const airfield = area('a500001', 'landuse', 0, 0, 800, 200, { aeroway: 'aerodrome' });
  const hangar = building('a200010', 100, 50, 40, 30);
  it('fails on zone airport when most footprints lie outside the aerodrome', () => {
    const features = [...fixtureFeatures(), airfield, hangar];
    const r = checkTile(fixtureInput({ features, ...withOverrides({ zone: 'airport', buildings: {} }) }));
    expect(found(r, 'airport.zone', 'error')[0]!.message).toMatch(/1 of 5/);
    expect(found(checkTile(fixtureInput({ features, defaultZone: 'airport', ...withOverrides({ buildings: {} }) })), 'airport.zone', 'error')).toHaveLength(1);
  });
  it('accepts zone airport when most footprints lie inside the aerodrome', () => {
    const features = [airfield, hangar, building('a200011', 200, 50, 40, 30), building('a200012', 300, 380, 10, 10), ...fixtureFeatures().filter((f) => f.kind !== 'building')];
    const r = checkTile(fixtureInput({ features, notesText: FIXTURE_NOTES.replaceAll('a200001', 'a200010'), ...withOverrides({ zone: 'airport', buildings: {} }) }));
    expect(found(r, 'airport.zone', 'error')).toEqual([]);
    expect(found(r, 'airport.style', 'warning')).toEqual([]);
  });
  it('warns for each unstyled building inside the aerodrome when the zone is not airport', () => {
    const features = [...fixtureFeatures(), airfield, hangar, building('a200011', 200, 50, 40, 30)];
    const r = checkTile(fixtureInput({ features, ...withOverrides({ zone: 'suburb', buildings: { a200011: { style: 'institutional' } } }) }));
    const warnings = found(r, 'airport.style', 'warning');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toMatch(/a200010.*institutional/);
  });
});

describe('tile.md', () => {
  const notes = (change: (md: string) => string): { notesText: string } => ({ notesText: change(FIXTURE_NOTES) });
  it('fails on a heading that is not "# <id> - <name>"', () => {
    expect(found(checkTile(fixtureInput(notes((md) => md.replace(`# ${FIXTURE_ID} - `, '# x10_y11 - ')))), 'notes.heading', 'error')).toHaveLength(1);
    expect(found(checkTile(fixtureInput(notes((md) => md.replace(' - Fixture Tole', ' — Fixture Tole')))), 'notes.heading', 'error')).toEqual([]);
  });
  it('fails on fewer than 3 or more than 6 fact bullets', () => {
    expect(found(checkTile(fixtureInput(notes((md) => md.replace('- A small shrine stands between the street and the footway.\n', '')))), 'notes.facts', 'error')[0]!.message).toMatch(/2 fact bullets/);
    expect(found(checkTile(fixtureInput(notes((md) => md.replace('\n## POIs', '- Four.\n- Five.\n- Six.\n- Seven.\n\n## POIs')))), 'notes.facts', 'error')[0]!.message).toMatch(/7 fact bullets/);
  });
  it('fails on a missing section', () => {
    expect(found(checkTile(fixtureInput(notes((md) => md.replace('## POIs', '## Places')))), 'notes.section', 'error')[0]!.message).toMatch(/## POIs/);
    expect(found(checkTile(fixtureInput(notes((md) => md.replace('## Mission hooks', '## Hooks')))), 'notes.section', 'error')[0]!.message).toMatch(/## Mission hooks/);
  });
  it('fails on a hook coordinate outside the tile, in both forms, and warns on a hook with no coordinate', () => {
    const r = checkTile(fixtureInput(notes((md) => `${md}- Race: from (810, 44) to (x 590, z 800.5), past the east edge (800, 400).\n- Photo: wait at the shrine.\n`)));
    expect(found(r, 'notes.hook', 'error').map((f) => f.message).join('\n')).toMatch(/\(810, 44\)[\s\S]*\(590, 800\.5\)/);
    expect(found(r, 'notes.hook', 'error')).toHaveLength(2);
    expect(found(r, 'notes.hook', 'warning')[0]!.message).toMatch(/Photo/);
  });
  it('fails on an area id that the features do not have and warns on a node or way id that can be from the live map', () => {
    const r = checkTile(fixtureInput(notes((md) => md.replace('- n300001 -', '- n300001 - a777777 - w888888 - n999999 -'))));
    expect(found(r, 'notes.id', 'error')[0]!.message).toMatch(/a777777/);
    expect(found(r, 'notes.id', 'warning').map((f) => f.message).join('\n')).toMatch(/w888888[\s\S]*n999999/);
  });
  it('accepts a way id whose area is in the features, and an id of a neighbour', () => {
    const features = [...fixtureFeatures(), building('a1777776', 600, 500, 10, 10)];
    const neighbours = [{ id: 'x11_y10', features: [building('a400001', 100, 100, 10, 10)] }];
    const r = checkTile(fixtureInput({ features, neighbours, ...notes((md) => md.replace('- n300001 -', '- n300001 - w888888 - a400001 -')) }));
    expect(found(r, 'notes.id', 'error')).toEqual([]);
    expect(found(r, 'notes.id', 'warning')).toEqual([]);
  });
  it('warns when a count does not agree with the features', () => {
    const r = checkTile(fixtureInput(notes((md) => md.replace('- The tile has one street', '- The tile has 3 schools, 9 buildings and two temples. It has one street'))));
    const warnings = found(r, 'notes.count', 'warning').map((f) => f.message);
    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toMatch(/3 schools.*1/);
    expect(warnings[1]).toMatch(/9 buildings.*4/);
  });
  it('accepts a count that agrees, an approximate count and a count of a part', () => {
    const r = checkTile(fixtureInput(notes((md) => md.replace('- The tile has one street', '- The tile has 4 buildings, about 4 footprints and 2 small buildings. It has one street'))));
    expect(found(r, 'notes.count', 'warning')).toEqual([]);
  });
  it('warns on a sentence over 25 words', () => {
    const long = Array.from({ length: 26 }, () => 'word').join(' ');
    expect(found(checkTile(fixtureInput(notes((md) => md.replace('- The tile has one street', `- ${long}. The tile has one street`)))), 'notes.sentence', 'warning')[0]!.message).toMatch(/26 words/);
  });
  it('fails on a banned word in tile.md and in overrides.json', () => {
    expect(found(checkTile(fixtureInput(notes((md) => md.replace('A small shrine', 'An assistant says a small shrine')))), 'notes.banned', 'error')[0]!.message).toMatch(/assistant/);
    const r = checkTile(fixtureInput(withOverrides({ zone: 'suburb', buildings: {}, notes: 'generated draft' })));
    expect(found(r, 'notes.banned', 'error')[0]!.message).toMatch(/overrides\.json.*generated/);
  });
});

describe('formatResult', () => {
  it('prints one line for each finding and a last line with the verdict', () => {
    const r = checkTile(fixtureInput(withProps([...fixtureProps(), prop('shrine', 800, 350)])));
    const lines = formatResult(r);
    expect(lines.filter((l) => l.startsWith('ERR '))).toEqual([expect.stringMatching(new RegExp(`^ERR ${FIXTURE_ID} props\\.tile: `))]);
    expect(lines.at(-1)).toBe(`FAIL ${FIXTURE_ID}: 1 error, 0 warnings`);
    expect(formatResult(checkTile(fixtureInput())).at(-1)).toBe(`OK ${FIXTURE_ID}: 0 errors, 0 warnings`);
  });
});
