/**
 * The paper construction of each vehicle type, in metres, as plain data (no three.js): the walls and cabins (prism
 * folds), the printed floor and dash cards, the motorbike's profile, tank, seat and bars, the wheel cards, and the
 * lamp positions. Origin on the ground under the footprint centre, +Z forward, +X the vehicle's left.
 *
 * Wall tops, dash positions and seats are checked by vehicleLayout.test.ts (a seated driver's head must clear the
 * walls, the dash must be at least 0.75 m ahead of the seat, and no two parts may cut into each other).
 */
import type { VehicleTuning, VehicleType } from '@ktm/schema';
import { wheelLayout } from './wheels.ts';

export interface Seat { x: number; y: number; z: number }
export interface Box2 { x0: number; x1: number; z0: number; z1: number }
/** A box standing on the ground-frame deck: four walls from `base` to `top` (a roof 'flat' closes it). */
export interface Prism extends Box2 {
  name: string;
  base: number; top: number;
  roof: 'none' | 'flat';
  kind: 'tub' | 'cabin' | 'box' | 'bed' | 'cab' | 'tank' | 'hood' | 'carrier';
}
/** A drawn wheel: `ray` is the physics wheel it follows; `radius` is its drawn radius where it differs from the tuning's wheelRadius. */
export interface VisualWheel { x: number; z: number; steer: boolean; ray: number; radius?: number }
/** A vertical printed card in the XY plane at z (a leg shield, a spare wheel, a beacon pane). `round` prints a disc inside the box. */
export interface VCard { name: string; paint: 'shield' | 'spare' | 'beacon'; x0: number; x1: number; y0: number; y1: number; z: number; round?: boolean; color?: string; glow?: string }
/** A horizontal printed card at height y (a floorboard, a roof rack, a trailer hitch). */
export interface HCard { name: string; paint: 'floor' | 'rack' | 'hitch'; x0: number; x1: number; z0: number; z1: number; y: number }
/** A lamp pane on a prism's front (head) or back (tail) wall: `s` = offset from the wall's centre line, `y` = height. */
export interface Lamp { prism: string; s: number; y: number }

export interface VehicleLayout {
  type: VehicleType;
  width: number; length: number; height: number; wheelRadius: number;
  /** Underside of the walls (m above the ground); the wheels show below it. */
  deck: number;
  /** The printed floor card: the seat point's height. */
  floorY: number;
  /** The point on the floor under the seated driver's hips (the same as seatOffset). */
  seat: Seat;
  /** Where the seat node sits: on the ground for cars, at the rider's hip for the motorbike. */
  seatNode: Seat;
  prisms: Prism[];
  /** Horizontal printed floor cards at floorY (XZ rectangles). */
  floors: Box2[];
  /** Dashboard card: a vertical card at z, from y0 to y1 across x0..x1. */
  dash?: { x0: number; x1: number; y0: number; y1: number; z: number };
  wheels: VisualWheel[];
  /** Extra standing and lying printed cards of the roster's bodies. */
  vcards?: VCard[];
  hcards?: HCard[];
  head: Lamp[];
  tail: Lamp[];
  /** Motorbike: the frame profile (a card in the YZ plane at x, points as [z, y]), the seat and the bars. */
  bike?: {
    profile: { x: number; pts: [number, number][] };
    seat: { x0: number; x1: number; z0: number; z1: number; y: number };
    bars: { x0: number; x1: number; y0: number; y1: number; z: number };
  };
}

/** Underside of car bodies, and the floor card lift above it (m). */
const CAR_DECK = 0.3;
const FLOOR_LIFT = 0.06;

/** Seat points (m), the ground-frame floor point under the hips. Kept in step with the layouts below. */
const SEATS: Record<VehicleType, Seat> = {
  taxi: { x: -0.3, y: CAR_DECK + FLOOR_LIFT, z: 0.3 },
  micro: { x: -0.4, y: CAR_DECK + FLOOR_LIFT, z: 0.85 },
  tempo: { x: -0.2, y: 0.26 + FLOOR_LIFT, z: 0.35 },
  bus: { x: -0.6, y: 0.6 + FLOOR_LIFT, z: 3.7 },
  truck: { x: -0.5, y: 0.7 + FLOOR_LIFT, z: 2.5 },
  // The motorbike seats the rider on its seat node: the seat point is the node's origin.
  motorbike: { x: 0, y: 0, z: 0 },
  scooter: { x: 0, y: 0, z: 0 },
  delivery: { x: 0, y: 0, z: 0 },
  rickshaw: { x: -0.1, y: 0.26 + FLOOR_LIFT, z: 0.25 },
  bolero: { x: -0.3, y: CAR_DECK + FLOOR_LIFT, z: 0.2 },
  police: { x: -0.3, y: CAR_DECK + FLOOR_LIFT, z: 0.2 },
  localbus: { x: -0.45, y: 0.55 + FLOOR_LIFT, z: 2.1 },
  ebus: { x: -0.6, y: 0.5 + FLOOR_LIFT, z: 3.2 },
  tractor: { x: -0.1, y: 0.5 + FLOOR_LIFT, z: 0.45 },
};

/** The point on the floor under the seated driver's hips, in the vehicle's ground frame (a copy). */
export function seatPoint(type: VehicleType): Seat {
  return { ...SEATS[type] };
}

/** The layout of one vehicle type with its tuning (wheel mounts come from the tuning's axles). */
export function vehicleLayout(type: VehicleType, t: VehicleTuning): VehicleLayout {
  const wheels = wheelLayout(type, t);
  const R = t.wheelRadius;
  const base = { type, width: t.width, length: t.length, height: t.height, wheelRadius: R };
  const visual = (list = wheels): VisualWheel[] => list.map((w, ray) => ({ x: w.x, z: w.z, steer: w.steer, ray, ...(w.radius ? { radius: w.radius } : {}) }));
  const lamps = (prism: string, s: number, y: number): Lamp[] => [{ prism, s, y }, { prism, s: -s, y }];

  switch (type) {
    case 'taxi':
      return {
        ...base, deck: CAR_DECK, floorY: SEATS.taxi.y, seat: seatPoint('taxi'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'tub', kind: 'tub', x0: -0.6, x1: 0.6, z0: -0.73, z1: 1.35, base: CAR_DECK, top: 0.98, roof: 'none' },
          { name: 'cabin', kind: 'cabin', x0: -0.6, x1: 0.6, z0: -2.0, z1: -0.77, base: CAR_DECK, top: 1.0, roof: 'flat' },
          // the closed bonnet ahead of the dashboard
          { name: 'hood', kind: 'hood', x0: -0.6, x1: 0.6, z0: 1.4, z1: 1.9, base: CAR_DECK, top: 0.8, roof: 'flat' },
        ],
        floors: [{ x0: -0.55, x1: 0.55, z0: -0.7, z1: 1.3 }],
        dash: { x0: -0.55, x1: 0.55, y0: SEATS.taxi.y + 0.05, y1: SEATS.taxi.y + 0.35, z: 1.3 },
        wheels: visual(), head: [{ prism: 'hood', s: 0.5, y: 0.5 }, { prism: 'hood', s: -0.5, y: 0.5 }],
        tail: [{ prism: 'cabin', s: 0.45, y: 0.6 }, { prism: 'cabin', s: -0.45, y: 0.6 }],
      };
    case 'micro':
      return {
        ...base, deck: CAR_DECK, floorY: SEATS.micro.y, seat: seatPoint('micro'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'tub', kind: 'tub', x0: -0.6, x1: 0.6, z0: 0.44, z1: 2.0, base: CAR_DECK, top: 0.98, roof: 'none' },
          { name: 'box', kind: 'box', x0: -0.6, x1: 0.6, z0: -2.3, z1: 0.4, base: CAR_DECK, top: 1.42, roof: 'flat' },
          { name: 'hood', kind: 'hood', x0: -0.6, x1: 0.6, z0: 2.05, z1: 2.3, base: CAR_DECK, top: 0.8, roof: 'flat' },
        ],
        floors: [{ x0: -0.55, x1: 0.55, z0: 0.5, z1: 1.95 }],
        dash: { x0: -0.55, x1: 0.55, y0: SEATS.micro.y + 0.05, y1: SEATS.micro.y + 0.35, z: 1.95 },
        wheels: visual(), head: [{ prism: 'hood', s: 0.5, y: 0.5 }, { prism: 'hood', s: -0.5, y: 0.5 }],
        tail: [{ prism: 'box', s: 0.45, y: 0.8 }, { prism: 'box', s: -0.45, y: 0.8 }],
      };
    case 'tempo': {
      const d = 0.26;
      return {
        ...base, deck: d, floorY: SEATS.tempo.y, seat: seatPoint('tempo'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'tub', kind: 'tub', x0: -0.42, x1: 0.42, z0: -0.3, z1: 1.6, base: d, top: 0.95, roof: 'none' },
          { name: 'box', kind: 'box', x0: -0.42, x1: 0.42, z0: -1.65, z1: -0.34, base: d, top: 1.3, roof: 'flat' },
        ],
        floors: [{ x0: -0.37, x1: 0.37, z0: -0.25, z1: 0.8 }],
        dash: { x0: -0.4, x1: 0.4, y0: SEATS.tempo.y + 0.05, y1: SEATS.tempo.y + 0.35, z: 1.53 },
        wheels: visual(), head: [{ prism: 'tub', s: 0.28, y: 0.5 }, { prism: 'tub', s: -0.28, y: 0.5 }],
        tail: [{ prism: 'box', s: 0.3, y: 0.75 }, { prism: 'box', s: -0.3, y: 0.75 }],
      };
    }
    case 'bus':
      return {
        ...base, deck: 0.6, floorY: SEATS.bus.y, seat: seatPoint('bus'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'box', kind: 'box', x0: -1.0, x1: 1.0, z0: -4.5, z1: 2.7, base: 0.6, top: 2.35, roof: 'flat' },
          { name: 'cab', kind: 'cab', x0: -1.0, x1: 1.0, z0: 2.76, z1: 4.9, base: 0.6, top: 1.5, roof: 'none' },
        ],
        floors: [{ x0: -0.92, x1: 0.92, z0: 2.8, z1: 4.85 }],
        dash: { x0: -0.9, x1: 0.9, y0: SEATS.bus.y + 0.05, y1: SEATS.bus.y + 0.45, z: 4.6 },
        wheels: visual(), head: [{ prism: 'cab', s: 0.8, y: 0.9 }, { prism: 'cab', s: -0.8, y: 0.9 }],
        tail: [{ prism: 'box', s: 0.8, y: 1.0 }, { prism: 'box', s: -0.8, y: 1.0 }],
      };
    case 'truck':
      return {
        ...base, deck: 0.7, floorY: SEATS.truck.y, seat: seatPoint('truck'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'bed', kind: 'bed', x0: -0.95, x1: 0.95, z0: -3.6, z1: 1.85, base: 0.7, top: 1.6, roof: 'none' },
          { name: 'cab', kind: 'cab', x0: -0.95, x1: 0.95, z0: 2.1, z1: 3.6, base: 0.7, top: 1.5, roof: 'none' },
        ],
        floors: [{ x0: -0.88, x1: 0.88, z0: -3.5, z1: 1.8 }, { x0: -0.88, x1: 0.88, z0: 2.15, z1: 3.55 }],
        dash: { x0: -0.85, x1: 0.85, y0: SEATS.truck.y + 0.05, y1: SEATS.truck.y + 0.4, z: 3.3 },
        wheels: visual(), head: [{ prism: 'cab', s: 0.7, y: 0.95 }, { prism: 'cab', s: -0.7, y: 0.95 }],
        tail: [{ prism: 'bed', s: 0.7, y: 1.1 }, { prism: 'bed', s: -0.7, y: 1.1 }],
      };
    case 'scooter':
    case 'delivery': {
      const delivery = type === 'delivery';
      const front = wheels[0]!.z, rear = wheels[2]!.z;
      // a step-through frame: one profile card, a leg shield ahead of the rider, a floorboard between the feet
      const pts: [number, number][] = [[-0.82, 0.3], [-0.15, 0.24], [0.4, 0.24], [0.62, 0.34], [0.6, 0.9], [0.52, 0.9], [0.45, 0.46], [0.02, 0.44], [-0.08, 0.7], [-0.82, 0.7]];
      return {
        ...base, deck: 0, floorY: 0.4, seat: seatPoint(type), seatNode: { x: 0, y: 0.38, z: delivery ? -0.12 : -0.25 },
        prisms: delivery ? [{ name: 'momo', kind: 'carrier', x0: -0.25, x1: 0.25, z0: -1.0, z1: -0.5, base: 0.75, top: 1.2, roof: 'flat' }] : [],
        floors: [],
        wheels: [{ x: 0, z: front, steer: true, ray: 0 }, { x: 0, z: rear, steer: false, ray: 2 }],
        head: [], tail: [],
        bike: {
          profile: { x: 0.2, pts },
          seat: { x0: -0.13, x1: 0.13, z0: delivery ? -0.45 : -0.8, z1: -0.1, y: 0.72 },
          bars: { x0: -0.2, x1: 0.2, y0: 0.9, y1: 1.08, z: 0.5 },
        },
        vcards: [{ name: 'shield', paint: 'shield', x0: -0.19, x1: 0.19, y0: 0.32, y1: 0.92, z: 0.43 }],
        hcards: [{ name: 'board', paint: 'floor', x0: -0.17, x1: 0.17, z0: -0.1, z1: 0.38, y: 0.24 }, ...(delivery ? [{ name: 'rack', paint: 'rack' as const, x0: -0.27, x1: 0.27, z0: -1.05, z1: -0.45, y: 0.7 }] : [])],
      };
    }
    case 'rickshaw':
      return {
        ...base, deck: 0.26, floorY: SEATS.rickshaw.y, seat: seatPoint('rickshaw'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'tub', kind: 'tub', x0: -0.3, x1: 0.3, z0: -0.05, z1: 1.12, base: 0.26, top: 0.95, roof: 'none' },
          // the passenger cabin under its hood: a closed box behind the driver
          { name: 'cabin', kind: 'cabin', x0: -0.36, x1: 0.36, z0: -1.3, z1: -0.1, base: 0.26, top: 1.45, roof: 'flat' },
        ],
        floors: [{ x0: -0.25, x1: 0.25, z0: 0.0, z1: 0.8 }],
        dash: { x0: -0.28, x1: 0.28, y0: SEATS.rickshaw.y + 0.05, y1: SEATS.rickshaw.y + 0.35, z: 1.05 },
        wheels: visual(), head: lamps('tub', 0.18, 0.5), tail: lamps('cabin', 0.2, 0.8),
      };
    case 'bolero':
    case 'police': {
      const police = type === 'police';
      return {
        ...base, deck: CAR_DECK, floorY: SEATS[type].y, seat: seatPoint(type), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'tub', kind: 'tub', x0: -0.62, x1: 0.62, z0: -0.4, z1: 1.05, base: CAR_DECK, top: 1.0, roof: 'none' },
          { name: 'cabin', kind: 'cabin', x0: -0.62, x1: 0.62, z0: -1.9, z1: -0.45, base: CAR_DECK, top: 1.5, roof: 'flat' },
          { name: 'hood', kind: 'hood', x0: -0.62, x1: 0.62, z0: 1.1, z1: 1.9, base: CAR_DECK, top: 0.95, roof: 'flat' },
        ],
        floors: [{ x0: -0.57, x1: 0.57, z0: -0.35, z1: 1.0 }],
        dash: { x0: -0.57, x1: 0.57, y0: SEATS[type].y + 0.05, y1: SEATS[type].y + 0.35, z: 1.0 },
        wheels: visual(), head: lamps('hood', 0.5, 0.6), tail: lamps('cabin', 0.45, 0.7),
        vcards: [
          { name: 'spare', paint: 'spare', x0: -0.3, x1: 0.3, y0: 0.5, y1: 1.1, z: -1.97, round: true },
          ...(police ? [
            { name: 'beacon-blue', paint: 'beacon' as const, x0: -0.3, x1: -0.04, y0: 1.56, y1: 1.7, z: -1.0, color: '#3F7DB3', glow: '#6FA8FF' },
            { name: 'beacon-red', paint: 'beacon' as const, x0: 0.04, x1: 0.3, y0: 1.56, y1: 1.7, z: -1.0, color: '#B0533A', glow: '#FF5A3C' },
          ] : []),
        ],
        hcards: [{ name: police ? 'lightbar' : 'rack', paint: 'rack', x0: police ? -0.32 : -0.5, x1: police ? 0.32 : 0.5, z0: police ? -1.1 : -1.7, z1: police ? -0.9 : -0.6, y: 1.54 }],
      };
    }
    case 'localbus':
      return {
        ...base, deck: 0.55, floorY: SEATS.localbus.y, seat: seatPoint('localbus'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'box', kind: 'box', x0: -0.82, x1: 0.82, z0: -3.25, z1: 1.75, base: 0.55, top: 2.2, roof: 'flat' },
          { name: 'bundle', kind: 'carrier', x0: -0.5, x1: 0.5, z0: -2.6, z1: -0.8, base: 2.22, top: 2.5, roof: 'flat' },
          { name: 'cab', kind: 'cab', x0: -0.82, x1: 0.82, z0: 1.8, z1: 3.2, base: 0.55, top: 1.5, roof: 'none' },
        ],
        floors: [{ x0: -0.76, x1: 0.76, z0: 1.85, z1: 3.15 }],
        dash: { x0: -0.75, x1: 0.75, y0: SEATS.localbus.y + 0.05, y1: SEATS.localbus.y + 0.45, z: 2.95 },
        wheels: visual(), head: lamps('cab', 0.65, 0.9), tail: lamps('box', 0.65, 0.9),
      };
    case 'ebus':
      return {
        ...base, deck: 0.5, floorY: SEATS.ebus.y, seat: seatPoint('ebus'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'box', kind: 'box', x0: -1.0, x1: 1.0, z0: -4.1, z1: 2.3, base: 0.5, top: 2.5, roof: 'flat' },
          { name: 'pod', kind: 'carrier', x0: -0.7, x1: 0.7, z0: -3.2, z1: 0.4, base: 2.52, top: 2.78, roof: 'flat' },
          { name: 'cab', kind: 'cab', x0: -1.0, x1: 1.0, z0: 2.36, z1: 4.4, base: 0.5, top: 1.45, roof: 'none' },
        ],
        floors: [{ x0: -0.92, x1: 0.92, z0: 2.4, z1: 4.35 }],
        dash: { x0: -0.9, x1: 0.9, y0: SEATS.ebus.y + 0.05, y1: SEATS.ebus.y + 0.45, z: 4.1 },
        wheels: visual(), head: lamps('cab', 0.8, 0.85), tail: lamps('box', 0.8, 1.0),
      };
    case 'tractor':
      return {
        ...base, deck: 0.5, floorY: SEATS.tractor.y, seat: seatPoint('tractor'), seatNode: { x: 0, y: 0, z: 0 },
        prisms: [
          { name: 'tub', kind: 'tub', x0: -0.5, x1: 0.5, z0: 0.15, z1: 1.35, base: 0.5, top: 1.15, roof: 'none' },
          { name: 'hood', kind: 'hood', x0: -0.45, x1: 0.45, z0: 1.4, z1: 2.95, base: 0.5, top: 1.25, roof: 'flat' },
          { name: 'exhaust', kind: 'hood', x0: -0.07, x1: 0.07, z0: 1.95, z1: 2.09, base: 1.27, top: 1.95, roof: 'flat' },
          { name: 'trailer', kind: 'bed', x0: -0.7, x1: 0.7, z0: -3.15, z1: -0.15, base: 0.6, top: 1.35, roof: 'none' },
        ],
        floors: [{ x0: -0.45, x1: 0.45, z0: 0.2, z1: 1.3 }],
        dash: { x0: -0.45, x1: 0.45, y0: SEATS.tractor.y + 0.05, y1: SEATS.tractor.y + 0.35, z: 1.3 },
        wheels: visual(),
        head: lamps('hood', 0.3, 0.8), tail: lamps('trailer', 0.5, 1.0),
        hcards: [{ name: 'hitch', paint: 'hitch', x0: -0.06, x1: 0.06, z0: -0.5, z1: 0.5, y: 0.42 }],
      };
    case 'motorbike': {
      const front = wheels[0]!.z, rear = wheels[2]!.z;
      return {
        ...base, deck: 0, floorY: 0.5, seat: seatPoint('motorbike'), seatNode: { x: 0, y: 0.52, z: -0.3 },
        prisms: [{ name: 'tank', kind: 'tank', x0: -0.14, x1: 0.14, z0: -0.1, z1: 0.25, base: 0.5, top: 0.8, roof: 'flat' }],
        floors: [],
        wheels: [{ x: 0, z: front, steer: true, ray: 0 }, { x: 0, z: rear, steer: false, ray: 2 }],
        head: [], tail: [],
        bike: {
          profile: { x: 0.2, pts: [[-0.7, 0.32], [-0.1, 0.36], [0.55, 0.5], [0.5, 0.8], [-0.7, 0.8]] },
          seat: { x0: -0.12, x1: 0.12, z0: -0.5, z1: -0.12, y: 0.86 },
          bars: { x0: -0.16, x1: 0.16, y0: 0.7, y1: 0.95, z: 0.45 },
        },
      };
    }
  }
}
