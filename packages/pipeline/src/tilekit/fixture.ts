// A small synthetic tile for the tile kit tests: one street, one footway, a few footprints, and files that pass every rule.
import { HEIGHTMAP_N } from '@ktm/geo';
import type { CheckInput } from './check.ts';
import type { TileFeature } from './features.ts';
import type { XZ } from './geometry.ts';

/** The id of the synthetic tile. */
export const FIXTURE_ID = 'x10_y10';
/** Ground height of the flat synthetic tile, metres above sea level. */
export const FIXTURE_GROUND_M = 1320;
/** The `y` of a prop that stands on the synthetic ground. */
export const FIXTURE_Y = FIXTURE_GROUND_M - 1300;

/** A rectangular building footprint with its north-west corner at (x, z). */
export function building(id: string, x: number, z: number, w: number, d: number, properties: Record<string, string | boolean> = {}): TileFeature {
  const ring: XZ[] = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]];
  return { id, kind: 'building', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { building: 'yes', poi: false, ...properties } };
}

/** A road centreline of the given `highway` class. */
export function road(id: string, highway: string, line: XZ[], properties: Record<string, string | boolean> = {}): TileFeature {
  return { id, kind: 'road', geometry: { type: 'LineString', coordinates: line }, properties: { highway, borderStart: false, borderEnd: false, ...properties } };
}

/** A point of interest. */
export function poi(id: string, x: number, z: number, properties: Record<string, string | boolean>): TileFeature {
  return { id, kind: 'poi', geometry: { type: 'Point', coordinates: [x, z] }, properties };
}

/** An area feature (`landuse`, `green` or `water`) with one rectangular polygon. */
export function area(id: string, kind: string, x: number, z: number, w: number, d: number, properties: Record<string, string | boolean>): TileFeature {
  const ring: XZ[] = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]];
  return { id, kind, geometry: { type: 'MultiPolygon', coordinates: [[ring]] }, properties };
}

/** A flat heightmap at `metres` above sea level. */
export function flatHeight(metres = FIXTURE_GROUND_M): Float32Array {
  return new Float32Array(HEIGHTMAP_N * HEIGHTMAP_N).fill(metres);
}

/** One line of a props file. */
export function prop(type: string, x: number, z: number, y = FIXTURE_Y): { type: string; x: number; y: number; z: number; rotY: number; scale: number } {
  return { type, x, y, z, rotY: 0, scale: 1 };
}

/** The features of the synthetic tile: a 600 m street, a 600 m footway and four footprints south of the street. */
export function fixtureFeatures(): TileFeature[] {
  return [
    road('w100001', 'residential', [[100, 400], [700, 400]], { name: 'Fixture Marg' }),
    road('w100002', 'footway', [[100, 300], [700, 300]]),
    building('a200001', 200, 410, 20, 12, { name: 'Fixture School', building: 'school', 'building:levels': '3' }),
    building('a200002', 240, 410, 10, 10),
    building('a200003', 300, 410, 10, 10),
    building('a200004', 500, 440, 2, 2),
    poi('n300001', 400, 350, { name: 'Fixture Mandir', amenity: 'place_of_worship', religion: 'hindu' }),
  ];
}

/** Props that pass every rule on the synthetic tile: two taxi starts, six walker starts, one shrine and one sign. */
export function fixtureProps(): ReturnType<typeof prop>[] {
  return [
    prop('taxi_spawn', 150, 398), prop('taxi_spawn', 600, 398),
    prop('ped_spawn', 150, 300), prop('ped_spawn', 250, 300), prop('ped_spawn', 350, 300),
    prop('ped_spawn', 450, 300), prop('ped_spawn', 550, 300), prop('ped_spawn', 650, 300),
    prop('shrine', 400, 350), prop('sign', 245, 409.5),
  ];
}

/** A tile.md that passes every rule on the synthetic tile. */
export const FIXTURE_NOTES = `# ${FIXTURE_ID} - Fixture Tole

- The tile has one street, Fixture Marg, and one footway.
- Fixture School, a440 in the plan, stands south of the street.
- A small shrine stands between the street and the footway.

## POIs

- a200001 - Fixture School - three storeys, at (210, 416)
- n300001 - Fixture Mandir - shrine north of the street

## Mission hooks

- Delivery: carry books from the footway (150, 300) to Fixture School (x 210, z 405).
- Taxi fare: drive from (150, 398) to (600, 398).
`;

/** A check input that passes every rule; a test changes one part of it. */
export function fixtureInput(change: Partial<CheckInput> = {}): CheckInput {
  return {
    id: FIXTURE_ID,
    overridesText: JSON.stringify({ zone: 'suburb', buildings: { a200001: { style: 'institutional', levels: 3 } } }),
    propsText: JSON.stringify({ props: fixtureProps() }),
    notesText: FIXTURE_NOTES,
    features: fixtureFeatures(),
    neighbours: [],
    height: flatHeight(),
    heightIsBuilt: true,
    defaultZone: 'suburb',
    ...change,
  };
}
