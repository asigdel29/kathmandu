/**
 * The airfield's standing pieces: the terminals and the control tower as folded cards on their OpenStreetMap
 * footprints, printed with glazing (lit at night), eaves and a ribbed roof. Split from the airfield so that the print
 * worker can build (and print) them without the airfield's materials (see paper/prints/replay.ts).
 */
import type * as THREE from 'three';
import * as kit3d from '../paper/lib/paperkit-3d.js';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import type { Paint, Print } from '../paper/kit.ts';
import { PALETTE } from '../paper/palette.ts';
import { foldFootprint, type TiaData } from './tia.ts';

type Pt = [number, number];
const prismFold = (kit3d as unknown as { prismFold(fp: Pt[], opts: Record<string, unknown>): THREE.Group }).prismFold;

const rectPts = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** A terminal's wall: cream upper storey, a timber eave band, a glazed lower band of lit panes between piers. */
function terminalWall(body: string, trim: string): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0, h = b.y1 - b.y0, y = (f: number) => b.y0 + f * h;
    P.fill(body);
    P.layer(rectPts(b.x0, y(0.88), b.x1, b.y1), PALETTE.timber, { rim: 0.2, depth: 0.5 });                // eave band
    P.layer(rectPts(b.x0, b.y0, b.x1, y(0.12)), PALETTE.rcc, { rim: 0.2, depth: 0.4 });                    // plinth
    const n = Math.max(3, Math.round(w / 4.2)), step = w / n;
    const panes = (g: CanvasRenderingContext2D) => { for (let i = 0; i < n; i++) g.fillRect(b.x0 + i * step + step * 0.12, y(0.2), step * 0.76, y(0.58) - y(0.2)); };
    P.layer(panes, '#34414F', { depth: 0.45, rim: 0.1 });
    P.glow(panes);
    P.layer((g) => { for (let i = 0; i < n; i++) g.fillRect(b.x0 + i * step + step * 0.2, y(0.66), step * 0.6, y(0.8) - y(0.66)); }, trim, { depth: 0.4 }); // clerestory ribbon
    P.felt(0.22);
  };
}
function terminalRoof(color: string, rib: string): Paint {
  return (P: Print) => {
    const b = P.box, w = b.x1 - b.x0, d = b.y1 - b.y0;
    P.fill(color);
    P.layer((g) => { const n = Math.max(4, Math.round(w / 6)); for (let i = 0; i < n; i++) g.fillRect(b.x0 + (i + 0.4) * (w / n), b.y0 + d * 0.04, (w / n) * 0.2, d * 0.92); }, rib, { depth: 0.5 });
    P.layer(rectPts(b.x0 + w * 0.02, b.y0 + d * 0.02, b.x1 - w * 0.02, b.y0 + d * 0.06), PALETTE.timber, { depth: 0.4 });
    P.felt(0.22);
  };
}

const dist2 = (ring: Pt[], p: { x: number; z: number }): number => { let x = 0, z = 0; for (const q of ring) { x += q[0] / ring.length; z += q[1] / ring.length; } return (x - p.x) ** 2 + (z - p.z) ** 2; };

export interface TerminalPiece { node: THREE.Group; fp: ReturnType<typeof foldFootprint> }

/** The terminals and the tower, nearest `from` first (the order they rise in), each a folded card ready to place. */
export function buildTerminalPieces(d: TiaData, paper: PaperTextures, from: { x: number; z: number }): TerminalPiece[] {
  const pieces: { ring: Pt[]; height: number; kind: 'terminal' | 'tower'; name: string }[] = [
    ...d.terminals.map((t) => ({ ring: t.ring, height: Math.max(6, t.height) * 1.3, kind: 'terminal' as const, name: t.name })),
    ...d.towers.map((ring) => ({ ring, height: 22, kind: 'tower' as const, name: 'tower' })),
  ];
  pieces.sort((p, q) => dist2(p.ring, from) - dist2(q.ring, from));
  return pieces.map((p, i) => {
    const fp = foldFootprint(p.ring, p.kind === 'tower' ? 0.5 : 3, p.kind === 'tower' ? 8 : 12);
    const walls = p.kind === 'tower' ? [terminalWall(PALETTE.plaster, PALETTE.marigold)] : [terminalWall(p.name.startsWith('International') ? '#C98F6E' : PALETTE.plaster, PALETTE.flagBlue), terminalWall(PALETTE.plaster, PALETTE.marigold)];
    const node = prismFold(fp.footprint, {
      h: p.height, roof: 'flat', paper, thickness: 0.12, edgeWidth: 0.08, print: { pxPerUnit: 14 }, center: true, seed: 21 + i,
      paints: { wall: walls, roof: terminalRoof(p.kind === 'tower' ? PALETTE.rcc : PALETTE.kraft, p.kind === 'tower' ? PALETTE.timber : PALETTE.brickDeep) },
    });
    return { node, fp };
  });
}
