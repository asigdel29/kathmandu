/**
 * Paper vehicles: each type is a construction of printed cards on the ground frame of vehicleLayout (metres, +Z
 * forward, +X the vehicle's left, origin on the ground under the footprint centre). A template is built once per
 * (type, variant) with the kit's prints and cloned per vehicle: clones share geometry and materials, so a traffic car
 * costs a few draw calls and no print.
 *
 * Tree (the names are how a clone finds its rig again; userData functions do not survive a clone):
 *   root
 *     tilt            body roll pivot at axle height (Z axis); rotation.z = roll
 *       body          the printed walls, floor, dash and bodywork, in the ground frame
 *       seatFrame     the vehicle's seat node (ground origin for cars, the rider's hip for the motorbike)
 *     wheel-pivot-i   at the hub: rotation.y = steer
 *       wheel-spin-i  rotation.x = roll
 *         (the wheel card, standing in the YZ plane)
 */
import * as THREE from 'three';
import { VehicleType, type VehicleTuning } from '@ktm/schema';
import { makeCard, type PaperTextures } from '../paper/lib/paperkit-3d.js';
import * as kit3d from '../paper/lib/paperkit-3d.js';
import { flattenCards, weldFlat } from '../paper/flatten.ts';
import { shrinkPrints } from '../paper/phonePrints.ts';
import { forgetGlow, registerGlow } from '../paper/glow.ts';
import { prints } from '../paper/prints/service.ts';
import { releasePrints } from '../paper/prints/replay.ts';
import { printInSlices } from '../paper/prints/slices.ts';
import { PALETTE } from '../paper/palette.ts';
import type { Paint, Print } from '../paper/kit.ts';
import { createPuppet, type PuppetKind, type Seat } from '../paper/puppet.ts';
import { vehicleLayout, type Box2, type HCard, type Prism, type VCard, type VehicleLayout } from './vehicleLayout.ts';
import { variantSpec, type VariantIndex, type VehicleSpec } from './vehicleSpec.ts';

/** The kit's prismFold (typed here: the kit's declarations do not list it). */
const prismFold = (kit3d as unknown as {
  prismFold(footprint: [number, number][], opts: Record<string, unknown>): THREE.Group;
}).prismFold;

/** Card thickness and cut-edge width, metres (1.5-3 % of the hero's height; the spec's edge line). */
const THICK = 0.03;
const EDGE = 0.04;
/** Print resolution, pixels per metre. */
const PX = 150;
const CONTACT = { amount: 0.12, height: 0.12, color: '#6b4524' };
const TYRE = '#4A3B30';
const LAMP_HEAD = '#F3E3B5';
const LAMP_GLOW = '#FFD27A';
const TAIL_GLOW = '#FF5A3C';
const TAIL_PRINT = '#B0533A';
const PLATE = '#EFE3C9';

type Pt = [number, number];
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export interface WheelRig {
  pivot: THREE.Object3D; spin: THREE.Object3D; steer: boolean;
  /** The physics wheel (ray) this disc follows. */
  ray: number;
  /** Angular speed relative to the physics wheel: tuning radius over this disc's radius (the tractor's small fronts spin faster). */
  spinScale: number;
  /** How far the disc's hub sits below the physics hub (tuning radius minus this disc's radius), so every disc touches the ground. */
  drop: number;
}
/** One vehicle instance: its own transforms, shared geometry and materials. */
export interface VehicleRig {
  root: THREE.Object3D;
  tilt: THREE.Object3D;
  seatFrame: THREE.Object3D;
  wheels: WheelRig[];
  spec: VehicleSpec;
}

const templates = new WeakMap<PaperTextures, Map<string, THREE.Group>>();
const drivers = new WeakMap<PaperTextures, Map<string, THREE.Group>>();

function cacheOf<T>(map: WeakMap<PaperTextures, Map<string, T>>, paper: PaperTextures): Map<string, T> {
  let m = map.get(paper);
  if (!m) { m = new Map(); map.set(paper, m); }
  return m;
}

/* ------------------------------------------------------------------------------------------------------------ */
/* the prints                                                                                                    */
/* ------------------------------------------------------------------------------------------------------------ */

const isBus = (t: VehicleType): boolean => t === 'bus' || t === 'localbus' || t === 'ebus';
const arch = (g: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number) => {
  const r = (x1 - x0) / 2;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0, y1 - r); g.arc((x0 + x1) / 2, y1 - r, r, Math.PI, 0, false); g.lineTo(x1, y0); g.closePath(); g.fill();
};

/** The Tata-style painted truck body: a bright border, three arched panels with a gilt dot, a scalloped valance and a mandala on the tail. */
function tataBed(spec: VehicleSpec, wall: number, P: Print): void {
  const b = P.box;
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const y = (f: number) => b.y0 + f * h;
  P.fill(spec.trim);
  P.layer(rect(b.x0 + 0.05, y(0.08), b.x1 - 0.05, y(0.92)), spec.body, { rim: 0.4, depth: 0.5 });          // the border
  P.layer(rect(b.x0 + 0.14, y(0.18), b.x1 - 0.14, y(0.82)), spec.trim, { rim: 0.3, depth: 0.4 });         // the panel field
  const side = wall === 1 || wall === 3;
  if (side) {
    const n = 3, gap = (w - 0.28) / n;
    for (let i = 0; i < n; i++) {
      const x0 = b.x0 + 0.14 + i * gap + gap * 0.1, x1 = b.x0 + 0.14 + (i + 1) * gap - gap * 0.1;
      P.layer((g) => arch(g, x0, x1, y(0.2), y(0.78)), i % 2 ? spec.body : spec.accent, { rim: 0.4, depth: 0.5 });
      P.layer((g) => arch(g, x0 + 0.08, x1 - 0.08, y(0.28), y(0.7)), PLATE, { rim: 0.3, depth: 0.4 });
      P.layer((g) => { g.beginPath(); g.arc((x0 + x1) / 2, y(0.52), 0.07, 0, Math.PI * 2); g.fill(); }, spec.gilt, { depth: 0.4 });
    }
  } else {
    const cx = (b.x0 + b.x1) / 2, cy = y(0.52);
    for (const [r, c] of [[0.34, spec.accent], [0.26, PLATE], [0.18, spec.body], [0.08, spec.gilt]] as const) {
      P.layer((g) => { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }, c, { rim: 0.3, depth: 0.4 });
    }
    // two dark mudflaps hanging below the tail, each with a gilt stud
    for (const fx of [0.22, 0.78]) {
      const x = b.x0 + fx * w;
      P.layer(rect(x - 0.1, b.y0, x + 0.1, y(0.28)), spec.ink, { depth: 0.4 });
      P.layer((g) => { g.beginPath(); g.arc(x, y(0.14), 0.03, 0, Math.PI * 2); g.fill(); }, spec.gilt);
    }
  }
  // the scalloped valance under the top edge in the accent
  const r = 0.06;
  P.layer((g) => { for (let x = b.x0 + r + 0.02; x < b.x1 - r; x += 2 * r + 0.02) { g.beginPath(); g.arc(x, y(0.92), r, 0, Math.PI, false); g.fill(); } }, spec.accent, { depth: 0.4 });
  P.felt(0.25);
}

/** Roof loads and the momo carrier: a printed steamer stack, a bundle of sacks tied with rope, the electric bus's battery cover, the tractor's exhaust. */
function loadWall(spec: VehicleSpec, p: Prism, wall: number, P: Print): boolean {
  const b = P.box;
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const y = (f: number) => b.y0 + f * h;
  if (p.name === 'momo') {
    P.fill(spec.tank);
    // three stacked bamboo baskets, slatted, with a row of pleated dumplings printed on the long sides
    for (let k = 0; k < 3; k++) {
      P.layer(rect(b.x0 + 0.02, y(0.04 + k * 0.32), b.x1 - 0.02, y(0.3 + k * 0.32)), k % 2 ? '#8F7259' : '#A68A6C', { rim: 0.3, depth: 0.5 });
      P.layer((g) => { for (let x = b.x0 + 0.06; x < b.x1 - 0.04; x += 0.09) g.fillRect(x, y(0.06 + k * 0.32), 0.012, h * 0.22); }, spec.ink, { depth: 0.3 });
    }
    P.layer(rect(b.x0, y(0.9), b.x1, b.y1), spec.accent, { rim: 0.3, depth: 0.5 });
    if (wall === 1 || wall === 3) P.layer((g) => { for (let i = 0; i < 3; i++) { const x = b.x0 + w * (0.2 + 0.3 * i); g.beginPath(); g.ellipse(x, y(0.62), 0.07, 0.05, 0, Math.PI, 0, false); g.fill(); } }, PLATE, { rim: 0.4, depth: 0.5 });
    P.felt(0.25);
    return true;
  }
  if (p.name === 'bundle') {
    P.fill('#A68A6C');
    for (let i = 0; i < 3; i++) P.layer((g) => { g.beginPath(); g.ellipse(b.x0 + w * (0.2 + 0.3 * i), y(0.5), w * 0.16, h * 0.42, 0, 0, Math.PI * 2); g.fill(); }, i % 2 ? PALETTE.kraft : PALETTE.rcc, { rim: 0.4, depth: 0.6 });
    P.layer(rect(b.x0, y(0.4), b.x1, y(0.5)), spec.accent, { depth: 0.4 });
    P.felt(0.25);
    return true;
  }
  if (p.name === 'pod') {
    P.fill(spec.trim);
    P.layer(rect(b.x0 + 0.05, y(0.15), b.x1 - 0.05, y(0.85)), spec.body, { rim: 0.4, depth: 0.5 });
    P.layer((g) => { for (let x = b.x0 + 0.3; x < b.x1 - 0.2; x += 0.5) g.fillRect(x, y(0.2), 0.05, h * 0.6); }, spec.trim, { depth: 0.3 });
    P.layer((g) => { for (let x = b.x0 + 0.1; x < b.x1 - 0.05; x += 0.2) { g.beginPath(); g.arc(x, y(0.5), 0.025, 0, Math.PI * 2); g.fill(); } }, spec.gilt, { depth: 0.3 });
    P.felt(0.25);
    return true;
  }
  if (p.name === 'exhaust') {
    P.fill(spec.ink);
    P.layer(rect(b.x0, y(0.55), b.x1, y(0.7)), spec.accent, { depth: 0.4 });
    P.felt(0.2);
    return true;
  }
  return false;
}

/** The livery of one wall of a prism: body, the band or stripe, the windows and the ornament along its top. */
function wallPaint(spec: VehicleSpec, p: Prism, wall: number): Paint {
  return (P: Print) => {
    const b = P.box;
    const w = b.x1 - b.x0, h = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2;
    const y = (f: number) => b.y0 + f * h;
    const side = wall === 1 || wall === 3, front = wall === 0, back = wall === 2;
    if (loadWall(spec, p, wall, P)) return;
    if (p.kind === 'bed' && spec.type === 'truck') { tataBed(spec, wall, P); return; }
    P.fill(p.kind === 'bed' ? spec.trim : spec.body);
    // a dark skirt under the walls and a dark top rim: the value steps that read a cream body against the ground
    if (p.kind !== 'bed') {
      P.layer(rect(b.x0, b.y0, b.x1, y(0.2)), spec.skirt, { rim: 0.2, depth: 0.5 });
      P.layer(rect(b.x0, y(0.94), b.x1, b.y1), spec.ink, { depth: 0.3 });
    }
    if (p.kind === 'bed') {
      // truck bed: panels of the second colour in a grid on brick or marigold
      P.layer((g) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) g.fillRect(b.x0 + 0.12 + i * (w - 0.12) / 3, y(0.12) + j * h * 0.42, (w - 0.12) / 3 - 0.14, h * 0.3); }, spec.trim, { depth: 0.6 });
    }
    if (side && p.kind !== 'bed') {
      if (spec.variant === 1 && !isBus(spec.type)) P.layer(rect(b.x0, b.y0, b.x1, y(0.25)), spec.trim, { rim: 0.4 });       // low band
      else if (isBus(spec.type)) P.layer(rect(b.x0, y(0.45), b.x1, y(0.8)), spec.trim, { rim: 0.4 });                       // window band
      else P.layer(rect(b.x0, y(0.42), b.x1, y(0.52)), spec.trim, { rim: 0.3 });                                            // mid stripe
    }
    if (side && isBus(spec.type) && p.kind === 'box') {
      // lit windows in the band: dark mullions, warm panes (P.glow)
      const n = spec.type === 'bus' ? 5 : 6, gap = w / n;
      for (let i = 0; i < n; i++) {
        const x = b.x0 + i * gap + gap * 0.14;
        P.layer(rect(x, y(0.5), x + gap * 0.72, y(0.75)), spec.ink, { depth: 0.4 });
        P.glow((g) => g.fillRect(x + 0.03, y(0.53), gap * 0.72 - 0.06, y(0.72) - y(0.53)));
      }
    }
    if (side && (p.kind === 'box' || p.kind === 'cabin')) {
      // closed cabin: two lit side panes (windows are printed panes, never holes)
      for (const f of [0.2, 0.6]) {
        const x = b.x0 + w * f;
        P.layer(rect(x, y(0.5), x + w * 0.22, y(0.78)), spec.ink, { depth: 0.4 });
        P.glow((g) => g.fillRect(x + 0.03, y(0.53), w * 0.22 - 0.06, y(0.75) - y(0.53)));
      }
    }
    if (front) P.layer(rect(b.x0, b.y0, b.x1, y(0.12)), spec.accent, { rim: 0.3 }); // bumper in the accent
    if (back && spec.type === 'taxi' && p.kind === 'cabin') {
      // the roof plate: a pale rectangle with the flag-blue strip and tiny abstract dashes (no legible text)
      const pw = w * 0.42, px0 = cx - pw / 2, py0 = y(0.22), py1 = y(0.5);
      P.layer(rect(px0, py0, px0 + pw, py1), PLATE, { rim: 0.3 });
      P.layer(rect(px0, py1 - 0.05, px0 + pw, py1), '#3F7DB3');
      P.layer((g) => { for (let i = 0; i < 4; i++) g.fillRect(px0 + 0.06 + i * pw / 4.4, py0 + 0.05 + (i % 2) * 0.05, pw / 6, 0.025); }, spec.ink, { depth: 0.3 });
    }
    if (spec.type === 'police' && (side || back)) P.layer(rect(b.x0, y(0.3), b.x1, y(0.4)), PALETTE.brick, { rim: 0.3 });   // the brick stripe
    if (spec.type === 'tractor' && front && p.kind === 'hood') P.layer((g) => { for (let i = 0; i < 5; i++) g.fillRect(b.x0 + 0.06 + i * (w - 0.1) / 5, y(0.3), (w - 0.1) / 5 - 0.03, h * 0.5); }, spec.ink, { depth: 0.4 });
    if (spec.type === 'truck' && p.kind === 'cab' && side) P.layer((g) => { g.beginPath(); g.moveTo(b.x0, y(0.3)); g.lineTo(b.x1, y(0.52)); g.lineTo(b.x1, y(0.64)); g.lineTo(b.x0, y(0.42)); g.closePath(); g.fill(); }, spec.trim, { rim: 0.4 });
    // the one ornament: a scalloped row hanging under the top edge, in the accent
    const r = 0.05;
    P.layer((g) => { for (let x = b.x0 + r; x < b.x1; x += 2 * r + 0.02) { g.beginPath(); g.arc(x, y(0.9), r, 0, Math.PI, false); g.fill(); } }, spec.accent, { depth: 0.4 });
    P.felt(0.25);
  };
}

function roofPaint(spec: VehicleSpec, p: Prism): Paint {
  return (P: Print) => {
    const b = P.box;
    const w = b.x1 - b.x0, d = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    P.fill(spec.roof);
    // an inset lid panel in the body colour, then ribs across it in the livery colour (one a half metre apart),
    // a row of gilt rivets along the rim, and a vent hatch on the long lids
    P.layer(rect(b.x0 + 0.08, b.y0 + 0.08, b.x1 - 0.08, b.y1 - 0.08), spec.body, { rim: 0.3, depth: 0.5 });
    const n = Math.max(2, Math.round(d / 0.55));
    P.layer((g) => { for (let i = 0; i < n; i++) { const y = b.y0 + 0.2 + ((i + 0.5) * (d - 0.4)) / n; g.fillRect(b.x0 + 0.18, y - 0.05, w - 0.36, 0.1); } }, spec.trim, { depth: 0.4 });
    P.layer((g) => { for (let x = b.x0 + 0.17; x < b.x1 - 0.1; x += 0.22) for (const y of [b.y0 + 0.125, b.y1 - 0.125]) { g.beginPath(); g.arc(x, y, 0.028, 0, Math.PI * 2); g.fill(); } }, spec.gilt, { depth: 0.4 });
    if (d > 1.0 && w > 0.9) P.layer(rect(cx - 0.24, cy - 0.2, cx + 0.24, cy + 0.2), spec.ink, { rim: 0.2, depth: 0.5 });
    if (d > 1.0 && w > 0.9) P.layer(rect(cx - 0.17, cy - 0.13, cx + 0.17, cy + 0.13), spec.accent, { depth: 0.3 });
    void p;
    P.felt(0.25);
  };
}

function floorPaint(spec: VehicleSpec): Paint {
  return (P: Print) => {
    const b = P.box;
    const w = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2;
    // timber boards laid lengthwise in two tones, and (in the cabs) a runner of the accent colour down the middle
    P.fill('#5A3A28');
    P.layer((g) => { const n = Math.max(3, Math.round(w / 0.16)); for (let i = 0; i < n; i += 2) g.fillRect(b.x0 + 0.03 + i * (w - 0.06) / n, b.y0 + 0.03, (w - 0.06) / n - 0.02, b.y1 - b.y0 - 0.06); }, '#8F7259', { depth: 0.4 });
    if (spec.type !== 'truck' && w > 0.6) P.layer(rect(cx - 0.15, b.y0 + 0.12, cx + 0.15, b.y1 - 0.12), spec.accent, { rim: 0.2, depth: 0.3 });
    P.felt(0.2);
  };
}

function dashPaint(spec: VehicleSpec): Paint {
  return (P: Print) => {
    const b = P.box;
    P.fill(spec.ink);
    P.layer(rect(b.x0 + 0.05, b.y1 - 0.12, b.x1 - 0.05, b.y1 - 0.06), spec.accent, { depth: 0.3 });
    P.layer((g) => { g.beginPath(); g.arc((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2 - 0.02, 0.08, 0, Math.PI * 2); g.fill(); }, '#EFE3C9', { depth: 0.4 });
    P.felt(0.2);
  };
}

function bikeProfilePaint(spec: VehicleSpec): Paint {
  return (P: Print) => {
    P.fill(spec.body);
    P.layer(rect(P.box.x0, P.box.y0 + 0.04, P.box.x1, P.box.y0 + 0.12), spec.accent, { depth: 0.4 });
    P.felt(0.2);
  };
}

function tyrePaint(spec: VehicleSpec, R: number): Paint {
  return (P: Print) => {
    const cx = (P.box.x0 + P.box.x1) / 2, cy = (P.box.y0 + P.box.y1) / 2;
    const circle = (g: CanvasRenderingContext2D, r: number) => { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); };
    P.fill(spec.ink);
    P.layer((g) => circle(g, R * 0.86), TYRE, { depth: 0.6 });
    P.layer((g) => circle(g, R * 0.62), '#EFE3C9', { depth: 0.6 });
    // five chunky spokes in the accent, their angle seeded
    const a0 = spec.jitter * Math.PI * 2 / 5;
    P.layer((g) => {
      for (let k = 0; k < 5; k++) {
        const a = a0 + k * Math.PI * 2 / 5, c = Math.cos(a), s = Math.sin(a), hw = R * 0.1;
        const r0 = R * 0.2, r1 = R * 0.6;
        g.beginPath();
        g.moveTo(cx + c * r0 - s * hw, cy + s * r0 + c * hw); g.lineTo(cx + c * r1 - s * hw, cy + s * r1 + c * hw);
        g.lineTo(cx + c * r1 + s * hw, cy + s * r1 - c * hw); g.lineTo(cx + c * r0 + s * hw, cy + s * r0 - c * hw);
        g.closePath(); g.fill();
      }
    }, spec.accent, { depth: 0.5 });
    P.layer((g) => circle(g, R * 0.22), spec.gilt, { depth: 0.5 });
    P.felt(0.2);
  };
}

/** The leg shield of a scooter: body colour, an accent band across the top and a lit headlight. */
function shieldPaint(spec: VehicleSpec): Paint {
  return (P: Print) => {
    const b = P.box;
    const w = b.x1 - b.x0, h = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2;
    P.fill(spec.body);
    P.layer(rect(b.x0, b.y1 - h * 0.14, b.x1, b.y1), spec.accent, { rim: 0.3 });
    P.layer(rect(b.x0 + w * 0.08, b.y0 + h * 0.08, b.x1 - w * 0.08, b.y0 + h * 0.3), spec.trim, { rim: 0.3, depth: 0.4 });
    P.layer((g) => { g.beginPath(); g.arc(cx, b.y1 - h * 0.34, w * 0.2, 0, Math.PI * 2); g.fill(); }, spec.ink, { rim: 0.2, depth: 0.5 });
    P.glow((g) => { g.beginPath(); g.arc(cx, b.y1 - h * 0.34, w * 0.14, 0, Math.PI * 2); g.fill(); });
    P.felt(0.2);
  };
}

/** A roof rack, a light bar or a floorboard print: a dark base with slats in the trim colour. */
function rackPaint(spec: VehicleSpec): Paint {
  return (P: Print) => {
    const b = P.box;
    const d = b.y1 - b.y0;
    P.fill(spec.ink);
    P.layer((g) => { for (let y = b.y0 + 0.04; y < b.y1 - 0.05; y += 0.12) g.fillRect(b.x0 + 0.02, y, b.x1 - b.x0 - 0.04, Math.min(0.07, d * 0.4)); }, spec.type === 'police' ? PALETTE.plaster : '#8F7259', { rim: 0.2, depth: 0.4 });
    P.felt(0.15);
  };
}

function hitchPaint(spec: VehicleSpec): Paint {
  return (P: Print) => {
    const b = P.box;
    P.fill(spec.ink);
    P.layer((g) => { for (let y = b.y0 + 0.08; y < b.y1; y += 0.2) { g.beginPath(); g.arc((b.x0 + b.x1) / 2, y, 0.02, 0, Math.PI * 2); g.fill(); } }, spec.gilt, { depth: 0.3 });
  };
}

function lampPaint(color: string): Paint {
  return (P: Print) => {
    const b = P.box;
    P.fill(color);
    P.glow((g) => g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0));
  };
}

/* ------------------------------------------------------------------------------------------------------------ */
/* building                                                                                                      */
/* ------------------------------------------------------------------------------------------------------------ */

/** A vertical card in the XY plane at z, its outline in absolute x, y. */
function verticalCard(pts: Pt[], z: number, paper: PaperTextures, paint: Paint, extra: Record<string, unknown> = {}): THREE.Group {
  const g = new THREE.Group();
  const m = makeCard(pts, { paint, paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 }, ...extra });
  m.position.z = z;
  g.add(m);
  return g;
}

/** A horizontal card at height y, its outline in absolute x (u) and z (v): the printed face is up after mirroring. */
function horizontalCard(pts: Pt[], y: number, paper: PaperTextures, paint: Paint): THREE.Group {
  const g = new THREE.Group();
  const m = makeCard(pts, { paint, paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 } });
  m.rotation.x = Math.PI / 2;
  g.add(m);
  g.position.y = y;
  return g;
}

/** A vertical card of the roster (a leg shield, a spare wheel, a beacon pane); its outline is a rectangle or the disc inside it. */
function standingCard(c: VCard, spec: VehicleSpec, paper: PaperTextures): THREE.Group {
  const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2, r = Math.min(c.x1 - c.x0, c.y1 - c.y0) / 2;
  const pts: Pt[] = c.round
    ? Array.from({ length: 28 }, (_, i) => [cx + Math.cos((i / 28) * Math.PI * 2) * r, cy + Math.sin((i / 28) * Math.PI * 2) * r] as Pt)
    : rect(c.x0, c.y0, c.x1, c.y1);
  const paint = c.paint === 'shield' ? shieldPaint(spec) : c.paint === 'spare' ? tyrePaint(spec, r) : lampPaint(c.color ?? '#3F7DB3');
  return verticalCard(pts, c.z, paper, paint, c.glow ? { glowColor: c.glow } : {});
}

function lyingCard(c: HCard, spec: VehicleSpec, paper: PaperTextures): THREE.Group {
  return horizontalCard(rect(c.x0, c.z0, c.x1, c.z1), c.y, paper, c.paint === 'floor' ? floorPaint(spec) : c.paint === 'hitch' ? hitchPaint(spec) : rackPaint(spec));
}

function buildBody(L: VehicleLayout, spec: VehicleSpec, paper: PaperTextures, body: THREE.Object3D): void {
  for (const p of L.prisms) {
    const w = p.x1 - p.x0, d = p.z1 - p.z0;
    const fp: Pt[] = [[w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2], [w / 2, -d / 2]];
    const walls = [0, 1, 2, 3].map((i) => wallPaint(spec, p, i));
    const g = prismFold(fp, {
      h: p.top - p.base, roof: p.roof, roofH: 0, paper, thickness: THICK, edgeWidth: EDGE,
      paints: { wall: walls, roof: roofPaint(spec, p) }, print: { pxPerUnit: PX }, center: true, seed: 11 + body.children.length * 7,
    });
    g.position.set((p.x0 + p.x1) / 2, p.base, (p.z0 + p.z1) / 2);
    body.add(g);
  }
  for (const f of L.floors) body.add(horizontalCard(rect(f.x0, f.z0, f.x1, f.z1), L.floorY, paper, floorPaint(spec)));
  if (L.dash) {
    const d = L.dash;
    body.add(verticalCard(rect(d.x0, d.y0, d.x1, d.y1), d.z, paper, dashPaint(spec)));
  }
  for (const c of L.vcards ?? []) body.add(standingCard(c, spec, paper));
  for (const c of L.hcards ?? []) body.add(lyingCard(c, spec, paper));
  if (L.bike) {
    const k = L.bike;
    // the frame profile is a card in the YZ plane: its outline is [z, y] mapped to (-u, v) under a 90 deg yaw
    const pf = makeCard(k.profile.pts.map(([z, y]) => [-z, y] as Pt), { paint: bikeProfilePaint(spec), paper, thickness: THICK, edgeWidth: EDGE, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 } });
    pf.rotation.y = Math.PI / 2;
    const pg = new THREE.Group(); pg.position.x = k.profile.x; pg.add(pf); body.add(pg);
    body.add(horizontalCard(rect(k.seat.x0, k.seat.z0, k.seat.x1, k.seat.z1), k.seat.y, paper, floorPaint(spec)));
    body.add(verticalCard(rect(k.bars.x0, k.bars.y0, k.bars.x1, k.bars.y1), k.bars.z, paper, dashPaint(spec)));
  }
}

/**
 * Lamps: a small printed pane stands just proud of the front (head) or back (tail) wall, so the wall keeps its own
 * print. Each pane is lit by its own glow colour (warm for the headlights, red for the tail lamps).
 */
function buildLamps(L: VehicleLayout, paper: PaperTextures, body: THREE.Object3D): void {
  const prisms = new Map(L.prisms.map((p) => [p.name, p]));
  const place = (lamps: VehicleLayout['head'], head: boolean) => {
    for (const l of lamps) {
      const p = prisms.get(l.prism);
      if (!p) continue;
      const cx = (p.x0 + p.x1) / 2;
      const z = head ? p.z1 + 0.05 : p.z0 - 0.05;
      const w = 0.2, h = 0.13;
      const card = verticalCard(rect(-w / 2, -h / 2, w / 2, h / 2), z, paper, lampPaint(head ? LAMP_HEAD : TAIL_PRINT), { glowColor: head ? LAMP_GLOW : TAIL_GLOW });
      card.position.set(cx + l.s, l.y, 0);
      body.add(card);
    }
  };
  place(L.head, true);
  place(L.tail, false);
}

/** The wheel card: a disc in the YZ plane of the wheel pivot, printed on both faces. */
function wheelCard(spec: VehicleSpec, paper: PaperTextures, R: number): THREE.Mesh {
  const n = 28;
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([Math.cos(a) * R, Math.sin(a) * R]); }
  const m = makeCard(pts, { paint: tyrePaint(spec, R), paper, thickness: 0.1, edgeWidth: 0.02, pxPerUnit: PX, back: 'mirror', contact: { amount: 0, height: 0 } });
  m.rotation.y = Math.PI / 2;
  return m;
}

/** Build one template (every part, the wheels at their pivots, the glow registered). */
function buildTemplate(type: VehicleType, variant: VariantIndex, paper: PaperTextures, t: VehicleTuning): THREE.Group {
  const spec = variantSpec(type, variant);
  const L = vehicleLayout(type, t);
  const R = L.wheelRadius;
  const root = new THREE.Group();
  root.name = `vehicle-${type}-${variant}`;
  const tilt = new THREE.Group();
  tilt.name = 'tilt'; tilt.position.y = R;
  root.add(tilt);
  const body = new THREE.Group();
  body.name = 'body'; body.position.y = -R;
  tilt.add(body);
  const seat = new THREE.Object3D();
  seat.name = 'seatFrame';
  seat.position.set(L.seatNode.x, L.seatNode.y - R, L.seatNode.z);
  tilt.add(seat);

  buildBody(L, spec, paper, body);
  buildLamps(L, paper, body);

  // one disc per radius (the tractor's front and trailer wheels are smaller than its rear ones), cloned per wheel
  const discs = new Map<number, THREE.Mesh>();
  L.wheels.forEach((w, i) => {
    const r = w.radius ?? R;
    let disc = discs.get(r);
    if (!disc) { disc = wheelCard(spec, paper, r); discs.set(r, disc); }
    const pivot = new THREE.Group(); pivot.name = `wheel-pivot-${i}`;
    pivot.position.set(w.x, r, w.z);
    pivot.userData.steer = w.steer; pivot.userData.ray = w.ray; pivot.userData.drop = R - r; pivot.userData.spinScale = R / r;
    const spin = new THREE.Group(); spin.name = `wheel-spin-${i}`;
    spin.add(disc.parent ? disc.clone() : disc);
    pivot.add(spin);
    root.add(pivot);
  });
  registerGlow(root);
  return root;
}

/** The cached template of a type and variant (built on first use, cloned for every vehicle). */
export function vehicleTemplate(type: VehicleType, variant: VariantIndex, paper: PaperTextures, t: VehicleTuning): THREE.Group {
  const m = cacheOf(templates, paper);
  const key = `${type}:${variant}`;
  let g = m.get(key);
  if (!g) { g = buildTemplate(type, variant, paper, t); m.set(key, g); }
  return g;
}

/**
 * Put a template's cards on one sheet (once): the body's cards become one mesh, each wheel's card draws once, and the
 * whole vehicle has one material. Done where a vehicle is made or prepared for the scene, not where its cards are
 * printed (the print worker builds a template only to record its prints).
 */
function flattenTemplate(template: THREE.Group, paper: PaperTextures): THREE.Group {
  const body = template.getObjectByName('body');
  const inBody = (o: THREE.Object3D | null): boolean => o !== null && (o === body || inBody(o.parent));
  forgetGlow(template);
  shrinkPrints(flattenCards(template, paper, { joinUnder: (card) => (body && inBody(card) ? body : null) }));
  registerGlow(template);
  return template;
}

/** The next task (a macrotask: a frame can come between two). */
const nextTask = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Build every type's two variants. Their printed cards cost 50-900 ms a vehicle the first time one is needed. With a print
 * worker they are all asked for at once (the workers draw them in parallel) and assembled here one per `pace`; without
 * one they are printed here one vehicle after another, a card per slice of the main thread (`pace` between slices).
 */
export async function prewarmVehicles(paper: PaperTextures, tunings: Record<string, VehicleTuning>, types: readonly VehicleType[] = VehicleType.options, pace: () => Promise<void> = nextTask): Promise<void> {
  const list = types.flatMap((type) => (tunings[type] ? ([0, 1] as const).map((variant) => [type, variant] as const) : []));
  if (prints.available) { await Promise.all(list.map(([type, variant]) => prepareVehicle(type, variant, paper, tunings[type]!, pace).then(pace))); return; }
  for (const [type, variant] of list) { await prepareVehicle(type, variant, paper, tunings[type]!, pace); await pace(); }
}

/** Whether the template of a type and variant is built (instantiating it then costs a clone, no printing). */
export function hasVehicleTemplate(type: VehicleType, variant: VariantIndex, paper: PaperTextures): boolean {
  return cacheOf(templates, paper).has(`${type}:${variant}`);
}

const preparing = new WeakMap<PaperTextures, Map<string, Promise<void>>>();

/** Every vehicle being prepared now (the cards the traffic and the parked vehicles asked for): resolves when they are built. */
export function vehiclesPreparing(paper: PaperTextures): Promise<void> {
  return Promise.all([...cacheOf(preparing, paper).values()]).then(() => undefined);
}

/**
 * Build a template, its cards printed by the print worker where there is one, else here a card per slice of the main
 * thread (`pace` between slices); asked for again while it is being prepared, the same preparation is returned.
 */
export function prepareVehicle(type: VehicleType, variant: VariantIndex, paper: PaperTextures, t: VehicleTuning, pace: () => Promise<void> = nextTask): Promise<void> {
  if (hasVehicleTemplate(type, variant, paper)) return Promise.resolve();
  const m = cacheOf(preparing, paper), key = `${type}:${variant}`;
  let p = m.get(key);
  if (!p) {
    p = (async () => {
      // the worker's record; else the cards printed here ahead of the build (a build made only to ask for them, and dropped)
      const records = await prints.prepare({ kind: 'vehicle', type, variant, tuning: t })
        ?? await printInSlices(() => { forgetGlow(buildTemplate(type, variant, paper, t)); }, pace);
      if (hasVehicleTemplate(type, variant, paper)) { releasePrints(records); return; }
      flattenTemplate(prints.replay(records, () => vehicleTemplate(type, variant, paper, t)).result, paper);
    })().finally(() => m.delete(key));
    m.set(key, p);
  }
  return p;
}

/** Both variants of a type, so a vehicle of it can be made at once. */
export function prepareVehicleType(type: VehicleType, paper: PaperTextures, t: VehicleTuning): Promise<unknown> {
  return Promise.all(([0, 1] as const).map((variant) => prepareVehicle(type, variant, paper, t)));
}

/** A new instance of a type's variant, with its rig found by name. */
export function instantiateVariant(type: VehicleType, variant: VariantIndex, paper: PaperTextures, t: VehicleTuning): VehicleRig {
  const root = flattenTemplate(vehicleTemplate(type, variant, paper, t), paper).clone(true);
  const tilt = root.getObjectByName('tilt')!;
  const seatFrame = root.getObjectByName('seatFrame')!;
  const wheels: WheelRig[] = [];
  for (let i = 0; ; i++) {
    const pivot = root.getObjectByName(`wheel-pivot-${i}`);
    if (!pivot) break;
    wheels.push({ pivot, spin: pivot.getObjectByName(`wheel-spin-${i}`)!, steer: pivot.userData.steer === true, ray: (pivot.userData.ray as number | undefined) ?? i, spinScale: (pivot.userData.spinScale as number | undefined) ?? 1, drop: (pivot.userData.drop as number | undefined) ?? 0 });
  }
  return { root, tilt, seatFrame, wheels, spec: variantSpec(type, variant) };
}

/** Roll the body about the axle line (radians; positive lifts the vehicle's left side). */
export function setRoll(rig: Pick<VehicleRig, 'tilt'>, roll: number): void {
  if (rig.tilt.rotation.z !== roll) rig.tilt.rotation.z = roll; // a write turns the angle into a quaternion again: a body that has not rolled is left alone
}

/** Turn the steered wheels to `steer` and every disc to `spin` (radians, times its own spin scale). A wheel already there is not written. */
export function setWheels(rig: Pick<VehicleRig, 'wheels'>, steer: number, spin: number): void {
  for (const w of rig.wheels) {
    const turn = w.steer ? steer : 0, roll = spin * w.spinScale;
    if (w.pivot.rotation.y !== turn) w.pivot.rotation.y = turn;
    if (w.spin.rotation.x !== roll) w.spin.rotation.x = roll;
  }
}

/** A seated driver (or rider) puppet, built once per kind and cloned: the bust for cars, the full figure on a bike. */
export function driverClone(kind: PuppetKind, seat: Seat, paper: PaperTextures, bust: boolean): THREE.Group {
  const m = cacheOf(drivers, paper);
  const key = `${kind}:${bust ? 'bust' : 'full'}:${seat}`;
  let g = m.get(key);
  if (!g) {
    const p = createPuppet(kind, paper, { bust, seed: 1 });
    p.setSeat(seat);
    // a seated driver holds one pose: its cards are one mesh
    weldFlat(p.group);
    g = p.group;
    m.set(key, g);
  }
  return g.clone(true);
}
