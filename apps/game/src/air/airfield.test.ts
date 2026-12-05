import { describe, expect, it } from 'vitest';
import { densify, lettersGeometry, polygonGeometry, quadsGeometry, ribbonGeometry, runwayMarkings, type Pt } from './airGeometry.ts';
import { airfieldCentre, foldFootprint, inAerodrome, pointInRing, ringArea, runwayEnds, simplifyRing, SNAP_RANGE_M, snapToAirfield, TIA } from './tia.ts';

const flat = () => 2;
const sloped = (x: number) => x * 0.01;

function bounds(g: { getAttribute(n: string): { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } }) {
  const p = g.getAttribute('position'); const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  for (let i = 0; i < p.count; i++) { b.x0 = Math.min(b.x0, p.getX(i)); b.x1 = Math.max(b.x1, p.getX(i)); b.y0 = Math.min(b.y0, p.getY(i)); b.y1 = Math.max(b.y1, p.getY(i)); b.z0 = Math.min(b.z0, p.getZ(i)); b.z1 = Math.max(b.z1, p.getZ(i)); }
  return b;
}

describe('the printed page geometry', () => {
  it('densify keeps every gap under the step and ignores repeated points', () => {
    const p = densify([[0, 0], [0, 0], [100, 0]], 12);
    expect(p.length).toBe(10);
    for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1])).toBeLessThanOrEqual(12.0001);
  });
  it('a ribbon is as wide as asked, lies on the terrain plus its lift, and faces up', () => {
    const g = ribbonGeometry([[0, 0], [100, 0]], 20, flat, 0.3, 10);
    const b = bounds(g);
    expect(b.z1 - b.z0).toBeCloseTo(20, 6); expect(b.x1 - b.x0).toBeCloseTo(100, 6);
    expect(b.y0).toBeCloseTo(2.3, 6); expect(b.y1).toBeCloseTo(2.3, 6);
    const idx = g.getIndex()!, pos = g.getAttribute('position');
    for (let t = 0; t < idx.count; t += 3) {
      const [a, bb, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      const ux = pos.getX(bb) - pos.getX(a), uz = pos.getZ(bb) - pos.getZ(a), vx = pos.getX(c) - pos.getX(a), vz = pos.getZ(c) - pos.getZ(a);
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
    }
  });
  it('a ribbon with a repeated point keeps its width everywhere', () => {
    const g = ribbonGeometry([[0, 0], [50, 0], [50, 0], [100, 30]], 10, flat, 0, 10);
    const pos = g.getAttribute('position');
    for (let i = 0; i + 1 < pos.count; i += 2) expect(Math.hypot(pos.getX(i) - pos.getX(i + 1), pos.getZ(i) - pos.getZ(i + 1))).toBeGreaterThan(9);
  });
  it('drapes on a slope: heights follow the height function', () => {
    const b = bounds(ribbonGeometry([[0, 0], [200, 0]], 4, sloped, 0.1, 10));
    expect(b.y0).toBeCloseTo(0.1, 6); expect(b.y1).toBeCloseTo(2.1, 6);
  });
  it('a polygon covers its area, in triangles no bigger than the step', () => {
    const ring: Pt[] = [[0, 0], [60, 0], [60, 40], [0, 40]];
    const g = polygonGeometry(ring, flat, 0.2, 12);
    const idx = g.getIndex()!, pos = g.getAttribute('position');
    let area = 0;
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      const ux = pos.getX(b) - pos.getX(a), uz = pos.getZ(b) - pos.getZ(a), vx = pos.getX(c) - pos.getX(a), vz = pos.getZ(c) - pos.getZ(a);
      area += (uz * vx - ux * vz) / 2;
      expect(Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz))).toBeLessThanOrEqual(12.0001);
    }
    expect(area).toBeCloseTo(2400, 3);
  });
  it('a long thin polygon costs what its area costs, not what its length does', () => {
    // the shape of an aerodrome's triangulation: slivers kilometres long and a few metres across
    const ring: Pt[] = [[0, 0], [3000, 0], [3000, 8], [0, 40]];
    const g = polygonGeometry(ring, flat, 0.2, 12);
    const idx = g.getIndex()!, pos = g.getAttribute('position');
    let area = 0;
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      area += (((pos.getZ(b) - pos.getZ(a)) * (pos.getX(c) - pos.getX(a))) - ((pos.getX(b) - pos.getX(a)) * (pos.getZ(c) - pos.getZ(a)))) / 2;
    }
    expect(area).toBeCloseTo(3000 * 24, 0); // (8 + 40) / 2 across, 3000 along
    expect(pos.count).toBeLessThan(20000);
    // corners are shared: far fewer vertices than three to a triangle
    expect(pos.count).toBeLessThan(idx.count / 2);
  });
  it('sheets are lit as flat sheets: every normal points straight up', () => {
    const n = ribbonGeometry([[0, 0], [100, 0]], 10, sloped, 0, 10).getAttribute('normal');
    for (let i = 0; i < n.count; i++) { expect(n.getX(i)).toBe(0); expect(n.getY(i)).toBe(1); expect(n.getZ(i)).toBe(0); }
  });
  it('quads and lettering are flat on the terrain', () => {
    const g = quadsGeometry([{ cx: 10, cz: 10, dx: 1, dz: 0, len: 30, wid: 1 }], flat, 0.4);
    const b = bounds(g);
    expect(b.x1 - b.x0).toBeCloseTo(30, 6); expect(b.z1 - b.z0).toBeCloseTo(1, 6); expect(b.y0).toBeCloseTo(2.4, 6);
    const l = lettersGeometry(0, 0, 0, -1, 10, 20, flat, 0.4); // travelling north: the image's up is -z
    const lb = bounds(l);
    expect(lb.z1 - lb.z0).toBeCloseTo(20, 6); expect(lb.x1 - lb.x0).toBeCloseTo(10, 6);
  });
  it('runway markings: threshold bars at both ends, centre dashes, aiming and zone bars', () => {
    const m = runwayMarkings({ a: [0, 0], b: [0, 3000], width: 45 });
    expect(m.bars.length).toBe(2 * (12 + 2 + 4));
    expect(m.centre.length).toBeGreaterThan(40);
    expect(m.edges.length).toBeGreaterThan(40);
    for (const q of [...m.centre, ...m.edges, ...m.bars]) { expect(q.cz).toBeGreaterThan(0); expect(q.cz).toBeLessThan(3000); expect(Math.abs(q.cx)).toBeLessThan(22.5); }
  });
});

describe('Tribhuvan International data', () => {
  it('has the runway 02/20 along heading 22 / 202, about 2.7 km between its OSM end points, 45 m wide', () => {
    expect(TIA.runway.ref).toBe('02/20'); expect(TIA.runway.width).toBe(45);
    const e = runwayEnds();
    expect(e.length).toBeGreaterThan(2600); expect(e.length).toBeLessThan(3100);
    expect(Math.abs(((e.headingDeg - 202.1 + 540) % 360) - 180)).toBeLessThan(1.5);
  });
  it('has taxiways, aprons, two terminals and the tower, with every ring inside the aerodrome fence', () => {
    expect(TIA.taxiways.length).toBeGreaterThan(20); expect(TIA.aprons.length).toBeGreaterThanOrEqual(5);
    expect(TIA.terminals.map((t) => t.name)).toEqual(expect.arrayContaining(['Domestic Terminal', 'International Terminal']));
    expect(TIA.towers.length).toBe(1);
    // some terminal corners sit on the fence line itself, so a point counts when it is inside or within a metre of it
    const nearFence = (p: Pt) => TIA.aerodrome.some((a, i) => {
      const b = TIA.aerodrome[(i + 1) % TIA.aerodrome.length]!, dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz) <= 1;
    });
    for (const t of TIA.terminals) for (const p of t.ring) expect(pointInRing(p, TIA.aerodrome) || nearFence(p), t.name).toBe(true);
  });
  it('the aerodrome centre is near the runway middle and its radius covers the fence', () => {
    const c = airfieldCentre(); const e = runwayEnds();
    expect(Math.hypot(c.x - (e.a[0] + e.b[0]) / 2, c.z - (e.a[1] + e.b[1]) / 2)).toBeLessThan(1);
    expect(c.radius).toBeGreaterThan(1400);
  });
  it('snaps an aircraft on the runway to its centre line, headed along it the way it was going', () => {
    const e = runwayEnds();
    const mid: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    const s = snapToAirfield(mid[0] + 9, mid[1] + 3, 30)!;
    expect(s).not.toBeNull();
    expect(Math.abs(((s.headingDeg - 22.1 + 540) % 360) - 180)).toBeLessThan(1.5);
    const back = snapToAirfield(mid[0] + 9, mid[1] + 3, 200)!;
    expect(Math.abs(((back.headingDeg - 202.1 + 540) % 360) - 180)).toBeLessThan(1.5);
    // the snapped point is on the line: moving it again changes nothing
    const again = snapToAirfield(s.x, s.z, s.headingDeg)!;
    expect(Math.hypot(again.x - s.x, again.z - s.z)).toBeLessThan(0.01);
  });
  it('inAerodrome is true on the runway middle and false in the old city', () => {
    const e = runwayEnds();
    expect(inAerodrome((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2)).toBe(true);
    expect(inAerodrome(-4000, 4000)).toBe(false);
  });
  it('leaves an aircraft far from every strip where it is', () => {
    expect(snapToAirfield(-4000, 4000, 0)).toBeNull();
    expect(SNAP_RANGE_M).toBe(30);
  });
  it('foldFootprint winds clockwise, starts at the longest edge, and keeps the corners few', () => {
    for (const t of TIA.terminals) {
      const f = foldFootprint(t.ring, 3, 12);
      expect(f.footprint.length).toBeLessThanOrEqual(12); expect(f.footprint.length).toBeGreaterThanOrEqual(4);
      expect(ringArea(f.footprint)).toBeLessThan(0);
      const lens = f.footprint.map((p, i) => Math.hypot(f.footprint[(i + 1) % f.footprint.length]![0] - p[0], f.footprint[(i + 1) % f.footprint.length]![1] - p[1]));
      expect(lens[0]).toBe(Math.max(...lens));
    }
    expect(simplifyRing(TIA.towers[0]!, 0.5).length).toBe(8);
  });
});
