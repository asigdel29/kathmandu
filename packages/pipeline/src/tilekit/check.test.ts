// Tests for every rule of the mechanical tile check, each on the small synthetic tile of fixture.ts.
import { describe, expect, it } from 'vitest';
import { checkTile, formatResult, type CheckResult, type Finding } from './check.ts';
import type { TileFeature } from './features.ts';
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
  it('does not report success when the required terrain is absent or invalid', () => {
    const bad = flatHeight();
    bad[0] = NaN;
    for (const height of [undefined, new Float32Array(1), bad]) {
      const result = checkTile(fixtureInput({ height }));
      expect(found(result, 'props.terrain', 'error')).toHaveLength(1);
    }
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
  it('keeps a building away from a road, over a footway or just at the kerb', () => {
    const features = [...fixtureFeatures(), building('a200006', 400, 295, 10, 10)];
    const r = checkTile(fixtureInput({ features, ...withOverrides({ buildings: { a200002: { remove: true }, a200006: { remove: true } } }) }));
    const errors = found(r, 'overrides.remove', 'error').map((f) => f.message);
    expect(errors).toHaveLength(2);
    expect(errors[1]).toMatch(/a200006.*footway/);
    // A footprint with a corner on the carriageway, but not across the centreline, is not a removal case.
    const beside = [...fixtureFeatures(), building('a200007', 400, 402, 10, 10)];
    const kerb = checkTile(fixtureInput({ features: beside, ...withOverrides({ buildings: { a200007: { remove: true } } }) }));
    expect(found(kerb, 'overrides.remove', 'error')[0]!.message).toMatch(/10\.0 m2.*10%.*residential w100001/);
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

describe('removal evidence', () => {
  /** The decision for one footprint, without unrelated props or notes in the result. */
  function removal(footprint: TileFeature, other: TileFeature[] = [], roads = {}, notesText = FIXTURE_NOTES): Finding {
    const features = [footprint, ...other];
    const overrides = { buildings: { [footprint.id]: { remove: true } }, roads };
    const r = checkTile(fixtureInput({ features, notesText, ...withOverrides(overrides) }));
    return r.findings.find((f) => f.rule === 'overrides.remove')!;
  }
  const house = building('a100010', 400, 400, 10, 10);
  const street = (z: number, tags = {}): TileFeature => road('w100010', 'residential', [[300, z], [600, z]], tags);

  it('keeps the automatic sliver rule strict and warns only below 12 m2', () => {
    const level = (width: number): string => removal(building('a100010', 400, 400, width, 2)).level;
    expect([2.9, 3, 5.9, 6].map(level)).toEqual(['info', 'warning', 'warning', 'error']);
  });
  it('does not mistake an end, a corner or the courtyard for a crossing', () => {
    const end = road('w100010', 'residential', [[300, 405], [400, 405]]);
    // The line clips 3.54 m from the corner without crossing the body of the house.
    const clip = road('w100010', 'residential', [[380, 422.5], [422.5, 380]]);
    const stub = road('w100010', 'service', [[390, 405], [404, 405]]);
    const turn = road('w100010', 'service', [[390, 405], [404, 405], [404, 406], [390, 406]]);
    expect(removal(house, [end]).level).toBe('error');
    expect(removal(house, [clip]).level).toBe('error');
    expect(removal(house, [stub]).level).toBe('error');
    expect(removal(house, [turn], { w100010: { width: 2 } }).level).toBe('error');
    const court = building('a100011', 300, 300, 90, 90);
    const courtyard = building('a100012', 310, 310, 70, 70);
    court.geometry.coordinates = [court.geometry.coordinates, courtyard.geometry.coordinates].flat();
    const drive = road('w100010', 'service', [[320, 340], [365, 340]]);
    expect(removal(court, [drive]).level).toBe('error');
  });
  it('requires a known vehicle class and does not treat a covered footway as an ordinary road', () => {
    const way = (cls: string, tags = {}) => road('w100011', cls, [[405, 380], [405, 420]], tags);
    for (const cls of ['footway', 'pedestrian', 'track', 'path', 'steps', 'cycleway', '']) {
      expect(removal(house, [way(cls)]).level).toBe('error');
    }
    expect(removal(house, [street(405), way('footway', { tunnel: 'building_passage' })]).level).toBe('error');
  });
  it('uses the drawn road width and area, not the deepest corner or the width tag', () => {
    const side = street(399.6, { width: '1' });
    expect(removal(house, [side])).toMatchObject({ level: 'info', message: expect.stringMatching(/26\.0 m2.*26%.*residential w100010/) });
    expect(removal(house, [side], { w100010: { width: 3 } }).level).toBe('error');
    expect(removal(house, [street(397)], { w100010: { width: 12 } }).level).toBe('info');
    expect(removal(house, [street(405)], { w100010: { remove: true } }).level).toBe('error');
    expect(removal(house, [road('w100010', 'service', [[404, 400], [406, 400]])]).level).toBe('error');
    const notDrawn = street(405);
    notDrawn.geometry = { type: 'MultiLineString', coordinates: [notDrawn.geometry.coordinates] };
    expect(removal(house, [notDrawn]).level).toBe('error');
  });
  it('does not treat a road above or below a building as evidence, even beside another way', () => {
    for (const tags of [{ covered: 'yes' }, { tunnel: 'building_passage' }, { bridge: 'yes' }, { layer: '+1' }, { level: '-1' }]) {
      const closed = street(405, tags);
      const other = road('w100011', 'service', [[405, 380], [405, 420]]);
      expect(removal(house, [closed, other]).level).toBe('error');
      expect(removal(house, [street(399.6, tags)]).level).toBe('error');
      expect(removal(building('a100010', 400, 404, 4, 2), [closed]).level).toBe('error');
    }
    expect(removal(house, [street(405, { covered: 'no', bridge: 'no', tunnel: 'no', layer: '0' })]).level).toBe('info');
    for (const type of ['gatehouse', 'carport', 'bridge']) {
      expect(removal(building('a100010', 400, 400, 10, 10, { building: type }), [street(405)]).level).toBe('error');
    }
  });
  it('requires both enclosed buildings and a note for a grounds outline larger than 3000 m2', () => {
    const grounds = building('a100010', 100, 200, 61, 50, { amenity: 'school' });
    const first = building('a100011', 110, 210, 10, 10);
    const second = building('a100012', 130, 210, 10, 10);
    const duplicate = building('a100013', 111, 211, 9, 9);
    const edge = building('a100014', 155, 210, 10, 10);
    expect(removal(grounds).level).toBe('error');
    expect(removal(grounds, [first, duplicate, edge]).level).toBe('error');
    expect(removal(building('a100010', 100, 200, 60, 50), [first, second]).level).toBe('error');
    const warehouse = building('a100010', 100, 200, 61, 50, { building: 'warehouse' });
    expect(removal(warehouse, [first, second]).level).toBe('error');
    const evidence = FIXTURE_NOTES.replace('## POIs', 'The map history shows a100010 as school grounds over two classrooms.\n\n## POIs');
    expect(removal(grounds, [first, second])).toMatchObject({ level: 'error', message: expect.stringMatching(/tile\.md/) });
    expect(removal(grounds, [first, second], {}, evidence.replace('a100010', 'a1000100')).level).toBe('error');
    expect(removal(grounds, [first, second], {}, evidence)).toMatchObject({ level: 'warning', message: expect.stringMatching(/grounds.*a100011.*a100012.*tile\.md/) });
    expect(removal(warehouse, [first, second], {}, evidence).level).toBe('error');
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
  it('omits the buildings a neighbour removes or replaces with a landmark', () => {
    const heroes = [{ slug: 'fixture-stupa', ring: [[0, 280], [10, 280], [10, 330], [0, 330]] as [number, number][] }];
    const features = [building('a400001', -5, 290, 12, 20), building('a400002', -5, 340, 12, 20)];
    const neighbours = [{ id: 'x11_y10', features, heroes, removed: ['a400002'] }];
    const props = [...fixtureProps(), prop('ped_spawn', 798, 300), prop('ped_spawn', 798, 350)];
    const r = checkTile(fixtureInput({ neighbours, ...withProps(props) }));
    expect(found(r, 'props.footprint', 'error')).toEqual([]);
  });
  it('uses the neighbour terrain in the frame of the building that carries the sign', () => {
    const height = flatHeight();
    for (let i = 0; i < height.length; i++) height[i] = FIXTURE_GROUND_M - i % 65;
    const neighbours = [{ id: 'x11_y10', height, features: [building('a400001', -5, 290, 30, 20)] }];
    const props = [...fixtureProps(), prop('sign', 794.5, 300, FIXTURE_Y - 2), prop('awning', 794.5, 305, FIXTURE_Y + 2)];
    const r = checkTile(fixtureInput({ neighbours, ...withProps(props) }));
    expect(found(r, 'props.terrain', 'error').map((f) => f.message)).toEqual([expect.stringMatching(/awning/)]);
  });
  it('does not let a corrupt or absent neighbour height hide a misplaced sign', () => {
    const props = [...fixtureProps(), prop('sign', 794.5, 300, FIXTURE_Y + 5)];
    for (const height of [flatHeight(NaN), undefined]) {
      const neighbours = [{ id: 'x11_y10', height, features: [building('a400001', -5, 290, 30, 20)] }];
      const r = checkTile(fixtureInput({ neighbours, ...withProps(props) }));
      expect(found(r, 'props.terrain', 'error')[0]?.message).toMatch(/sign.*x11_y10/);
    }
  });
  it('checks a fixed prop against the mesh but also accepts the game surface for a spawn', () => {
    const height = flatHeight();
    height[66] = FIXTURE_GROUND_M + 4;
    const props = [...fixtureProps(), prop('shrine', 6.25, 6.25, FIXTURE_Y + 1), prop('ped_spawn', 6.25, 6.25, FIXTURE_Y + 1)];
    const r = checkTile(fixtureInput({ height, ...withProps(props) }));
    expect(found(r, 'props.terrain', 'error').map((f) => f.message)).toEqual([expect.stringMatching(/shrine.*1\.00 m off/)]);
  });
  it('uses the road widths and removals of both tiles, but counts only the local road length', () => {
    const features = [...fixtureFeatures().filter((f) => f.kind !== 'road'), road('w100001', 'residential', [[400, 500], [450, 500]])];
    const next = [road('w400001', 'service', [[3, 0], [3, 800]]), road('w400002', 'primary', [[0, 380], [0, 430]])];
    const neighbours = [{ id: 'x11_y10', features: next, roads: { w400001: { width: 12 }, w400002: { remove: true } } }];
    const props = [prop('shrine', 420, 506), prop('shrine', 797, 300), prop('prayer_flags', 799, 400)];
    const r = checkTile(fixtureInput({ features, neighbours, ...withProps(props), ...withOverrides({ roads: { w100001: { width: 12 } } }) }));
    expect(found(r, 'props.road', 'error').map((f) => f.message)).toEqual([
      expect.stringMatching(/w100001.*7\.5 m/), expect.stringMatching(/w400001.*7\.5 m/),
    ]);
    expect(found(r, 'props.count', 'warning')).toHaveLength(2);
  });
  it('recognises the part of a removal that a vehicle road crosses in the next tile', () => {
    const features = [...fixtureFeatures(), building('a200005', 790, 600, 18, 10)];
    const neighbours = [{ id: 'x11_y10', features: [road('w400001', 'residential', [[4, 550], [4, 650]])] }];
    const r = checkTile(fixtureInput({ features, neighbours, ...withOverrides({ buildings: { a200005: { remove: true } } }) }));
    expect(found(r, 'overrides.remove', 'info')[0]?.message).toMatch(/w400001/);
  });
  it('counts the two halves of the same carriageway at a tile boundary, without counting a repeat twice', () => {
    const part = road('w400001', 'residential', [[700, 599.6], [800, 599.6]]);
    const features = [...fixtureFeatures(), building('a200005', 794, 600, 10, 10), part];
    const neighbours = [{ id: 'x11_y10', features: [road('w400001', 'residential', [[0, 599.6], [100, 599.6]])] }];
    const override = withOverrides({ buildings: { a200005: { remove: true } } });
    const both = checkTile(fixtureInput({ features, neighbours, ...override }));
    expect(found(both, 'overrides.remove', 'info')[0]?.message).toMatch(/26\.0 m2.*26%.*w400001/);
    const repeated = checkTile(fixtureInput({ features: [...features, part], ...override }));
    expect(found(repeated, 'overrides.remove', 'error')).toHaveLength(1);
  });
  it('joins a continuous crossing split at the tile edge, not separate stubs on the same way', () => {
    const features = [building('a200005', 798, 550, 4, 40), road('w400001', 'residential', [[700, 570], [800, 570]])];
    const override = withOverrides({ buildings: { a200005: { remove: true } } });
    const across = (z: number) => checkTile(fixtureInput({
      features, ...override, neighbours: [{ id: 'x11_y10', features: [road('w400001', 'residential', [[0, z], [100, z]])] }],
    }));
    expect(found(across(570), 'overrides.remove', 'info')[0]?.message).toMatch(/crosses it for 4 m/);
    expect(found(across(580), 'overrides.remove', 'error')).toHaveLength(1);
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
    const outside = fixtureInput({ features: [...fixtureFeatures(), airfield], ...withOverrides({ zone: 'airport' }) });
    expect(found(checkTile(outside), 'airport.zone', 'error')[0]?.message).toMatch(/0 of 4/);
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
  it('rejects empty starter sections even after the facts have been added', () => {
    const r = checkTile(fixtureInput(notes((md) => `${md.split('## POIs')[0]}## POIs\n\n## Mission hooks\n`)));
    expect(found(r, 'notes.section', 'error')).toHaveLength(2);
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
  it('checks the exact part number when the partition split an area', () => {
    const features = [...fixtureFeatures(), building('a1777776#0', 600, 500, 10, 10)];
    const r = checkTile(fixtureInput({ features, ...notes((md) => md.replace('n300001', 'a1777776#0 and a1777776#1')) }));
    expect(found(r, 'notes.id', 'error').map((f) => f.message)).toEqual([expect.stringMatching(/a1777776#1/)]);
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

describe('overlap at full precision', () => {
  it('measures a footprint beside the two pieces of a split road without a clipper error', () => {
    const ring: [number, number][] = [[51.13348900884921, 5.004247401811199], [56.76542743774826, 5.580483397885928], [57.515037456757454, -1.6003036341817278], [51.87323573732283, -2.1876210922496284], [51.13348900884921, 5.004247401811199]];
    // One way, split in two at the tile edge.
    const features = [
      road('w184128911', 'residential', [[58.59999932593382, 5.281283938249317], [58.98046218418949, 0]]),
      road('w184128911', 'residential', [[58.98046218418949, 0], [60.099219362549775, -15.52970070185188]]),
      { id: 'a200009', kind: 'building', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { building: 'yes', poi: false } },
    ];
    const result = checkTile(fixtureInput({ features, overridesText: JSON.stringify({ buildings: { a200009: { remove: true } } }) }));
    expect(result.findings.filter((f) => f.rule === 'overrides.remove')).toHaveLength(1);
  });
});

describe('removal limits', () => {
  const removal = (feature: TileFeature): CheckResult => checkTile(fixtureInput({
    features: [...fixtureFeatures(), feature],
    ...withOverrides({ buildings: { [feature.id]: { remove: true } } }),
  }));

  it('does not accept a quarter of a kiosk when the overlap is under 3 m2', () => {
    // 4 m by 2 m, 0.6 m into the 6 m carriageway: 2.4 m2, which is 30% of it.
    const result = removal(building('a200010', 400, 402.4, 4, 2));
    expect(found(result, 'overrides.remove', 'info')).toEqual([]);
    expect(found(result, 'overrides.remove', 'warning')[0]?.message).toMatch(/borderline/);
  });
  it('rejects one override that names two footprints', () => {
    const two = [[0, 0], [20, 0]].map(([dx, dz]) => building('a200011', 600 + dx!, 500 + dz!, 2, 2).geometry.coordinates);
    const result = removal({ ...building('a200011', 600, 500, 2, 2), geometry: { type: 'MultiPolygon', coordinates: two } });
    expect(found(result, 'overrides.remove', 'error')[0]?.message).toMatch(/expected one footprint, found 2/);
  });
});

describe('prayer flags on a roof', () => {
  // The fixture school: flat ground at y 20, three storeys, so the roof is drawn at 20 - 0.3 + 3 x 3.1 + 0.6.
  const roof = FIXTURE_Y - 0.3 + 9.9;
  const flags = (y: number, change = {}): Finding[] => checkTile(fixtureInput({ ...withProps([...fixtureProps(), prop('prayer_flags', 210, 416, y)]), ...change }))
    .findings.filter((f) => f.level === 'error' && f.rule.startsWith('props.'));

  it('accepts a foot at the height of the roof under it', () => {
    expect(flags(roof)).toEqual([]);
    expect(flags(roof + 0.2)).toEqual([]);
  });
  it('rejects flags inside the building, at ground level or below the roof', () => {
    for (const y of [FIXTURE_Y, roof - 1]) {
      expect(flags(y).map((f) => f.rule)).toContain('props.footprint');
    }
  });
  it('rejects flags that float above the roof', () => {
    expect(flags(roof + 1).map((f) => f.rule)).toEqual(['props.terrain', 'props.footprint']);
  });
  it('rejects flags on a lower roof that are inside a taller building', () => {
    const tower = building('a200013', 205, 411, 10, 10, { 'building:levels': '6' });
    expect(flags(roof, { features: [...fixtureFeatures(), tower] }).map((f) => f.rule)).toContain('props.footprint');
  });
  it('follows the slope of a pitched roof', () => {
    // 12 m deep, ridge in the middle: at the ridge the roof is above the eaves height.
    const change = withOverrides({ zone: 'suburb', buildings: { a200001: { levels: 3, roof: 'pitched' } } });
    expect(flags(roof, change).map((f) => f.rule)).toContain('props.footprint');
  });
});

describe('a roof that the build draws solid', () => {
  const removeRoof = (lane: [number, number][]): CheckResult => checkTile(fixtureInput({
    features: [...fixtureFeatures(), building('a200012', 500, 300, 10, 10, { building: 'roof' }), road('w200012', 'footway', lane)],
    ...withOverrides({ buildings: { a200012: { remove: true } } }),
  }));

  it('can be removed when a road or footway runs inside it', () => {
    const result = removeRoof([[505, 290], [505, 320]]);
    expect(found(result, 'overrides.remove', 'info')[0]?.message).toMatch(/solid block/);
    expect(found(result, 'overrides.remove', 'error')).toEqual([]);
  });
  it('is kept when no road or footway runs inside it', () => {
    expect(found(removeRoof([[520, 290], [520, 320]]), 'overrides.remove', 'error')[0]?.message).toMatch(/building=roof can span a road/);
  });
});
