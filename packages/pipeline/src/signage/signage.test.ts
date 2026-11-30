import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { hash01 } from '@ktm/geo';
import { LabelsFile, ShopsFile, StopsFile, SHOP_KINDS } from '@ktm/schema';
import { fixtureInputs } from '../../test/fixture-tile.ts';
import { buildTile } from '../build/tile.ts';
import type { XZ } from '../build/props.ts';
import { BOARD_BOTTOM_M, BOARD_H_ONE_LINE_M, BOARD_H_TWO_LINES_M, BOARD_W_MAX_M, FRONTAGE_M, acceptFrontage, boardColour, boardSize, placeBoards, type FacadeBuilding, type ShopIn } from './boards.ts';
import { cutSignage } from './cut.ts';
import { anchorOf, isShopTags, placeRank, shopKind } from './extract.ts';
import { cleanName, namesOf } from './names.ts';
import { makeRefsAt, parseStopsOpl, routeNumber } from './opl.ts';
import { SegmentIndex, placeStops, roadLabelOf, thin } from './placement.ts';

// ---- names -------------------------------------------------------------------------------------------------------

it('keeps the Latin name and the Devanagari name apart, each from its own tag or from `name` by its script', () => {
  expect(namesOf({ name: 'Asan Bakery' })).toEqual({ name: 'Asan Bakery' });
  expect(namesOf({ name: 'असन बेकरी' })).toEqual({ nameNe: 'असन बेकरी' });
  expect(namesOf({ name: 'Asan Bakery', 'name:ne': 'असन बेकरी' })).toEqual({ name: 'Asan Bakery', nameNe: 'असन बेकरी' });
  expect(namesOf({ name: 'असन बेकरी', 'name:en': 'Asan Bakery' })).toEqual({ name: 'Asan Bakery', nameNe: 'असन बेकरी' });
  // `name:ne` that is not Devanagari is ignored, and `name:en` that has no Latin letters too
  expect(namesOf({ name: 'Thamel Cafe', 'name:ne': 'Thamel' })).toEqual({ name: 'Thamel Cafe' });
  expect(namesOf({ phone: '014334794' })).toEqual({});
});

it('cleans names: collapses whitespace, drops control characters, refuses digits-only and over-long notes', () => {
  expect(cleanName('  Rabi \n  Store\u200b ')).toBe('Rabi Store');
  expect(cleanName('9803489423')).toBeUndefined();
  expect(cleanName('x'.repeat(57))).toBeUndefined();
  expect(cleanName('x'.repeat(56))).toBe('x'.repeat(56));
  expect(cleanName(undefined)).toBeUndefined();
});

// ---- what is a shop ------------------------------------------------------------------------------------------------

it('takes shop=*, craft=* and the four amenities as shops, and sorts them into kinds', () => {
  expect(isShopTags({ shop: 'bakery' })).toBe(true);
  expect(isShopTags({ shop: 'no' })).toBe(false);
  expect(isShopTags({ amenity: 'pharmacy' })).toBe(true);
  expect(isShopTags({ amenity: 'bank' })).toBe(true);
  expect(isShopTags({ amenity: 'cafe' })).toBe(true);
  expect(isShopTags({ amenity: 'restaurant' })).toBe(true);
  expect(isShopTags({ amenity: 'school' })).toBe(false);
  expect(isShopTags({ craft: 'tailor' })).toBe(true);
  expect(shopKind({ shop: 'chemist' })).toBe('pharmacy');
  expect(shopKind({ amenity: 'restaurant' })).toBe('food');
  expect(shopKind({ shop: 'bakery' })).toBe('food');
  expect(shopKind({ amenity: 'bank' })).toBe('bank');
  expect(shopKind({ craft: 'handicraft', shop: 'yes' })).toBe('craft');
  expect(shopKind({ shop: 'clothes' })).toBe('general');
  for (const k of ['food', 'pharmacy', 'bank', 'craft', 'general']) expect(SHOP_KINDS).toContain(k);
});

it('ranks places for the tags and finds the middle of an area', () => {
  expect(placeRank('neighbourhood')).toBe('tole');
  expect(placeRank('suburb')).toBe('suburb');
  expect(placeRank('hamlet')).toBe('hamlet');
  expect(placeRank('farm')).toBeUndefined();
  expect(anchorOf({ type: 'Point', coordinates: [1, 2] })).toEqual([1, 2]);
  expect(anchorOf({ type: 'Polygon', coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]] })).toEqual([2, 2]);
  expect(anchorOf({ type: 'MultiPolygon', coordinates: [[[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]]] })).toEqual([1, 1]);
});

// ---- the frontage rule -----------------------------------------------------------------------------------------------

const facing = (x: number, z: number, nx = 0, nz = 1) => ({ x, z, nx, nz });

it('keeps one board per 6 m of frontage: no two kept boards that face the same way are closer than 6 m', () => {
  // twenty boards 1.5 m apart along one wall: every fourth survives (0, 6, 12, ...)
  const line = Array.from({ length: 20 }, (_, i) => facing(i * 1.5, 0));
  const kept = acceptFrontage(line);
  expect(kept.map((k) => k.x)).toEqual([0, 6, 12, 18, 24]);
  for (let a = 0; a < kept.length; a++) for (let b = a + 1; b < kept.length; b++) expect(Math.hypot(kept[a]!.x - kept[b]!.x, kept[a]!.z - kept[b]!.z)).toBeGreaterThanOrEqual(FRONTAGE_M);
});

it('lets boards round a corner or across a lane stand close: they are other frontages', () => {
  const kept = acceptFrontage([facing(0, 0, 0, 1), facing(1, 1, 1, 0), facing(2, 3, 0, -1)]);
  expect(kept).toHaveLength(3);
});

it('the frontage rule holds for random boards on random walls (seeded)', () => {
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cands = Array.from({ length: 400 }, () => { const a = Math.floor(rnd() * 4) * (Math.PI / 2); return facing(rnd() * 60, rnd() * 60, Math.cos(a), Math.sin(a)); });
  const kept = acceptFrontage(cands);
  expect(kept.length).toBeGreaterThan(10);
  for (let a = 0; a < kept.length; a++) for (let b = a + 1; b < kept.length; b++) {
    const A = kept[a]!, B = kept[b]!;
    if (A.nx * B.nx + A.nz * B.nz > 0.5) expect(Math.hypot(A.x - B.x, A.z - B.z)).toBeGreaterThanOrEqual(FRONTAGE_M);
  }
});

// ---- boards on facades ---------------------------------------------------------------------------------------------------

/** A 40 x 10 m building whose long south wall (z = 10, normal +z) looks at a road along z = 20. */
const row: FacadeBuilding = { id: 'row', ring: [[0, 0], [40, 0], [40, 10], [0, 10]] as XZ[], baseY: 7, height: 9 };
const road = (x: number, z: number): XZ | undefined => (z > 5 ? [x, 20] : undefined);
const shop = (id: string, x: number, over: Partial<ShopIn> = {}): ShopIn => ({ id, x, z: 11, kind: 'general', name: `Shop ${id}`, ...over });

it('hangs a board on the wall that looks at the road, flush, above the awning line, facing out', () => {
  const [b] = placeBoards([shop('n1', 20)], [row], road, hash01);
  expect(b).toBeDefined();
  expect(b!.z).toBeCloseTo(10.12, 2);        // flush with the wall
  expect(b!.x).toBeCloseTo(20, 1);           // at the shop's foot on the wall
  expect(b!.rotY).toBeCloseTo(0, 3);         // local +Z points out of the wall, toward the road
  expect(b!.y).toBe(7);                       // the ground at the building; the renderer adds BOARD_BOTTOM_M
  expect(BOARD_BOTTOM_M + b!.h).toBeLessThan(row.height);
  expect(BOARD_BOTTOM_M).toBeGreaterThan(2.98); // above the awning's mounting line
});

it('thins eight shops along 40 m of frontage to boards at least 6 m apart', () => {
  const shops = Array.from({ length: 8 }, (_, i) => shop(`n${i}`, 3 + i * 4.5));
  const boards = placeBoards(shops, [row], road, hash01);
  expect(boards.length).toBeGreaterThanOrEqual(4);
  expect(boards.length).toBeLessThan(8);
  const xs = boards.map((b) => b.x).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(FRONTAGE_M);
});

it('is deterministic whatever order the shops arrive in', () => {
  const shops = Array.from({ length: 8 }, (_, i) => shop(`n${i}`, 3 + i * 4.5, { kind: SHOP_KINDS[i % SHOP_KINDS.length]! }));
  const a = placeBoards(shops, [row], road, hash01), b = placeBoards([...shops].reverse(), [row], road, hash01);
  expect(b).toEqual(a);
});

it('keeps a board clear of the wall ends and shrinks it to a short wall', () => {
  const [near] = placeBoards([shop('n1', 0.2, { name: 'A Fairly Long Shop Name Here' })], [row], road, hash01);
  expect(near!.x - near!.w / 2).toBeGreaterThanOrEqual(0.25 - 1e-6);
  const stub: FacadeBuilding = { id: 'stub', ring: [[0, 0], [3.2, 0], [3.2, 6], [0, 6]] as XZ[], baseY: 0, height: 9 };
  const [small] = placeBoards([{ id: 's', x: 1.6, z: 7, kind: 'general', name: 'A Fairly Long Shop Name Here' }], [stub], road, hash01);
  expect(small!.w).toBeLessThanOrEqual(3.2 - 0.5 + 1e-6);
  expect(small!.w).toBeGreaterThanOrEqual(1.5);
});

it('skips what has no wall: unnamed shops, low buildings, walls that do not face a road, shops far from any building', () => {
  expect(placeBoards([shop('u', 20, { name: undefined })], [row], road, hash01)).toEqual([]);
  expect(placeBoards([shop('lo', 20)], [{ ...row, height: 3.6 }], road, hash01)).toEqual([]);
  expect(placeBoards([shop('far', 20, { z: 60 })], [row], road, hash01)).toEqual([]);
  // the road is on the other side: the only wall facing it is the north one, 40 m from this shop
  const north = (x: number, z: number): XZ | undefined => (z < 5 ? [x, -10] : undefined);
  expect(placeBoards([shop('back', 20, { z: 13 })], [row], north, hash01).filter((b) => b.z > 5)).toEqual([]);
});

it('prints both scripts on two lines (taller board) and one script on one line; width follows the longer line and stays inside the limits', () => {
  expect(boardSize('Bakery').h).toBe(BOARD_H_ONE_LINE_M);
  expect(boardSize('Bakery', 'बेकरी').h).toBe(BOARD_H_TWO_LINES_M);
  expect(boardSize('x'.repeat(50)).w).toBe(BOARD_W_MAX_M);
  expect(boardSize('A').w).toBeGreaterThanOrEqual(1.7);
  expect(boardSize('Asan Tole Newari Bakery').w).toBeGreaterThan(boardSize('Asan').w);
});

it('chooses one of five board colours, the same every time, and more than one colour in a street', () => {
  const colours = Array.from({ length: 60 }, (_, i) => boardColour('general', `n${i}`, hash01));
  expect(colours.every((c) => Number.isInteger(c) && c >= 0 && c < 5)).toBe(true);
  expect(new Set(colours).size).toBeGreaterThanOrEqual(4);
  expect(boardColour('bank', 'n7', hash01)).toBe(boardColour('bank', 'n7', hash01));
});

// ---- bus stops, places and roads --------------------------------------------------------------------------------------

it('reads route numbers and their stops from an OPL extract, and gives a stop the numbers of route members beside it', () => {
  const opl = [
    'n1 v1 dV c0 t i0 u x85.3000000 y27.7000000 Thighway=bus_stop,name=Ason',
    'n2 v1 dV c0 t i0 u x85.3000500 y27.7000000 Tpublic_transport=stop_position',
    'n3 v1 dV c0 t i0 u x85.3100000 y27.7000000 Thighway=bus_stop',
    'r9 v1 dV c0 t i0 u Tref=22,route=bus,type=route Mn2@stop,w5@,n8@platform',
    'r10 v1 dV c0 t i0 u Tref=RingRoad,route=bus,type=route Mn1@stop',
    'r11 v1 dV c0 t i0 u Tref=5,route=bus,type=route Mn1@',
  ].join('\n');
  const { nodes, routes } = parseStopsOpl(opl);
  expect(nodes.get(1)!.tags.name).toBe('Ason');
  expect(routes.map((r) => r.stops)).toEqual([[2, 8], [1], [1]]);
  const refsAt = makeRefsAt(routes, nodes);
  expect(refsAt(1, 85.3, 27.7)).toEqual(['5', '22']);  // its own route 5, and 22 through the stop position 4 m away; RingRoad is not a number
  expect(refsAt(3, 85.31, 27.7)).toEqual([]);          // nothing near
  expect(routeNumber('07')).toBe('07');
  expect(routeNumber('Nepal Yatayat')).toBeUndefined();
  expect(routeNumber('Bhaktapur')).toBeUndefined();
});

it('places a bus stop with its disc facing along the road, and drops stops far from roads or inside buildings', () => {
  const roads = new SegmentIndex([[0, 0, 100, 0]]);
  const stops = placeStops([
    { id: 'a', x: 50, z: 3, refs: ['22', '5'], name: 'Ason' },
    { id: 'b', x: 50, z: 60, refs: [] },
    { id: 'c', x: 20, z: 2, refs: [] },
  ], roads, () => 11, (x) => x === 20);
  expect(stops.map((s) => s.id)).toEqual(['a']);
  expect(stops[0]!.rotY).toBeCloseTo(Math.PI / 2, 3); // road runs +x: heading atan2(1, 0)
  expect(stops[0]!.y).toBe(11);
  expect(stops[0]!.refs).toEqual(['22', '5']);
});

it('names primary and secondary roads of a useful length and thins their centreline', () => {
  const pts: XZ[] = Array.from({ length: 41 }, (_, i) => [i * 5, 0] as XZ);
  const l = roadLabelOf('w1', 'primary', { name: 'Kantipath', 'name:ne': 'कान्तिपथ' }, pts)!;
  expect(l).toMatchObject({ cls: 'primary', name: 'Kantipath', nameNe: 'कान्तिपथ' });
  expect(l.pts.length).toBeLessThan(pts.length / 2);
  expect(l.pts[0]).toEqual([0, 0]); expect(l.pts.at(-1)).toEqual([200, 0]);
  expect(roadLabelOf('w2', 'residential', { name: 'Lane' }, pts)).toBeUndefined();
  expect(roadLabelOf('w3', 'primary', { name: 'Short' }, [[0, 0], [20, 0]])).toBeUndefined();
  expect(roadLabelOf('w4', 'secondary', {}, pts)).toBeUndefined();
  expect(thin(pts).at(-1)).toEqual([200, 0]);
});

// ---- cutting the extract and building a tile -------------------------------------------------------------------------------------

async function* feats(list: unknown[]): AsyncGenerator<never> { for (const f of list) yield f as never; }

it('cuts named shops, stops and places into the tile that holds them, sorted, counting the unnamed', async () => {
  const lonlat = [85.3123, 27.7154] as [number, number]; // Thamel, tile x15_y18
  const point = (id: string, properties: Record<string, string>) => ({ type: 'Feature', id, geometry: { type: 'Point', coordinates: lonlat }, properties });
  const { tiles, stats } = await cutSignage(feats([
    point('n20', { shop: 'clothes', name: 'Zed' }),
    point('n10', { amenity: 'pharmacy', name: 'Aarogya', 'name:ne': 'आरोग्य' }),
    point('n30', { shop: 'yes' }),
    point('n40', { highway: 'bus_stop', name: 'Thamel' }),
    point('n50', { place: 'neighbourhood', name: 'Thamel', 'name:ne': 'ठमेल' }),
    point('n51', { place: 'neighbourhood', name: 'Thamel', 'name:ne': 'ठमेल' }),
    point('n60', { place: 'farm', name: 'Not a tole' }),
  ]), () => ['22']);
  expect(stats).toEqual({ shops: 2, shopsUnnamed: 1, stops: 1, places: 2 });
  const t = tiles.get('x15_y18')!;
  expect(t.shops.map((s) => s.id)).toEqual(['n10', 'n20']);
  expect(t.shops[0]).toMatchObject({ kind: 'pharmacy', name: 'Aarogya', nameNe: 'आरोग्य' });
  expect(t.stops[0]).toMatchObject({ id: 'n40', refs: ['22'], name: 'Thamel' });
  expect(t.places).toHaveLength(1); // the point and the area of one place are one tag
  expect(t.shops[0]!.x).toBeGreaterThan(0); expect(t.shops[0]!.x).toBeLessThan(800);
});

it('builds shops.json, stops.json and labels.json into a tile, and the shop boards replace the blank signs beside them', async () => {
  const inp = fixtureInputs();
  const dir = `${inp.outRoot}/x14_y17`;
  const sigDir = `${inp.outRoot}/../signage`; mkdirSync(sigDir, { recursive: true });
  const ways = [
    { id: 'b1', kind: 'building', geometry: { type: 'Polygon', coordinates: [[[100, 100], [140, 100], [140, 115], [100, 115], [100, 100]]] }, properties: { building: 'yes', 'building:levels': '3', poi: false } },
    { id: 'r1', kind: 'road', geometry: { type: 'LineString', coordinates: [[40, 130], [200, 130]] }, properties: { highway: 'primary', name: 'Test Marg', 'name:ne': 'परीक्षा मार्ग', borderStart: false, borderEnd: false } },
  ];
  writeFileSync(`${inp.featuresDir}/x14_y17.geojsonl`, ways.map((w) => `${JSON.stringify(w)}\n`).join(''));
  const input = {
    shops: [
      { id: 'n1', x: 120, z: 114, kind: 'pharmacy', name: 'Aarogya Pharmacy', nameNe: 'आरोग्य फार्मेसी' },
      { id: 'n2', x: 122, z: 114, kind: 'general', name: 'Second Shop' },   // 2 m from n1: the frontage rule drops one of them
    ],
    stops: [{ id: 'n9', x: 150, z: 125, refs: ['22'], name: 'Ason' }],
    places: [{ id: 'n8', x: 300, z: 300, rank: 'tole', name: 'Asan', nameNe: 'असन' }],
  };
  writeFileSync(`${sigDir}/x14_y17.json`, JSON.stringify(input));
  const plain = await buildTile('x14_y17', { ...inp, outDir: `${inp.outRoot}/plain`, signageDir: `${sigDir}/none`, quiet: true });
  const res = await buildTile('x14_y17', { ...inp, outDir: dir, signageDir: sigDir, quiet: true });
  expect(res.meta.inputsHash).not.toBe(plain.meta.inputsHash);
  const shops = ShopsFile.parse(JSON.parse(readFileSync(`${dir}/shops.json`, 'utf8')));
  expect(shops.boards).toHaveLength(1);
  expect(shops.boards[0]).toMatchObject({ w: expect.any(Number), h: BOARD_H_TWO_LINES_M, kind: expect.any(String) });
  const stops = StopsFile.parse(JSON.parse(readFileSync(`${dir}/stops.json`, 'utf8')));
  expect(stops.stops).toMatchObject([{ id: 'n9', refs: ['22'] }]);
  const labels = LabelsFile.parse(JSON.parse(readFileSync(`${dir}/labels.json`, 'utf8')));
  expect(labels.places).toMatchObject([{ id: 'n8', name: 'Asan' }]);
  expect(labels.roads).toMatchObject([{ id: 'r1', name: 'Test Marg', nameNe: 'परीक्षा मार्ग', cls: 'primary' }]);
  expect(res.meta.counts).toMatchObject({ boards: 1, stops: 1 });
  expect(res.meta.bytes['shops.json']).toBeGreaterThan(0);
  // the plain build prints no shops or stops, only the road's name
  expect(() => readFileSync(`${plain.dir}/shops.json`)).toThrow();
  expect(() => readFileSync(`${plain.dir}/stops.json`)).toThrow();
  expect(LabelsFile.parse(JSON.parse(readFileSync(`${plain.dir}/labels.json`, 'utf8'))).roads).toHaveLength(1);
  // no blank sign stands where the board hangs
  const b = shops.boards[0]!;
  const propsOf = (d: string) => (JSON.parse(readFileSync(`${d}/props.json`, 'utf8')) as { props: { type: string; x: number; z: number }[] }).props;
  expect(propsOf(plain.dir).filter((p) => p.type === 'sign' && Math.hypot(p.x - b.x, p.z - b.z) < b.w / 2 + 1.1).length).toBeGreaterThan(0);
  expect(propsOf(dir).filter((p) => p.type === 'sign' && Math.hypot(p.x - b.x, p.z - b.z) < b.w / 2 + 1.1)).toEqual([]);
});
