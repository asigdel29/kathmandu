// Tests for the facts summary of a tile: position, places, roads, buildings, terrain, removal candidates and suggested spawns.
import { describe, expect, it } from 'vitest';
import { localToLonLat, tileOrigin } from '@ktm/geo';
import { checkTile } from './check.ts';
import { GEOCODE_NOTE, formatFacts, tileFacts, type FactsInput } from './facts.ts';
import { FIXTURE_GROUND_M, FIXTURE_ID, FIXTURE_NOTES, area, building, fixtureFeatures, fixtureInput, flatHeight, road } from './fixture.ts';

/** The facts input of the synthetic tile; a test changes one part of it. */
function input(change: Partial<FactsInput> = {}): FactsInput {
  return { id: FIXTURE_ID, features: fixtureFeatures(), neighbours: [], height: flatHeight(), zone: 'suburb', places: [], ...change };
}

describe('position', () => {
  it('gives the centre and the four corners in latitude and longitude', () => {
    const f = tileFacts(input());
    const o = tileOrigin(FIXTURE_ID);
    const centre = localToLonLat(o.x + 400, o.z + 400);
    expect(f.centre.lat).toBeCloseTo(centre.lat, 6);
    expect(f.centre.lon).toBeCloseTo(centre.lon, 6);
    expect(f.corners.nw.lat).toBeGreaterThan(f.corners.sw.lat);
    expect(f.corners.ne.lon).toBeGreaterThan(f.corners.nw.lon);
    expect(f.geocode).toBe(GEOCODE_NOTE);
    expect(GEOCODE_NOTE).toMatch(/reverse geocode of the centre and the four corners/);
  });
});

describe('places', () => {
  const places = [
    { tile: FIXTURE_ID, places: [{ id: 'n1', name: 'Inside Tole', rank: 'tole', x: 500, z: 400 }] },
    // The tile to the east: local (100, 400) there is (900, 400) here, 500 m east of the centre and 100 m past the edge.
    { tile: 'x11_y10', places: [{ id: 'n2', name: 'East Chowk', nameNe: 'पूर्व चोक', rank: 'suburb', x: 100, z: 400 }] },
    // The tile to the north: local (400, 500) there is (400, -300) here.
    { tile: 'x10_y11', places: [{ id: 'n3', name: 'North Gaun', rank: 'hamlet', x: 400, z: 500 }] },
  ];
  it('lists the named places inside the tile and the nearest one with distance and bearing', () => {
    const f = tileFacts(input({ places }));
    expect(f.places.inside.map((p) => p.name)).toEqual(['Inside Tole']);
    expect(f.places.nearest).toMatchObject({ name: 'Inside Tole', distanceM: 100, bearing: 'east', edgeM: 0 });
    expect(f.places.outside).toMatchObject([
      { name: 'East Chowk', nameNe: 'पूर्व चोक', distanceM: 500, bearing: 'east', edgeM: 100, tile: 'x11_y10' },
      { name: 'North Gaun', distanceM: 700, bearing: 'north', edgeM: 300, tile: 'x10_y11' },
    ]);
  });
  it('says when the name of the tile is a place outside it', () => {
    const f = tileFacts(input({ places: places.slice(1), partitionName: 'East Chowk' }));
    expect(f.places.inside).toEqual([]);
    expect(f.places.nearest).toMatchObject({ name: 'East Chowk', distanceM: 500 });
    expect(formatFacts(f).join('\n')).toMatch(/"East Chowk" is not inside the tile: it is 500 m east of the centre, 100 m past the tile edge/);
  });
});

describe('roads', () => {
  it('sums the lengths of the pieces of a returning way but counts the way only once', () => {
    const features = [...fixtureFeatures(), road('w100001', 'residential', [[0, 430], [50, 430]], { name: 'Fixture Marg' })];
    expect(tileFacts(input({ features })).roads.named[0]).toMatchObject({ lengthM: 650, ways: 1 });
  });
  it('sums the lengths by class and by name, and the vehicle road length', () => {
    const features = [...fixtureFeatures(), road('w100003', 'residential', [[100, 500], [300, 500]], { name: 'Fixture Marg' }), road('w100004', 'secondary', [[0, 700], [800, 700]], { name: 'Ring Road', 'name:ne': 'चक्रपथ' })];
    const f = tileFacts(input({ features }));
    expect(f.roads.byClass).toEqual({ secondary: 800, residential: 800, footway: 600 });
    expect(f.roads.vehicleM).toBe(1600);
    expect(f.roads.named).toEqual([
      { cls: 'secondary', name: 'Ring Road', nameNe: 'चक्रपथ', lengthM: 800, ways: 1 },
      { cls: 'residential', name: 'Fixture Marg', lengthM: 800, ways: 2 },
    ]);
  });
});

describe('buildings', () => {
  it('counts by building tag and by amenity, and lists the named and the largest footprints', () => {
    const features = [...fixtureFeatures(), building('a200020', 600, 500, 20, 10, { amenity: 'school' }), building('a200021', 100, 600, 80, 50, { name: 'Fixture Ground' })];
    const f = tileFacts(input({ features }));
    expect(f.buildings.count).toBe(6);
    expect(f.buildings.byTag).toEqual({ yes: 5, school: 1 });
    expect(f.buildings.byAmenity).toEqual({ place_of_worship: 1, school: 1 });
    expect(f.buildings.named).toEqual([
      { id: 'a200021', name: 'Fixture Ground', areaM2: 4000, x: 140, z: 625 },
      { id: 'a200001', name: 'Fixture School', areaM2: 240, storeys: 3, x: 210, z: 416 },
    ]);
    expect(f.buildings.largest.slice(0, 2).map((b) => b.id)).toEqual(['a200021', 'a200001']);
    expect(f.buildings.grounds).toEqual([]);
    expect(formatFacts(f).join('\n')).not.toMatch(/probably the outline/);
  });
  it('lists a possible grounds outline for manual review only when it encloses distinct buildings', () => {
    const features = [...fixtureFeatures(), building('a200021', 185, 405, 80, 50, { amenity: 'school' })];
    const facts = tileFacts(input({ features }));
    expect(facts.buildings.grounds.map((b) => b.id)).toEqual(['a200021']);
    expect(facts.removals.map((r) => r.id)).not.toContain('a200021');
  });
  it('counts the footprints inside an aerodrome', () => {
    const features = [...fixtureFeatures(), area('a500001', 'landuse', 0, 0, 800, 200, { aeroway: 'aerodrome' }), building('a200010', 100, 50, 40, 30)];
    expect(tileFacts(input({ features })).buildings.inAerodrome).toEqual({ count: 1, ids: ['a200010'] });
    expect(tileFacts(input()).buildings.inAerodrome).toEqual({ count: 0, ids: [] });
  });
});

describe('terrain', () => {
  it('gives the lowest and the highest ground', () => {
    const height = flatHeight();
    height[0] = FIXTURE_GROUND_M - 12.4;
    height[100] = FIXTURE_GROUND_M + 30.6;
    expect(tileFacts(input({ height })).terrain).toEqual({ minM: 1307.6, maxM: 1350.6 });
    expect(tileFacts(input({ height: undefined })).terrain).toBeUndefined();
  });
});

describe('removal candidates', () => {
  it('does not propose a roof, although the check accepts its removal', () => {
    const features = [...fixtureFeatures(), building('a200005', 400, 395, 10, 10, { building: 'roof' })];
    expect(tileFacts(input({ features })).removals.map((r) => r.id)).toEqual(['a200004']);
  });
  it('does not list a footprint with a local name or a point of interest', () => {
    const features = [...fixtureFeatures(), building('a200005', 400, 395, 10, 10, { 'name:ne': 'पाटी' }), building('a200006', 500, 395, 10, 10, { poi: true })];
    expect(tileFacts(input({ features })).removals.map((r) => r.id)).toEqual(['a200004']);
  });
  it('retains the snapshot counts but never recommends a footprint a landmark already replaces', () => {
    const heroes = [{ slug: 'fixture', ring: [[490, 430], [510, 430], [510, 450], [490, 450]] as [number, number][] }];
    const facts = tileFacts(input({ heroes }));
    expect(facts.buildings.count).toBe(4);
    expect(facts.removals).toEqual([]);
  });
  it('lists a footprint under 6 m2 and a footprint that a vehicle road centreline crosses, with the rule each meets', () => {
    const features = [...fixtureFeatures(), building('a200005', 400, 395, 10, 10), building('a200006', 400, 295, 10, 10), building('a200007', 450, 402, 10, 10)];
    const f = tileFacts(input({ features }));
    expect(f.removals).toEqual([
      { id: 'a200004', areaM2: 4, x: 501, z: 441, rule: 'under 6 m2' },
      { id: 'a200005', areaM2: 100, x: 405, z: 400, rule: 'the centreline of residential w100001 crosses it for 10 m' },
    ]);
  });
  it('does not list a footprint over a covered road or a named building', () => {
    const covered = [...fixtureFeatures().filter((x) => x.id !== 'w100001'), road('w100001', 'residential', [[100, 400], [700, 400]], { covered: 'yes' }), building('a200005', 400, 395, 10, 10)];
    expect(tileFacts(input({ features: covered })).removals.map((r) => r.id)).toEqual(['a200004']);
    const named = [...fixtureFeatures(), building('a200005', 400, 395, 10, 10, { name: 'Gate House' })];
    expect(tileFacts(input({ features: named })).removals.map((r) => r.id)).toEqual(['a200004']);
  });
  it('suggests the same carriageway removals the check accepts and never a bridge or a named sliver', () => {
    const features = [
      ...fixtureFeatures(),
      building('a200005', 400, 400.4, 10, 10),
      building('a200006', 450, 395, 10, 10),
      building('a200007', 500, 350, 2, 2, { name: 'Kiosk' }),
      road('w100003', 'primary', [[455, 385], [455, 415]], { bridge: 'yes' }),
    ];
    const facts = tileFacts(input({ features }));
    expect(facts.removals.map((r) => r.id)).toEqual(['a200004', 'a200005']);
    expect(facts.removals[1]!.rule).toMatch(/26%.*residential w100001/);
    const buildings = Object.fromEntries(facts.removals.map(({ id }) => [id, { remove: true }]));
    const checked = checkTile(fixtureInput({ features, overridesText: JSON.stringify({ buildings }) }));
    expect(checked.findings.filter((f) => f.rule === 'overrides.remove').map((f) => f.level)).toEqual(['info', 'info']);
  });
});

describe('suggested spawns', () => {
  it('keeps the starts out of a building that stands across the tile edge', () => {
    // The tile to the west has a hall whose east end reaches 300 m into this tile, over the street and the footway.
    const neighbours = [{ id: 'x09_y10', features: [building('a400001', 780, 280, 320, 140)] }];
    const { taxi, ped } = tileFacts(input({ neighbours })).spawns;
    expect([...taxi, ...ped].length).toBeGreaterThan(0);
    expect([...taxi, ...ped].filter((p) => p.x < 300 && p.z > 280 && p.z < 420)).toEqual([]);
  });
  it('does not suggest spawns with a fictitious height when there is no build', () => {
    const f = tileFacts(input({ height: undefined }));
    expect(f.spawns).toEqual({ taxi: [], ped: [] });
  });
  it('gives 2-4 taxi starts and 6-10 walker starts that pass the prop rules of the check', () => {
    const f = tileFacts(input());
    expect(f.spawns.taxi.length).toBeGreaterThanOrEqual(2);
    expect(f.spawns.taxi.length).toBeLessThanOrEqual(4);
    expect(f.spawns.ped.length).toBeGreaterThanOrEqual(6);
    expect(f.spawns.ped.length).toBeLessThanOrEqual(10);
    const r = checkTile(fixtureInput({ propsText: JSON.stringify({ props: [...f.spawns.taxi, ...f.spawns.ped] }), notesText: FIXTURE_NOTES }));
    expect(r.findings.filter((x) => x.rule.startsWith('props.') && x.level !== 'info')).toEqual([]);
  });
  it('keeps the starts clear of walls on a street with houses on both sides', () => {
    const houses = Array.from({ length: 30 }, (_, k) => [building(`a3000${k}`, 100 + 20 * k, 403.2, 18, 10), building(`a3100${k}`, 100 + 20 * k, 386.8, 18, 10)]).flat();
    const features = [...fixtureFeatures(), ...houses];
    const f = tileFacts(input({ features }));
    const r = checkTile(fixtureInput({ features, propsText: JSON.stringify({ props: [...f.spawns.taxi, ...f.spawns.ped] }) }));
    expect(r.findings.filter((x) => ['props.footprint', 'props.wall', 'props.terrain', 'props.tile'].includes(x.rule))).toEqual([]);
  });
  it('puts a taxi start on the left of the direction of travel', () => {
    // The street runs east, so the left side is the north side: z under 400.
    const f = tileFacts(input());
    expect(f.spawns.taxi.every((p) => p.z < 400 && p.rotY > 1.5 && p.rotY < 1.6)).toBe(true);
  });
});

describe('formatFacts', () => {
  it('prints the summary a curator needs and the geocode note', () => {
    const text = formatFacts(tileFacts(input({ partitionName: 'Fixture Tole' }))).join('\n');
    expect(text).toMatch(/^facts x10_y10: zone suburb/);
    expect(text).toMatch(/centre 27\.\d+, 85\.\d+/);
    expect(text).toMatch(/roads: 600 m of vehicle road/);
    expect(text).toMatch(/residential 600 m "Fixture Marg"/);
    expect(text).toMatch(/buildings: 4/);
    expect(text).toMatch(/a200001 "Fixture School" 240 m2, 3 storeys/);
    expect(text).toMatch(/terrain: 1320 to 1320 m/);
    expect(text).toMatch(/remove\? a200004/);
    expect(text).toMatch(/taxi_spawn/);
    expect(text).toContain(GEOCODE_NOTE);
  });
});
