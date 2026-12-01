import { expect, it } from 'vitest';
import { Nav, PropsFile, TileMeta } from '@ktm/schema';
import { trustedMeta, trustedNav, trustedProps } from './trusted.ts';

const meta = {
  id: 'x14_y17', version: 1, kind: 'content', origin: { x: -6400, z: -800 }, baseY: 1300, zone: 'old-core',
  counts: { buildings: 3, roadSegments: 4, props: 5, navNodes: 2 }, triangles: { terrain: 1, buildings: 2, roads: 3, water: 0 },
  bytes: { 'terrain.glb': 10 }, inputsHash: 'a'.repeat(64), builtAt: '2026-11-26T07:10:00.000Z',
};
const nav = {
  nodes: [{ id: 'n_1_2', x: 1, y: 2, z: 3, border: false }, { id: 'n_3_4', x: 4, y: 5, z: 6, border: true }],
  edges: [{ from: 'n_1_2', to: 'n_3_4', lanes: 2, oneway: false, speed: 8, cls: 'residential', width: 5 }],
};

it('reads tile files exactly as the schema does, for data the pipeline wrote', () => {
  expect(trustedMeta(meta)).toEqual(TileMeta.parse(meta));
  expect(trustedNav(nav)).toEqual(Nav.parse(nav));
  const props = { props: [{ type: 'tree', x: 1, y: 2, z: 3, rotY: 0.5, scale: 1.2 }, { type: 'wires', x: 1, y: 2, z: 3, rotY: 0, scale: 0.9, pitch: 0.1 }] };
  expect(trustedProps(props)).toEqual(PropsFile.parse(props));
});

it('fills the two prop defaults the schema fills, and nothing else', () => {
  const props = { props: [{ type: 'sign', x: 1, y: 2, z: 3 }, { type: 'sign', x: 1, y: 2, z: 3, rotY: 1 }, { type: 'sign', x: 1, y: 2, z: 3, scale: 2 }] };
  expect(trustedProps(props)).toEqual(PropsFile.parse(props));
  expect(trustedProps(props).props[0]).toEqual({ type: 'sign', x: 1, y: 2, z: 3, rotY: 0, scale: 1 });
});

it('does not copy the file: nav arrives as parsed JSON and stays that object', () => {
  expect(trustedNav(nav)).toBe(nav);
});
