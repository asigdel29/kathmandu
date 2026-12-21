/**
 * The prints of the landmark kits: every wall, roof, dome and ring is a small layered paper collage (base sheet, then cut
 * layers back to front, each with its lip and short shadow, one ornament, one accent against its base), designed for
 * this valley: Newari brick and carved timber, kraft tiles, matte printed gold, lime-washed domes, stone courses.
 * Sizes are in metres on the card. Nothing here draws a subject outside the Kathmandu Valley's temples.
 */
import { PALETTE } from '../palette.ts';
import { mix, shade } from '../lib/paperkit-2d.js';
import type { G, Paint, Print } from './types.ts';

export const INK = {
  brick: PALETTE.brick, brickDeep: PALETTE.brickDeep, brickLit: '#C46848', timber: PALETTE.timber, timberLit: '#7A5238', plaster: PALETTE.plaster,
  gilt: PALETTE.gilt, giltLit: '#E2C16A', giltDark: '#9C7A32', roofTile: '#9A5238', roofDark: '#6E3A2A', roofLit: '#B4684A',
  stone: '#D3C6A8', stoneDark: '#B2A383', stoneLit: '#E6DBC2', moss: PALETTE.moss, ink: PALETTE.ink, cut: PALETTE.cutEdge,
  wash: '#F0E7D2', wash2: '#E3D7BD', saffron: '#D9822B', red: '#A8402E', paving: '#CDBB98', pavingDark: '#8F7D62', herring: '#A8765A',
} as const;

/** Print resolution (px per metre) for a card of w x h metres: sharp enough for the macro view, never past the kit's cap. */
export const ppu = (w: number, h: number, want = 56): number => Math.max(12, Math.min(want, 2048 / Math.max(w, h)));

const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const disc = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
const poly = (g: G, pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const jitter = (P: Print, v: number, k = 0.15) => v * (1 + (P.r() - 0.5) * 2 * k);

/** Brick courses laid as one layer on a base: staggered chunky bricks a step darker, a share left out so the sheet shows. */
export function brickCourses(P: Print, x0: number, y0: number, x1: number, y1: number, { course = 0.34, brickW = 0.62, color = '#9A4632', keep = 0.6 } = {}): void {
  P.layer((g) => {
    let row = 0;
    for (let y = y0; y < y1 - course * 0.3; y += course, row++) {
      const off = row % 2 ? brickW * 0.5 : 0;
      for (let x = x0 - off; x < x1; x += brickW) if (P.r() < keep) g.fillRect(Math.max(x0, x + 0.03), y + 0.025, Math.min(brickW - 0.06, x1 - x), course - 0.05);
    }
  }, color, { depth: 0.45, shadow: 0.55, lip: 0.7 });
}

/** The carved window motif of a Newari facade: a timber frame, a lattice of small squares, a lintel studded with gilt, a sill. Origin at the window's bottom centre. */
export function carvedWindow(P: Print, cx: number, y0: number, w: number, h: number, accent: string): void {
  const x0 = cx - w / 2;
  P.layer(rect(x0 - w * 0.1, y0 - h * 0.06, x0 + w * 1.1, y0 + h * 1.06), INK.timber, { rim: 0.5, depth: 0.5 });
  P.layer(rect(x0, y0, x0 + w, y0 + h), INK.cut, { depth: 0.4 });
  const nx = Math.max(3, Math.round(w / 0.28)), ny = Math.max(3, Math.round(h / 0.28));
  P.layer((g) => {
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) g.fillRect(x0 + (i + 0.12) * w / nx, y0 + (j + 0.12) * h / ny, w / nx * 0.76, h / ny * 0.76);
  }, INK.timberLit, { depth: 0.35, shadow: 0.5 });
  P.layer(rect(x0 - w * 0.12, y0 + h * 1.0, x0 + w * 1.12, y0 + h * 1.16), accent, { depth: 0.4, lip: 0.8 });
  P.layer((g) => { const n = Math.max(4, Math.round(w / 0.2)); for (let i = 0; i < n; i++) disc(g, x0 + (i + 0.5) * w / n, y0 + h * 1.08, Math.min(0.07, w / n * 0.3)); }, INK.gilt, { depth: 0.3 });
  P.layer(rect(x0 - w * 0.16, y0 - h * 0.14, x0 + w * 1.16, y0 - h * 0.04), INK.stone, { depth: 0.4 });
}

/** A strut (tunala): a slanting carved timber bracket under an eave, with a pale carved tip and a gilt boss. */
export function strut(P: Print, x: number, yTop: number, len: number, lean: number, w: number): void {
  P.layer((g) => poly(g, [[x - w / 2, yTop], [x + w / 2, yTop], [x + lean + w * 0.28, yTop - len], [x + lean - w * 0.28, yTop - len]]), INK.timber, { depth: 0.4, lip: 0.6 });
  P.layer((g) => { disc(g, x + lean, yTop - len, w * 0.34); }, INK.timberLit, { depth: 0.3 });
  P.layer((g) => { disc(g, x + lean * 0.5, yTop - len * 0.5, w * 0.16); }, INK.gilt, { depth: 0.25 });
}

export interface StoreyPrint { L: number; h: number; face: 'front' | 'side'; accents: [string, string]; gilt?: boolean; door?: boolean; timber?: boolean }
/**
 * One storey wall of a pagoda: Newari brick over a cream plinth, a dark timber beam under the eave with a row of struts,
 * the carved windows between pilasters, and (on the front) a timber door under a marigold garland. The eave rests on the top.
 */
export function storeyWall(o: StoreyPrint): Paint {
  return (P) => {
    const { L, h } = o, accent = o.accents[0], accent2 = o.accents[1];
    if (o.timber) {
      P.fill('#4A3020');
      P.layer((g) => { const n = Math.max(6, Math.round(L / 0.5)); for (let i = 0; i < n; i += 2) g.fillRect(i * L / n, h * 0.14, L / n, h * 0.66); }, INK.timber, { depth: 0.4, lip: 0.5, shadow: 0.4 });
      P.layer((g) => { const n = Math.max(6, Math.round(L / 0.5)); for (let i = 1; i < n; i += 4) g.fillRect(i * L / n + 0.05, h * 0.2, 0.06, h * 0.55); }, INK.timberLit, { depth: 0.2, lip: 0.4, shadow: 0.2 });
    } else {
      P.fill(INK.brick);
      brickCourses(P, 0, h * 0.14, L, h * 0.8, { course: Math.max(0.22, h / 16), brickW: Math.max(0.4, L / 22) });
    }
    P.layer(rect(0, 0, L, h * 0.14), INK.plaster, { rim: 0.6, depth: 0.6 });
    // pilasters at both ends and between the window bays (timber posts)
    const bays = Math.max(1, Math.round(L / (h * 1.1)));
    P.layer((g) => { for (let i = 0; i <= bays; i++) { const x = (i / bays) * L, pw = Math.min(0.32, L * 0.03); g.fillRect(Math.max(0, x - pw), h * 0.14, i === 0 || i === bays ? pw * 1.4 : pw * 2, h * 0.66); } }, INK.timber, { depth: 0.5, lip: 0.6 });
    // the beam under the eave, studded with gilt, then the struts hanging from it
    P.layer(rect(0, h * 0.8, L, h), INK.timber, { depth: 0.6, lip: 0.7 });
    P.layer((g) => { const n = Math.max(6, Math.round(L / 0.5)); for (let i = 0; i < n; i++) disc(g, (i + 0.5) * L / n, h * 0.9, Math.min(0.09, L / n * 0.2)); }, INK.gilt, { depth: 0.3 });
    const ns = Math.max(3, bays * 2);
    for (let i = 0; i <= ns; i++) strut(P, (i / ns) * L, h * 0.8, h * 0.3, (i === 0 ? 1 : i === ns ? -1 : i < ns / 2 ? -1 : 1) * h * 0.07, Math.max(0.2, h * 0.055));
    // windows
    const ww = Math.min(h * 0.38, (L / bays) * 0.5), wh = h * 0.34;
    for (let i = 0; i < bays; i++) {
      const cx = ((i + 0.5) / bays) * L;
      if (o.door && i === Math.floor(bays / 2)) {
        P.layer(rect(cx - ww * 0.5, h * 0.14, cx + ww * 0.5, h * 0.14 + wh * 1.15), INK.timber, { rim: 0.5, depth: 0.5 });
        P.layer(rect(cx - ww * 0.4, h * 0.14, cx + ww * 0.4, h * 0.14 + wh * 1.05), INK.cut);
        P.layer(rect(cx - ww * 0.58, h * 0.14 + wh * 1.15, cx + ww * 0.58, h * 0.14 + wh * 1.3), accent2, { depth: 0.4 });
        P.layer((g) => { for (let k = 0; k < 9; k++) { const x = cx - ww * 0.55 + k * ww * 1.1 / 8, y = h * 0.14 + wh * 1.12 - Math.sin((k / 8) * Math.PI) * wh * 0.16; disc(g, x, y, Math.max(0.06, ww * 0.06)); } }, accent, { depth: 0.5 });
      } else carvedWindow(P, cx, h * 0.34, ww, wh, i % 2 ? accent2 : accent);
    }
    P.felt(0.22);
  };
}

/** The eave skirt of a roof tier: a timber fascia, a scalloped kraft (or gilt) edge row hanging over it, a dark underside. */
export function eaveWall(L: number, h: number, gilt: boolean, accent: string): Paint {
  return (P) => {
    P.fill(gilt ? INK.giltDark : INK.roofDark);
    P.layer(rect(0, 0, L, h * 0.28), INK.timber, { depth: 0.5 });
    P.layer((g) => { const n = Math.max(6, Math.round(L / 0.55)); for (let i = 0; i < n; i++) { const x = (i + 0.5) * L / n; g.beginPath(); g.arc(x, h * 0.72, L / n * 0.52, Math.PI, 0, true); g.lineTo(x + L / n * 0.52, h); g.lineTo(x - L / n * 0.52, h); g.closePath(); g.fill(); } }, gilt ? INK.gilt : INK.roofTile, { depth: 0.6, lip: 0.9, shadow: 0.8 });
    P.layer((g) => { const n = Math.max(6, Math.round(L / 0.55)); for (let i = 0; i < n; i++) disc(g, (i + 0.5) * L / n, h * 0.12, Math.min(0.08, L / n * 0.14)); }, accent, { depth: 0.3 });
    P.felt(0.2);
  };
}

/** The lid of a roof step: tile rows (scallops, a pale lip on each row) with hip lines to the corners; kraft tile or matte gold. */
export function roofLid(W: number, D: number, gilt: boolean, innerW: number, innerD: number): Paint {
  return (P) => {
    const base = gilt ? INK.giltDark : INK.roofDark, tile = gilt ? INK.gilt : INK.roofTile, lit = gilt ? INK.giltLit : INK.roofLit;
    P.fill(base);
    const rows = Math.max(5, Math.round(D / 0.6)), rh = D / rows, sc = rh * 1.7;
    // shingle rows: round-ended tiles in staggered rows, alternate rows a value apart, each tile lapping the one above
    for (let pass = 0; pass < 2; pass++) {
      P.layer((g) => {
        for (let i = rows - 1 - pass; i >= 0; i -= 2) {
          const y0 = i * rh, off = (i % 4 < 2 ? 0 : sc / 2);
          for (let x = -W / 2 - sc + off; x < W / 2 + sc; x += sc) { g.fillRect(x - sc / 2 + sc * 0.04, y0 + sc / 2, sc * 0.92, rh * 2.1); g.beginPath(); g.arc(x, y0 + sc / 2, sc * 0.46, 0, Math.PI * 2); g.fill(); }
        }
      }, pass === 0 ? tile : shade(tile, 0.1), { depth: 0.5, lip: 0.9, shadow: 0.8 });
    }
    // hip lines from the corners of the eave to the corners of the step above
    P.layer((g) => {
      g.lineCap = 'round'; g.lineWidth = Math.max(0.16, W * 0.012);
      g.strokeStyle = lit;
      for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * W / 2, 0); g.lineTo(sx * innerW / 2, (D - innerD) / 2); g.stroke(); g.beginPath(); g.moveTo(sx * W / 2, D); g.lineTo(sx * innerW / 2, D - (D - innerD) / 2); g.stroke(); }
    }, lit, { depth: 0.4, shadow: 0.5 });
    P.felt(0.2);
  };
}

/** The wall of a roof step above the eave: plain tile rows on a dark kraft band. */
export function stepWall(L: number, h: number, gilt: boolean): Paint {
  return (P) => {
    P.fill(gilt ? INK.giltDark : INK.roofDark);
    P.layer((g) => { const rows = Math.max(1, Math.round(h / 0.32)), sc = Math.max(0.4, L / 26); for (let j = 0; j < rows; j++) for (let x = -sc + (j % 2) * sc / 2; x < L + sc; x += sc) { g.beginPath(); g.arc(x, (j + 0.65) * h / rows, sc * 0.5, Math.PI, 0, true); g.lineTo(x + sc * 0.5, (j + 1) * h / rows); g.lineTo(x - sc * 0.5, (j + 1) * h / rows); g.closePath(); g.fill(); } }, gilt ? INK.gilt : INK.roofTile, { depth: 0.5, lip: 0.8 });
    P.felt(0.18);
  };
}

/** A stone wall of courses in three values with a coping band and a few stains at the foot (terraces, plinths, plazas). */
export function stoneWall(L: number, h: number, accent: string | null): Paint {
  return (P) => {
    P.fill(INK.stone);
    const course = Math.max(0.3, Math.min(0.9, h / 4)), bw = course * 2.2;
    P.layer((g) => { let row = 0; for (let y = 0; y < h * 0.92; y += course, row++) for (let x = -(row % 2) * bw / 2; x < L; x += bw) if (P.r() < 0.55) g.fillRect(Math.max(0, x + 0.04), y + 0.03, Math.min(bw - 0.08, L - x), course - 0.06); }, INK.stoneDark, { depth: 0.4, shadow: 0.5, lip: 0.6 });
    P.layer(rect(0, h * 0.9, L, h), INK.stoneLit, { rim: 0.6, depth: 0.5 });
    if (accent) P.layer((g) => { for (let x = 0.4; x < L; x += 1.4 + P.r() * 2.4) disc(g, x, h * 0.45, Math.min(0.14, h * 0.06)); }, accent, { depth: 0.3 });
    P.layer((g) => { for (let i = 0; i < Math.max(2, L / 3); i++) { g.beginPath(); g.ellipse(P.r() * L, h * 0.06, 0.5 + P.r(), 0.12, 0, 0, Math.PI * 2); g.fill(); } }, INK.moss, { depth: 0.2, alpha: 0.5, lip: 0 });
    P.felt(0.2);
  };
}

/** Paving seen from above (a lid): cream slabs with darker joints, a few marigold petals. */
export function pavingLid(accent: string, bleedRing = true): Paint {
  return (P) => {
    P.fill(INK.pavingDark);
    const { x0, y0, x1, y1 } = P.box, s = Math.max(0.5, Math.min(1.2, Math.min(P.box.w, P.box.h) / 14));
    P.layer((g) => { for (let y = y0; y < y1; y += s) for (let x = x0 + (Math.floor((y - y0) / s) % 2) * s * 0.5; x < x1; x += s) { g.fillStyle = P.r() < 0.5 ? INK.paving : P.r() < 0.5 ? '#D8C8A6' : '#C4B08C'; g.fillRect(x + 0.04, y + 0.04, s - 0.08, s - 0.08); } }, INK.paving, { depth: 0.2, lip: 0.3, shadow: 0.3 });
    P.layer((g) => { for (let i = 0; i < 22; i++) disc(g, x0 + P.r() * (x1 - x0), y0 + P.r() * (y1 - y0), 0.1); }, accent, { depth: 0.2 });
    void bleedRing;
    P.felt(0.2);
  };
}

/** The dome: a lime-washed sheet in two values, horizontal wash bands, a saffron base band and (Swayambhu) lotus petals at the crown. */
export function domeSlice(r: number, h: number, lotus: boolean, accents: [string, string], u: number): Paint {
  return (P) => {
    P.fill(INK.wash);
    P.gradient(INK.wash, INK.wash2, 0);
    P.layer((g) => { for (let i = 1; i < 6; i++) { g.beginPath(); g.ellipse(0, h * (0.12 + i * 0.14), r * 1.6, h * 0.05, 0, 0, Math.PI * 2); g.fill(); } }, INK.wash2, { depth: 0.5, lip: 0.5, shadow: 0.4, alpha: 0.75 });
    // plaster flecks
    P.layer((g) => { for (let i = 0; i < 22; i++) { g.beginPath(); g.ellipse((P.r() - 0.5) * r * 2, P.r() * h, 0.35 + P.r() * 0.5, 0.16 + P.r() * 0.15, P.r() * 3, 0, Math.PI * 2); g.fill(); } }, '#D9CCB0', { depth: 0.3, lip: 0.3, shadow: 0.2, alpha: 0.8 });
    P.layer(rect(-r * 1.1, 0, r * 1.1, h * 0.1), INK.saffron, { rim: 0.4, depth: 0.7 });
    P.layer(rect(-r * 1.1, h * 0.1, r * 1.1, h * 0.125), accents[1], { depth: 0.5 });
    if (lotus) {
      P.layer((g) => { const n = 11; for (let i = 0; i < n; i++) { const a = Math.PI * (0.12 + 0.76 * i / (n - 1)), x = Math.cos(a) * r * u * 0.9, y = h * (0.6 + 0.3 * Math.sin(a)); g.save(); g.translate(x, y); g.rotate(a - Math.PI / 2); g.beginPath(); g.ellipse(0, 0, r * 0.07, r * 0.17, 0, 0, Math.PI * 2); g.fill(); g.restore(); } }, INK.saffron, { depth: 0.5, lip: 0.8 });
      P.layer((g) => { const n = 11; for (let i = 0; i < n; i++) { const a = Math.PI * (0.12 + 0.76 * i / (n - 1)), x = Math.cos(a) * r * u * 0.9, y = h * (0.6 + 0.3 * Math.sin(a)); disc(g, x, y, r * 0.025); } }, accents[0], { depth: 0.3 });
    }
    P.felt(0.18);
  };
}

/** The painted eyes of the harmika: a brow band, two almond eyes (white, a blue iris ring, a dark pupil), the curled nose below and the third eye above. */
export function harmikaEyes(L: number, h: number, accents: [string, string]): Paint {
  return (P) => {
    P.fill(INK.giltDark);
    P.gradient(INK.gilt, INK.giltDark, 0);
    P.layer(rect(0, 0, L, h * 0.1), INK.red, { depth: 0.5, lip: 0.6 });
    P.layer(rect(0, h * 0.9, L, h), INK.red, { depth: 0.5, lip: 0.6 });
    P.layer((g) => { for (let i = 0; i < 12; i++) g.fillRect(i * L / 12 + L * 0.01, h * 0.04, L / 12 * 0.5, h * 0.03); }, INK.plaster, { depth: 0.3 });
    const ey = h * 0.55, ex = L * 0.2, ew = L * 0.17, eh = h * 0.12;
    for (const sx of [-1, 1]) {
      const cx = L / 2 + sx * ex;
      P.layer((g) => { g.beginPath(); g.moveTo(cx - ew, ey); g.quadraticCurveTo(cx, ey + eh * 2.1, cx + ew, ey); g.quadraticCurveTo(cx, ey - eh * 1.6, cx - ew, ey); g.closePath(); g.fill(); }, INK.cut, { depth: 0.4, shadow: 0.4 });
      P.layer((g) => { g.beginPath(); g.moveTo(cx - ew * 0.86, ey); g.quadraticCurveTo(cx, ey + eh * 1.75, cx + ew * 0.86, ey); g.quadraticCurveTo(cx, ey - eh * 1.3, cx - ew * 0.86, ey); g.closePath(); g.fill(); }, INK.plaster, { depth: 0.25, lip: 0.4, shadow: 0.3 });
      P.layer((g) => disc(g, cx, ey + eh * 0.12, eh * 0.78), accents[1], { depth: 0.25 });
      P.layer((g) => disc(g, cx, ey + eh * 0.12, eh * 0.38), INK.cut, { depth: 0.2 });
      P.layer((g) => { g.beginPath(); g.moveTo(cx - ew * 1.15, ey + eh * 2.2); g.quadraticCurveTo(cx, ey + eh * 3.5, cx + ew * 1.15, ey + eh * 2.3); g.lineTo(cx + ew * 1.1, ey + eh * 2.7); g.quadraticCurveTo(cx, ey + eh * 3.9, cx - ew * 1.15, ey + eh * 2.6); g.closePath(); g.fill(); }, INK.cut, { depth: 0.3 });
    }
    P.layer((g) => disc(g, L / 2, h * 0.8, Math.min(L, h) * 0.05), accents[0], { depth: 0.3 });
    P.layer((g) => { g.lineCap = 'round'; g.lineWidth = Math.max(0.12, L * 0.02); g.strokeStyle = INK.red; g.beginPath(); g.moveTo(L / 2, h * 0.7); g.lineTo(L / 2, h * 0.34); g.bezierCurveTo(L / 2, h * 0.2, L / 2 + L * 0.06, h * 0.18, L / 2 + L * 0.05, h * 0.26); g.stroke(); }, INK.red, { depth: 0.3 });
    P.felt(0.18);
  };
}

/** One ring of the spire: matte gold with a pale lip band, a dark band at the foot and a row of studs. */
export function ringWall(L: number, h: number, accent: string): Paint {
  return (P) => {
    P.fill(INK.gilt);
    P.layer(rect(0, 0, L, h * 0.28), INK.giltDark, { depth: 0.4 });
    P.layer(rect(0, h * 0.72, L, h), INK.giltLit, { depth: 0.4, lip: 0.8 });
    P.layer((g) => { const n = Math.max(4, Math.round(L / 0.35)); for (let i = 0; i < n; i++) disc(g, (i + 0.5) * L / n, h * 0.5, Math.min(h * 0.12, 0.08)); }, accent, { depth: 0.25 });
    P.felt(0.15);
  };
}

/** A plain matte gold lid (spire steps, finials, umbrella). */
export function giltLid(): Paint {
  return (P) => { P.fill(INK.gilt); P.gradient(INK.giltLit, INK.giltDark, 0.3); P.felt(0.15); };
}

/** The umbrella (chattra): a gold canopy with scalloped rim, a printed valance and ribs fanning from the crown. */
export function umbrellaPrint(W: number, H: number, accent: string): Paint {
  return (P) => {
    P.fill(INK.gilt);
    P.gradient(INK.giltLit, INK.giltDark, 0.4);
    P.layer((g) => { g.lineWidth = W * 0.012; g.strokeStyle = INK.giltDark; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(0, H); g.lineTo(i * W / 8, H * 0.12); g.stroke(); } }, INK.giltDark, { depth: 0.3, shadow: 0.4 });
    P.layer((g) => { const n = 9; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(-W / 2 + (i + 0.5) * W / n, H * 0.14, W / n * 0.5, Math.PI, 0, true); g.lineTo(-W / 2 + (i + 1) * W / n, 0); g.lineTo(-W / 2 + i * W / n, 0); g.closePath(); g.fill(); } }, INK.red, { depth: 0.4, lip: 0.7 });
    P.layer((g) => { const n = 9; for (let i = 0; i < n; i++) disc(g, -W / 2 + (i + 0.5) * W / n, H * 0.06, W * 0.02); }, accent, { depth: 0.25 });
    P.felt(0.15);
  };
}

/** A shikhara layer wall: ribbed stone (vertical rib strips in 3 values, a pale lip band at the top), the value stepping up with the layer. */
export function ribWall(L: number, h: number, tone: number, accent: string | null): Paint {
  return (P) => {
    const base = shade(INK.stone, tone), mid = shade(INK.stoneDark, tone), lit = shade(INK.stoneLit, tone);
    P.fill(base);
    P.layer((g) => { const n = Math.max(4, Math.round(L / 0.55)); for (let i = 0; i < n; i += 2) g.fillRect(i * L / n, 0, L / n, h * 0.88); }, mid, { depth: 0.4, lip: 0.5, shadow: 0.5 });
    P.layer(rect(0, h * 0.86, L, h), lit, { rim: 0.5, depth: 0.5 });
    if (accent) P.layer((g) => { const n = Math.max(2, Math.round(L / 1.1)); for (let i = 0; i < n; i++) disc(g, (i + 0.5) * L / n, h * 0.45, Math.min(0.12, h * 0.1)); }, accent, { depth: 0.25 });
    P.felt(0.18);
  };
}

/** A shikhara/pavilion lid: a darker stone with a cream centre mark. */
export function stoneLid(): Paint {
  return (P) => { P.fill(INK.stoneDark); P.gradient(INK.stone, INK.stoneDark, 0.4); P.felt(0.18); };
}

/** The silhouette-matched print of a crossed gilt finial: a lotus base, banded drum, tapering rings and a spike. */
export function finialPrint(W: number, H: number, accent: string): Paint {
  return (P) => {
    P.fill(INK.gilt);
    P.gradient(INK.giltLit, INK.giltDark, 0.5);
    P.layer((g) => { for (let k = 0; k < 6; k++) g.fillRect(-W, H * (0.14 + k * 0.13), W * 2, H * 0.035); }, INK.giltDark, { depth: 0.3, shadow: 0.4 });
    P.layer((g) => { for (let k = 0; k < 6; k++) g.fillRect(-W, H * (0.1 + k * 0.13), W * 2, H * 0.02); }, INK.giltLit, { depth: 0.2 });
    P.layer((g) => disc(g, 0, H * 0.46, W * 0.14), accent, { depth: 0.3 });
    P.felt(0.12);
  };
}

/** Prayer-flag swag: five tissue squares in order (blue, white, red, green, yellow), a string along the top. */
export function flagStrip(L: number, h: number): Paint {
  return (P) => {
    const cols = [PALETTE.flagBlue, '#F0E7D2', INK.red, PALETTE.moss, PALETTE.marigold];
    P.fill(cols[0]!);
    const n = Math.max(5, Math.round(L / (h * 0.9)));
    for (let i = 0; i < n; i++) P.layer(rect(i * L / n + 0.02, 0, (i + 1) * L / n - 0.02, h * 0.92), cols[i % 5]!, { depth: 0.3, shadow: 0.5, lip: 0.6 });
    P.layer(rect(0, h * 0.92, L, h), INK.cut, { depth: 0.2 });
  };
}

/** A carved lion (stone guardian) in profile: a sitting body, chest, mane scallops, a gilt collar. */
export function lionPrint(): Paint {
  return (P) => {
    P.fill(INK.stone);
    P.layer((g) => { g.beginPath(); g.arc(0.08, 0.88, 0.32, 0, Math.PI * 2); g.fill(); }, INK.stoneDark, { depth: 0.5, lip: 0.7 });
    P.layer((g) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; disc(g, 0.08 + Math.cos(a) * 0.3, 0.88 + Math.sin(a) * 0.3, 0.1); } }, INK.stoneLit, { depth: 0.35 });
    P.layer((g) => disc(g, 0.2, 0.9, 0.06), INK.cut, { depth: 0.2 });
    P.layer(rect(-0.4, 0.0, 0.4, 0.1), INK.stoneDark, { depth: 0.4 });
    P.layer((g) => disc(g, 0.05, 0.56, 0.06), INK.gilt, { depth: 0.25 });
    P.felt(0.18);
  };
}

/** A tread (thin stair slab): planks across the walking direction, a darker gap between each, nail dots. */
export function treadTop(accent: string | null): Paint {
  return (P) => {
    P.fill(INK.stone);
    P.layer((g) => { const { x0, y0, x1, y1 } = P.box; for (let y = y0; y < y1; y += 0.3) g.fillRect(x0, y + 0.22, x1 - x0, 0.05); }, INK.stoneDark, { depth: 0.25, shadow: 0.3 });
    if (accent) P.layer((g) => { const { x0, y0, x1 } = P.box; disc(g, x0 + (x1 - x0) * P.r(), y0 + 0.15, 0.06); }, accent, { depth: 0.2 });
    P.felt(0.18);
  };
}

/** Wash the print colour toward the world's light: used for the far (hill) side of a piece. */
export const toward = (a: string, b: string, t: number): string => mix(a, b, t);

/** A whitewashed plinth wall with a red-brown coping band and a row of small gilt studs (stupa terraces). */
export function plinthWall(L: number, h: number, accent: string): Paint {
  return (P) => {
    P.fill(INK.wash);
    P.layer((g) => { for (let x = 0; x < L; x += 2.2 + P.r() * 1.5) { g.beginPath(); g.ellipse(x, h * (0.25 + 0.4 * P.r()), 0.5 + P.r() * 0.6, 0.18, 0, 0, Math.PI * 2); g.fill(); } }, INK.wash2, { depth: 0.4, lip: 0.4, shadow: 0.3, alpha: 0.8 });
    P.layer(rect(0, h * 0.84, L, h), INK.herring, { depth: 0.5, rim: 0.4 });
    P.layer((g) => { const n = Math.max(6, Math.round(L / 0.9)); for (let i = 0; i < n; i++) disc(g, (i + 0.5) * L / n, h * 0.92, Math.min(0.09, h * 0.03)); }, accent, { depth: 0.25 });
    P.layer(rect(0, 0, L, h * 0.08), INK.stoneDark, { depth: 0.4 });
    P.felt(0.2);
  };
}

/** The drum under a dome: a lime-washed tube with a row of small arched niches and a saffron foot band. */
export function drumWall(L: number, h: number, accent: string): Paint {
  return (P) => {
    P.fill(INK.wash);
    P.layer(rect(0, 0, L, h * 0.18), INK.saffron, { depth: 0.5, rim: 0.4 });
    P.layer((g) => { const n = Math.max(2, Math.round(L / (h * 0.7))); for (let i = 0; i < n; i++) { const x = (i + 0.5) * L / n, w = Math.min(L / n * 0.5, h * 0.3); g.beginPath(); g.moveTo(x - w / 2, h * 0.3); g.lineTo(x - w / 2, h * 0.62); g.arc(x, h * 0.62, w / 2, Math.PI, 0); g.lineTo(x + w / 2, h * 0.3); g.closePath(); g.fill(); } }, INK.brickDeep, { depth: 0.4, shadow: 0.6 });
    P.layer((g) => { const n = Math.max(2, Math.round(L / (h * 0.7))); for (let i = 0; i < n; i++) disc(g, (i + 0.5) * L / n, h * 0.78, Math.min(0.1, h * 0.05)); }, accent, { depth: 0.3 });
    P.felt(0.2);
  };
}

/** A temple storey in dark sandstone: a row of cusped arch openings between pilasters under a balustrade band (Krishna Mandir style). */
export function arcadeWall(L: number, h: number, accent: string, tone = 0): Paint {
  return (P) => {
    const base = shade(INK.stone, tone), mid = shade(INK.stoneDark, tone);
    P.fill(base);
    P.layer((g) => { let row = 0; for (let y = 0; y < h; y += 0.55, row++) for (let x = -(row % 2) * 0.55; x < L; x += 1.1) if (P.r() < 0.45) g.fillRect(Math.max(0, x + 0.04), y + 0.03, 1.0, 0.49); }, mid, { depth: 0.3, shadow: 0.4, lip: 0.5 });
    const n = Math.max(2, Math.round(L / (h * 0.55))), aw = Math.min(L / n * 0.62, h * 0.34);
    P.layer((g) => { for (let i = 0; i < n; i++) { const x = (i + 0.5) * L / n; g.beginPath(); g.moveTo(x - aw / 2, h * 0.08); g.lineTo(x - aw / 2, h * 0.46); g.quadraticCurveTo(x - aw / 2, h * 0.6, x, h * 0.66); g.quadraticCurveTo(x + aw / 2, h * 0.6, x + aw / 2, h * 0.46); g.lineTo(x + aw / 2, h * 0.08); g.closePath(); g.fill(); } }, INK.cut, { depth: 0.5, shadow: 0.7, rim: 0.3 });
    P.layer((g) => { for (let i = 0; i <= n; i++) g.fillRect(i * L / n - 0.16, 0, 0.32, h * 0.72); }, shade(INK.stoneLit, tone), { depth: 0.4, lip: 0.6 });
    P.layer(rect(0, h * 0.78, L, h), mid, { rim: 0.5, depth: 0.5 });
    P.layer((g) => { const m = Math.max(6, Math.round(L / 0.5)); for (let i = 0; i < m; i++) g.fillRect((i + 0.2) * L / m, h * 0.82, L / m * 0.6, h * 0.12); }, shade(INK.stoneLit, tone), { depth: 0.25 });
    P.layer((g) => { for (let i = 0; i < n; i++) disc(g, (i + 0.5) * L / n, h * 0.72, Math.min(0.12, h * 0.04)); }, accent, { depth: 0.25 });
    P.felt(0.2);
  };
}

/** A stone column: a plain shaft with a pale capital band, lotus drum and gilt studs; printed on both planes of a crossed card. */
export function columnPrint(W: number, H: number): Paint {
  return (P) => {
    P.fill(INK.stone);
    P.layer(rect(-W, 0, W, H * 0.12), INK.stoneDark, { depth: 0.4, rim: 0.4 });
    P.layer((g) => { for (let i = 0; i < 4; i++) g.fillRect(-W, H * (0.2 + i * 0.12), W * 2, H * 0.025); }, INK.stoneDark, { depth: 0.3 });
    P.layer(rect(-W, H * 0.7, W, H * 0.76), INK.stoneLit, { depth: 0.4, rim: 0.4 });
    P.layer((g) => { for (let i = 0; i < 5; i++) disc(g, -W * 0.8 + i * W * 0.4, H * 0.73, W * 0.07); }, INK.gilt, { depth: 0.25 });
    P.felt(0.15);
  };
}

/** The kneeling gilt figure on top of a column, in profile: a seated body, raised hands, a hooded head. */
export function figurePrint(): Paint {
  return (P) => {
    P.fill(INK.gilt);
    P.gradient(INK.giltLit, INK.giltDark, 0.4);
    P.layer((g) => { g.beginPath(); g.arc(0.0, 0.85, 0.17, 0, Math.PI * 2); g.fill(); }, INK.giltLit, { depth: 0.3, lip: 0.8 });
    P.layer((g) => disc(g, 0.06, 0.87, 0.035), INK.cut, { depth: 0.2 });
    P.layer(rect(-0.5, 0.0, 0.5, 0.1), INK.giltDark, { depth: 0.3 });
    P.felt(0.12);
  };
}

/** A lime-washed lid (a drum top under a dome): two values of wash, a saffron ring where the dome stands. */
export function washLid(): Paint {
  return (P) => { P.fill(INK.wash); P.gradient(INK.wash, INK.wash2, 0.6); P.felt(0.18); };
}

/** A red-brown washed floor seen from above (a stupa terrace): slabs in two warm values, darker joints, a few marigold petals. */
export function floorLid(accent: string): Paint {
  return (P) => {
    P.fill(INK.brickDeep);
    const { x0, y0, x1, y1 } = P.box, s = Math.max(0.6, Math.min(1.4, Math.min(P.box.w, P.box.h) / 12));
    P.layer((g) => { for (let y = y0; y < y1; y += s) for (let x = x0 + (Math.floor((y - y0) / s) % 2) * s * 0.5; x < x1; x += s) { g.fillStyle = P.r() < 0.5 ? INK.herring : P.r() < 0.5 ? '#B98466' : '#9A6A50'; g.fillRect(x + 0.05, y + 0.05, s - 0.1, s - 0.1); } }, INK.herring, { depth: 0.2, lip: 0.3, shadow: 0.3 });
    P.layer((g) => { for (let i = 0; i < 26; i++) disc(g, x0 + P.r() * (x1 - x0), y0 + P.r() * (y1 - y0), 0.12); }, accent, { depth: 0.2 });
    P.felt(0.2);
  };
}

/** The colours a palace front is washed in. */
export type Plaster = 'white' | 'pink' | 'brick';
/** The base ink of a plaster: lime white (the cream wash, never white paper), pink (the plaster a third of the way to brick), or brick. */
export function plasterInk(p: Plaster): string {
  return p === 'brick' ? INK.brick : p === 'pink' ? mix(PALETTE.plaster, PALETTE.brick, 0.34) : INK.wash;
}

/** What a facade wall print needs: its size, its grid of bays and storeys and its colour. */
export interface FacadePrint {
  L: number; h: number; bays: number; storeys: number; plaster: Plaster; accent: string;
  /** Round-headed openings on the ground storey. */
  arcade: boolean;
  /** Columns the full height between the bays in place of pilasters (a portico front). */
  columns?: boolean;
}
/**
 * A palace wall: a stone foot, then storeys of one opening per bay (an arch on an arcaded ground storey, a tall shuttered
 * window above) between pale pilasters, a string course over each storey and a dentil band at the top. One accent: a
 * keystone over every ground opening.
 */
export function facadeWall(o: FacadePrint): Paint {
  return (P) => {
    const { L, h, bays, storeys } = o, base = plasterInk(o.plaster), lit = shade(base, 0.35), dim = shade(base, -0.14);
    const bw = L / bays, sh = h / storeys, foot = Math.min(0.7, sh * 0.12), brick = o.plaster === 'brick';
    P.fill(base);
    if (brick) brickCourses(P, 0, foot, L, h, { color: INK.brickDeep, keep: 0.5 });
    else P.layer((g) => { for (let i = 0; i < L * h / 14; i++) { g.beginPath(); g.ellipse(P.r() * L, P.r() * h, 0.5 + P.r() * 0.9, 0.12 + P.r() * 0.2, 0, 0, Math.PI * 2); g.fill(); } }, dim, { depth: 0.15, alpha: 0.35, lip: 0 });
    P.layer(rect(0, 0, L, foot), INK.stoneDark, { depth: 0.4, lip: 0.6 });
    // the openings: dark cut-outs, one per bay and storey
    const ow = Math.min(bw * 0.5, sh * 0.5);
    P.layer((g) => {
      for (let s = 0; s < storeys; s++) for (let i = 0; i < bays; i++) {
        const x = (i + 0.5) * bw, y0 = s * sh + (s === 0 ? foot : sh * 0.16), top = s * sh + sh * 0.74;
        g.beginPath();
        if (s === 0 && o.arcade) { g.moveTo(x - ow / 2, y0); g.lineTo(x - ow / 2, top - ow / 2); g.arc(x, top - ow / 2, ow / 2, Math.PI, 0, true); g.lineTo(x + ow / 2, y0); } else g.rect(x - ow * 0.4, y0, ow * 0.8, top - y0);
        g.closePath(); g.fill();
      }
    }, INK.cut, { depth: 0.5, shadow: 0.7, rim: 0.3 });
    // shutters in the upper windows (timber, half open) and a sill under each
    P.layer((g) => { for (let s = o.arcade ? 1 : 0; s < storeys; s++) for (let i = 0; i < bays; i++) { const x = (i + 0.5) * bw, y0 = s * sh + (s === 0 ? foot : sh * 0.16), hh = s * sh + sh * 0.74 - y0; g.fillRect(x - ow * 0.4, y0, ow * 0.22, hh); g.fillRect(x + ow * 0.18, y0, ow * 0.22, hh); } }, INK.timberLit, { depth: 0.3, lip: 0.5 });
    P.layer((g) => { for (let s = 1; s < storeys; s++) for (let i = 0; i < bays; i++) g.fillRect((i + 0.5) * bw - ow * 0.55, s * sh + sh * 0.1, ow * 1.1, sh * 0.06); }, lit, { depth: 0.35, lip: 0.7 });
    // pilasters (or the round columns of a portico) between the bays, the full height
    const pw = o.columns ? Math.min(0.9, bw * 0.2) : Math.min(0.55, bw * 0.12);
    P.layer((g) => { for (let i = 0; i <= bays; i++) { const x = Math.max(pw / 2, Math.min(L - pw / 2, i * bw)); g.fillRect(x - pw / 2, foot, pw, h * 0.9 - foot); g.fillRect(x - pw * 0.75, h * 0.86, pw * 1.5, h * 0.04); g.fillRect(x - pw * 0.7, foot, pw * 1.4, sh * 0.05); } }, lit, { depth: o.columns ? 0.9 : 0.6, shadow: 0.8, lip: 0.8, rim: 0.4 });
    // a string course over each storey, the entablature and its dentils at the top
    P.layer((g) => { for (let s = 1; s < storeys; s++) g.fillRect(0, s * sh - sh * 0.035, L, sh * 0.07); }, lit, { depth: 0.4, lip: 0.6 });
    P.layer(rect(0, h * 0.9, L, h), brick ? INK.stone : dim, { rim: 0.5, depth: 0.5 });
    P.layer((g) => { const m = Math.max(6, Math.round(L / 0.6)); for (let i = 0; i < m; i++) g.fillRect((i + 0.2) * L / m, h * 0.925, L / m * 0.6, h * 0.045); }, lit, { depth: 0.25 });
    P.layer((g) => { for (let i = 0; i < bays; i++) disc(g, (i + 0.5) * bw, sh * 0.74 + Math.min(0.2, sh * 0.04), Math.min(0.16, sh * 0.035)); }, o.accent, { depth: 0.25 });
    P.felt(0.2);
  };
}

/** The cornice of a palace front: a pale moulding in two steps with a shadow line under it, in the wall's plaster. */
export function corniceWall(L: number, h: number, plaster: Plaster): Paint {
  return (P) => {
    const base = plaster === 'brick' ? INK.stone : shade(plasterInk(plaster), 0.3);
    P.fill(shade(base, -0.18));
    P.layer(rect(0, h * 0.3, L, h), base, { depth: 0.5, lip: 0.8, shadow: 0.6 });
    P.layer(rect(0, h * 0.72, L, h), shade(base, 0.3), { depth: 0.3, lip: 0.6 });
    P.felt(0.18);
  };
}

/** The pediment of a portico: a pale triangle with a raking moulding, a dark tympanum and one accent roundel. Origin at the middle of its foot. */
export function pedimentPrint(W: number, H: number, plaster: Plaster, accent: string): Paint {
  return (P) => {
    const base = plaster === 'brick' ? INK.stone : shade(plasterInk(plaster), 0.3);
    P.fill(base);
    P.layer((g) => poly(g, [[-W * 0.4, H * 0.14], [W * 0.4, H * 0.14], [0, H * 0.8]]), shade(base, -0.2), { depth: 0.5, shadow: 0.6, lip: 0.6 });
    P.layer((g) => disc(g, 0, H * 0.38, Math.min(H * 0.16, W * 0.05)), accent, { depth: 0.3 });
    P.felt(0.18);
  };
}
