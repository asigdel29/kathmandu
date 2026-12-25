import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addMeshWalls } from './meshWalls.ts';
import { KinematicWalker, pushOutOfBox, WALKER, WalkWorld, type GroundFn } from './walker.ts';
import { shutIn } from './shutIn.ts';
import { WallBuilder } from './walls.ts';

const flat: GroundFn = () => 0;
const STEP = 1 / 60;

/** Walk `seconds` along (dx, dz) at `speed` m/s the way Character does: gravity, then one move per frame. */
function walk(w: KinematicWalker, dx: number, dz: number, seconds: number, speed = 2.2): { grounded: boolean } {
  let velY = 0;
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    velY = w.grounded && velY < 0 ? -0.5 : velY - 9.81 * STEP;
    w.move(dx * speed * STEP, velY * STEP, dz * speed * STEP);
  }
  return { grounded: w.grounded };
}
const settle = (w: KinematicWalker) => walk(w, 0, 0, 1);

describe('WallBuilder', () => {
  it('keeps upright triangles as segments and drops floors and roofs', () => {
    const b = new WallBuilder();
    // a wall along x at z = 5, 3 m high, as two triangles of one quad
    const p = [0, 0, 5, 4, 0, 5, 4, 3, 5, 0, 0, 5, 4, 3, 5, 0, 3, 5];
    b.triangle(p, 0); b.triangle(p, 9);
    expect(b.count).toBe(1); // the quad's two halves carry the same wall
    // a roof (normal up)
    b.triangle([0, 3, 0, 4, 3, 0, 0, 3, 4], 0);
    expect(b.count).toBe(1);
  });

  it('reads the walls of a box mesh in world space', () => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 6));
    box.position.set(10, 1.5, 20);
    box.updateMatrixWorld(true);
    const b = new WallBuilder();
    addMeshWalls(b, box);
    expect(b.count).toBe(4);
    const grid = b.grid();
    expect(grid.minX).toBeCloseTo(8); expect(grid.maxX).toBeCloseTo(12);
    expect(grid.minZ).toBeCloseTo(17); expect(grid.maxZ).toBeCloseTo(23);
  });

  it('pushes a circle out of a wall and ignores walls below its feet or above its head', () => {
    const b = new WallBuilder();
    b.segment(0, 0, 10, 0, 0, 3);
    const g = b.grid();
    const out = { x: 0, z: 0 };
    expect(g.push(5, 0.1, 0.4, 0.45, 1.8, out)).toBe(true);
    expect(out.z).toBeCloseTo(0.4, 5);
    expect(g.push(5, -0.1, 0.4, 0.45, 1.8, out)).toBe(true);
    expect(out.z).toBeCloseTo(-0.4, 5);
    expect(g.push(5, 0.1, 0.4, 3.5, 5, out)).toBe(false); // the wall ends below the body
    expect(g.push(5, 0.1, 0.4, -5, -1, out)).toBe(false); // and starts above it
    expect(g.clear(5, 0.1, 0.4, 0.45, 1.8)).toBe(false);
    expect(g.clear(5, 2, 0.4, 0.45, 1.8)).toBe(true);
  });
});

describe('KinematicWalker', () => {
  it('lands on the ground and stands still on it', () => {
    const w = new KinematicWalker(new WalkWorld(), flat);
    w.set(0, 3, 0);
    expect(settle(w).grounded).toBe(true);
    expect(w.y).toBeCloseTo(WALKER.centre, 5);
    const y = w.y;
    settle(w);
    expect(w.y).toBe(y);
  });

  it('covers the ground at the pace asked for', () => {
    const w = new KinematicWalker(new WalkWorld(), flat);
    w.set(0, WALKER.centre, 0); settle(w);
    walk(w, 1, 0, 2, 2.2);
    expect(w.x).toBeCloseTo(4.4, 1);
    expect(w.z).toBeCloseTo(0, 5);
  });

  it('is stopped by a wall and slides along it', () => {
    const world = new WalkWorld();
    const b = new WallBuilder(); b.segment(-20, 5, 20, 5, 0, 4); world.set('w', b.grid());
    const w = new KinematicWalker(world, flat);
    w.set(0, WALKER.centre, 0); settle(w);
    walk(w, 0, 1, 4, 5.5);
    expect(w.z).toBeCloseTo(5 - (WALKER.radius + WALKER.skin), 2);
    // diagonally into the wall: the part along it carries on
    w.set(0, WALKER.centre, 0); settle(w);
    walk(w, 0.7071, 0.7071, 3, 5.5);
    expect(w.z).toBeLessThan(5 - 0.39);
    expect(w.x).toBeGreaterThan(8);
  });

  it('does not slip through a thin wall at a run, even in a long frame', () => {
    const world = new WalkWorld();
    const b = new WallBuilder(); b.segment(-20, 5, 20, 5, 0, 4); world.set('w', b.grid());
    const w = new KinematicWalker(world, flat);
    w.set(0, WALKER.centre, 4); settle(w);
    for (let i = 0; i < 20; i++) w.move(0, -0.01, 1.5); // 1.5 m in one go, a hitch of a frame
    expect(w.z).toBeLessThan(5);
  });

  it('walks over a wall too low to matter and is stopped by one at knee height and above', () => {
    const world = new WalkWorld();
    const b = new WallBuilder(); b.segment(-20, 5, 20, 5, 0, 0.3); b.segment(-20, 10, 20, 10, 0, 0.9); world.set('w', b.grid());
    const w = new KinematicWalker(world, flat);
    w.set(0, WALKER.centre, 0); settle(w);
    walk(w, 0, 1, 8, 2.2);
    expect(w.z).toBeGreaterThan(5);
    expect(w.z).toBeLessThan(10 - 0.39);
  });

  it('climbs a slope of 40 degrees and is turned back by one of 70', () => {
    const slope = (deg: number): GroundFn => (_x, z) => Math.max(0, z) * Math.tan((deg * Math.PI) / 180);
    const gentle = new KinematicWalker(new WalkWorld(), slope(40));
    gentle.set(0, WALKER.centre, -3); settle(gentle);
    walk(gentle, 0, 1, 4, 2.2);
    expect(gentle.z).toBeGreaterThan(4);
    expect(gentle.y - WALKER.centre).toBeCloseTo(Math.max(0, gentle.z) * Math.tan((40 * Math.PI) / 180), 1);
    const sheer = new KinematicWalker(new WalkWorld(), slope(70));
    sheer.set(0, WALKER.centre, -3); settle(sheer);
    walk(sheer, 0, 1, 4, 2.2);
    expect(sheer.z).toBeLessThan(0.6);
  });

  it('climbs steps of 0.2 m and is stopped by a ledge of 1 m', () => {
    const stairs: GroundFn = (_x, z) => (z < 2 ? 0 : Math.min(2, Math.floor((z - 2) / 0.3) * 0.2 + 0.2));
    const w = new KinematicWalker(new WalkWorld(), stairs);
    w.set(0, WALKER.centre, 0); settle(w);
    walk(w, 0, 1, 4, 2.2);
    expect(w.y - WALKER.centre).toBeGreaterThan(1.2);
    const ledge: GroundFn = (_x, z) => (z < 2 ? 0 : 1);
    const v = new KinematicWalker(new WalkWorld(), ledge);
    v.set(0, WALKER.centre, 0); settle(v);
    walk(v, 0, 1, 4, 2.2);
    expect(v.z).toBeLessThan(2.1);
    expect(v.y).toBeCloseTo(WALKER.centre, 3);
  });

  it('walks down a drop of 0.3 m and falls from one of 3 m', () => {
    const edge = (drop: number): GroundFn => (_x, z) => (z < 2 ? 0 : -drop);
    const small = new KinematicWalker(new WalkWorld(), edge(0.3));
    small.set(0, WALKER.centre, 0); settle(small);
    let airborne = 0;
    let velY = 0;
    for (let i = 0; i < 240; i++) { velY = small.grounded && velY < 0 ? -0.5 : velY - 9.81 * STEP; small.move(0, velY * STEP, 2.2 * STEP); if (!small.grounded) airborne++; }
    expect(airborne).toBe(0); // snapped down, never in the air
    const big = new KinematicWalker(new WalkWorld(), edge(3));
    big.set(0, WALKER.centre, 0); settle(big);
    airborne = 0; velY = 0;
    for (let i = 0; i < 240; i++) { velY = big.grounded && velY < 0 ? -0.5 : velY - 9.81 * STEP; big.move(0, velY * STEP, 2.2 * STEP); if (!big.grounded) airborne++; }
    expect(airborne).toBeGreaterThan(10);
    expect(big.y - WALKER.centre).toBeCloseTo(-3, 2);
  });

  it('jumps and lands', () => {
    const w = new KinematicWalker(new WalkWorld(), flat);
    w.set(0, WALKER.centre, 0); settle(w);
    let velY = 5.5, top = 0, grounded = false;
    for (let i = 0; i < 90; i++) { w.move(0, velY * STEP, 0); velY -= 9.81 * STEP; top = Math.max(top, w.y - WALKER.centre); grounded = w.grounded; if (grounded) break; }
    expect(top).toBeGreaterThan(1.3);
    expect(top).toBeLessThan(1.7);
    expect(grounded).toBe(true);
  });

  it('holds still where no ground is loaded', () => {
    const w = new KinematicWalker(new WalkWorld(), (x) => (x < 5 ? 0 : undefined));
    w.set(0, WALKER.centre, 0); settle(w);
    walk(w, 1, 0, 6, 2.2);
    expect(w.x).toBeLessThan(5);
    expect(w.y).toBeCloseTo(WALKER.centre, 3);
  });

  it('is stopped by a parked vehicle', () => {
    const world = new WalkWorld();
    world.boxes = () => [{ x: 0, z: 6, yaw: 0, halfWidth: 0.9, halfLength: 2, top: 1.5 }];
    const w = new KinematicWalker(world, flat);
    w.set(0, WALKER.centre, 0); settle(w);
    walk(w, 0, 1, 5, 2.2);
    expect(w.z).toBeCloseTo(4 - (WALKER.radius + WALKER.skin), 1);
  });
});

describe('pushOutOfBox', () => {
  it('leaves a circle clear of the box alone and moves one that overlaps out to its radius', () => {
    const box = { x: 10, z: 10, yaw: 0, halfWidth: 1, halfLength: 2, top: 2 };
    const clear = { x: 13, z: 10 };
    expect(pushOutOfBox(clear, box, 0.4)).toBe(false);
    const p = { x: 11.2, z: 10 };
    expect(pushOutOfBox(p, box, 0.4)).toBe(true);
    expect(p.x).toBeCloseTo(11.4, 5);
  });

  it('follows the box when it is turned, and gets a centre inside out through the nearest face', () => {
    const box = { x: 0, z: 0, yaw: Math.PI / 2, halfWidth: 1, halfLength: 3, top: 2 }; // long side along +x
    const p = { x: 3.2, z: 0 };
    expect(pushOutOfBox(p, box, 0.4)).toBe(true);
    expect(p.x).toBeCloseTo(3.4, 5);
    const inside = { x: 0.2, z: 0.7 };
    expect(pushOutOfBox(inside, box, 0.4)).toBe(true);
    expect(Math.abs(inside.z)).toBeGreaterThan(1.3); // out through the long face, the near one
  });
});

describe('standing inside a building', () => {
  const house = () => {
    const b = new WallBuilder();
    b.ring([[0, 0], [10, 0], [10, 6], [0, 6]], 0, 8); // 10 x 6 m, 8 m high
    b.ring([[30, 0], [34, 0], [34, 4], [30, 4]], 0, 0.2); // a kerb-high plinth: not a building to the hero
    const world = new WalkWorld();
    world.set('house', b.grid());
    return world;
  };

  it('knows the inside of a closed outline from the outside, even where the outline crosses cells', () => {
    const b = new WallBuilder();
    b.ring([[0, 0], [40, 0], [40, 25], [0, 25]], 0, 8); // spans several 6 m cells
    const g = b.grid();
    expect(g.inside(20, 12, 0.45, 1.8)).toBe(true);
    expect(g.inside(1, 1, 0.45, 1.8)).toBe(true);
    expect(g.inside(-1, 12, 0.45, 1.8)).toBe(false);
    expect(g.inside(41, 12, 0.45, 1.8)).toBe(false);
    expect(g.inside(20, 26, 0.45, 1.8)).toBe(false);
    expect(g.inside(20, 12, 9, 10)).toBe(false); // over the roof
  });

  it('lets a body set down in a house walk out through its walls, and holds him at them once he is outside', () => {
    const world = house();
    const w = new KinematicWalker(world, flat);
    w.set(5, WALKER.centre, 3);
    expect(w.inBuilding).toBe(true);
    settle(w);
    walk(w, 0, -1, 4, 2.2); // out through the south wall
    expect(w.z).toBeLessThan(-3);
    expect(w.inBuilding).toBe(false);
    walk(w, 0, 1, 6, 2.2); // and back at it from outside: held
    expect(w.z).toBeLessThan(0);
    w.set(-4, WALKER.centre, 3);
    expect(w.inBuilding).toBe(false);
    w.set(32, WALKER.centre, 2); // the plinth is no wall
    expect(w.inBuilding).toBe(false);
  });
});

describe('shut in', () => {
  const world = (...rings: [number, number][][]) => {
    const b = new WallBuilder();
    for (const r of rings) b.ring(r, 0, 8);
    const w = new WalkWorld();
    w.set('t', b.grid());
    return searching(w);
  };
  /** The walk world as the game has it once the vehicles' chunk is in. */
  const searching = (w: WalkWorld) => {
    w.trapped = (x, z, feet, ground) => shutIn(w, x, z, feet, ground);
    return w;
  };
  const square = (r: number): [number, number][] => [[-r, -r], [r, -r], [r, r], [-r, r]];

  it('lets a body out of a closed gap that the outlines read as outside', () => {
    const w = new KinematicWalker(world(square(2), square(6)), flat); // two outlines round him: even, so "outside"
    w.set(0, WALKER.centre, 0);
    expect(w.inBuilding).toBe(true);
    settle(w);
    walk(w, 1, 0, 6, 2.2);
    expect(w.x).toBeGreaterThan(6);
    expect(w.inBuilding).toBe(false);
  });

  it('judges a walker set down before the search came in, and moves no one', () => {
    const g = world(square(2), square(6)); // shut in, but the outlines read it as outside
    g.trapped = WalkWorld.prototype.trapped;
    const w = new KinematicWalker(g, flat);
    w.set(0, WALKER.centre, 0);
    settle(w);
    expect(w.inBuilding).toBe(false);
    w.recheck(); // no search yet: nothing changes
    expect(w.inBuilding).toBe(false);
    searching(g);
    w.recheck();
    expect(w.inBuilding).toBe(true);
    expect([w.x, w.y, w.z, w.grounded]).toEqual([0, WALKER.centre, 0, true]);
  });

  it('holds a body on open ground at a wall, also when one far wall reads as a house round him', () => {
    const b = new WallBuilder();
    b.ring([[20, -5], [20, 5]], 0, 8);
    const g = new WalkWorld();
    g.set('t', b.grid());
    const w = new KinematicWalker(searching(g), flat);
    w.set(0, WALKER.centre, 0);
    expect(w.inBuilding).toBe(false);
  });

  it('has a way out of a court with a gap the body passes, and none with a narrower one', () => {
    const court = (gap: number) => {
      const b = new WallBuilder();
      for (const [p, q] of [[[-4, -4], [4, -4]], [[4, -4], [4, 4]], [[4, 4], [-4, 4]], [[-4, 4], [-4, gap / 2]], [[-4, -gap / 2], [-4, -4]]] as const) b.ring([[...p], [...q]], 0, 8);
      const w = new WalkWorld();
      w.set('t', b.grid());
      return w;
    };
    expect(shutIn(court(1.6), 0, 0, 0, flat)).toBe(false);
    expect(shutIn(court(0.5), 0, 0, 0, flat)).toBe(true);
  });
});

describe('a lane through a building', () => {
  it('drops the walls a street crosses and keeps the rest, and still knows the inside of the building', () => {
    const b = new WallBuilder();
    b.ring([[0, 0], [20, 0], [20, 10], [0, 10]], 0, 8);
    const full = b.grid();
    expect(full.count).toBe(4);
    // a lane from (-5, 5) to (25, 5) crosses the west and east walls
    const cut = full.without([-5, 5, 25, 5]);
    expect(cut.count).toBe(2);
    expect(cut.clear(0, 5, 0.4, 0.45, 1.8)).toBe(true); // the gap
    expect(cut.clear(10, 0, 0.4, 0.45, 1.8)).toBe(false); // the south wall stays
    expect(cut.inside(10, 5, 0.45, 1.8)).toBe(true); // the outline of the building is not forgotten
    expect(full.without([100, 100, 120, 100])).toBe(full); // a lane elsewhere changes nothing
  });

  it('lets the hero walk the lane from one side of the building to the other', () => {
    const b = new WallBuilder();
    b.ring([[0, 0], [20, 0], [20, 10], [0, 10]], 0, 8);
    const world = new WalkWorld();
    world.set('house', b.grid().without([-5, 5, 25, 5]));
    const w = new KinematicWalker(world, flat);
    w.set(-4, WALKER.centre, 5); settle(w);
    walk(w, 1, 0, 14, 2.2);
    expect(w.x).toBeGreaterThan(21);
    expect(w.z).toBeCloseTo(5, 3);
  });
});
