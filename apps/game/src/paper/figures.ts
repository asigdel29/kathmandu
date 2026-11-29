/**
 * The people of the valley as paper puppets: one set of card shapes drawn five ways (the hero in daura-suruwal and a
 * dhaka topi, a man in a kurta, a youth in jeans and a jacket, a schoolgirl in uniform, a woman in a sari), plus the
 * rider's helmet. Every part is one drawing that is both cut and printed (each fill its own paper layer); frontal
 * parts and their profile twins are drawn here, the builder in puppet.ts hangs them on hinges.
 * Units are metres at the hero's 1.7 m; y up from the part's own base, +x forward on profile parts.
 */
import { D, drawnPiece, mix, shade, type Ctx, type Draw, type Paint, type Pt } from './kit.ts';
import { PALETTE } from './palette.ts';
import type { PuppetKind } from './puppet.ts';

export type Piece = [Pt[], Paint];
type Ink = (c: string, how?: 'print') => string;

export interface FigureSpec {
  kind: PuppetKind;
  /** Height relative to the 1.7 m hero. */
  scale: number;
  skin: string; hair: string; shoe: string;
  top: { kind: 'daura' | 'kurta' | 'jacket' | 'uniform' | 'sari' | 'rider'; base: string; over: string; trim: string; accent: string };
  bottom: { kind: 'suruwal' | 'trousers' | 'jeans' | 'skirt' | 'sari'; color: string; trim: string };
  head: 'topi' | 'short' | 'bun' | 'braid' | 'helmet' | 'grey';
  headColor: string; headTrim: string;
  moustache?: boolean; bindi?: boolean;
  /** Absolute height of the top's hem; the legs get a deeper layer the more of them it covers. */
  hemY: number;
  /** A pack on the back (the hero's shoulder bag, a school bag). */
  bag?: { color: string; trim: string; w: number; h: number };
  /** Share of the walking swing the legs and arms keep (a long drape walks smaller). */
  swingGain: number;
}

const HIP_Y = 0.6, TOP_Y = 1.2;
export const BODY = { hipY: HIP_Y, topY: TOP_Y, shoulderY: 1.14, headY: 1.18, headH: 0.4, hatY: 1.48, legLen: HIP_Y, armLen: 0.54, torsoW: 0.5, torsoD: 0.26 };

const L = { depth: 0.3 }; // the layer lip and shadow, sized for a 1.7 m figure
const piece = (draw: Draw, w: number, h: number, name: string, finish = false): Piece => drawnPiece(draw, { w, h, name, res: 320, simplify: 1.1, finish, layer: L });
const dots = (g: Ctx, pts: Pt[], r: number) => { for (const [x, y] of pts) D.ell(g, x, y, r, r); };

/* ------------------------------------------------------------------------------------------------------- */
/* the specs                                                                                                  */
/* ------------------------------------------------------------------------------------------------------- */

const SKIN_LIGHT = '#E9BE92', SKIN_MID = '#D9A476', SKIN_DEEP = '#C58E62';

export const SPECS: Record<PuppetKind, FigureSpec> = {
  hero: {
    kind: 'hero', scale: 1, skin: SKIN_LIGHT, hair: PALETTE.ink, shoe: PALETTE.timber,
    top: { kind: 'daura', base: PALETTE.plaster, over: '#2F6A9E', trim: PALETTE.brick, accent: PALETTE.gilt },
    bottom: { kind: 'suruwal', color: '#C7BCA0', trim: '#A99C7E' },
    head: 'topi', headColor: PALETTE.marigold, headTrim: PALETTE.brick, moustache: true,
    hemY: 0.42, bag: { color: '#9A7C5E', trim: PALETTE.marigold, w: 0.5, h: 0.33 }, swingGain: 1,
  },
  kurta: {
    kind: 'kurta', scale: 0.99, skin: SKIN_DEEP, hair: '#B8B2A6', shoe: PALETTE.ink,
    top: { kind: 'kurta', base: '#3F7DB3', over: PALETTE.marigold, trim: PALETTE.plaster, accent: PALETTE.gilt },
    bottom: { kind: 'trousers', color: '#B9B09A', trim: '#968D78' },
    head: 'grey', headColor: '#B8B2A6', headTrim: '#8E8A80', moustache: true,
    hemY: 0.34, swingGain: 0.9,
  },
  jeans: {
    kind: 'jeans', scale: 1.02, skin: SKIN_MID, hair: PALETTE.ink, shoe: PALETTE.plaster,
    top: { kind: 'jacket', base: PALETTE.marigold, over: PALETTE.plaster, trim: PALETTE.brickDeep, accent: PALETTE.plaster },
    bottom: { kind: 'jeans', color: '#41587A', trim: '#2F425F' },
    head: 'short', headColor: PALETTE.ink, headTrim: '#4A3B30',
    hemY: 0.5, swingGain: 1.05,
  },
  school: {
    kind: 'school', scale: 0.78, skin: SKIN_MID, hair: PALETTE.ink, shoe: PALETTE.ink,
    top: { kind: 'uniform', base: PALETTE.plaster, over: '#3A5F93', trim: PALETTE.brick, accent: PALETTE.flagBlue },
    bottom: { kind: 'skirt', color: '#3A5F93', trim: '#2C4A78' },
    head: 'braid', headColor: PALETTE.ink, headTrim: PALETTE.brick,
    hemY: 0.46, bag: { color: PALETTE.moss, trim: PALETTE.marigold, w: 0.4, h: 0.33 }, swingGain: 1,
  },
  sari: {
    kind: 'sari', scale: 0.93, skin: SKIN_DEEP, hair: PALETTE.ink, shoe: PALETTE.marigold,
    top: { kind: 'sari', base: PALETTE.brick, over: PALETTE.marigold, trim: PALETTE.gilt, accent: PALETTE.plaster },
    bottom: { kind: 'sari', color: PALETTE.brick, trim: PALETTE.brickDeep },
    head: 'bun', headColor: PALETTE.ink, headTrim: PALETTE.gilt, bindi: true,
    hemY: 0.2, swingGain: 0.7,
  },
  rider: {
    kind: 'rider', scale: 1, skin: SKIN_MID, hair: PALETTE.ink, shoe: PALETTE.ink,
    top: { kind: 'rider', base: '#4B5C74', over: PALETTE.marigold, trim: PALETTE.plaster, accent: PALETTE.marigold },
    bottom: { kind: 'jeans', color: '#3C4B66', trim: '#2B374D' },
    head: 'helmet', headColor: PALETTE.ink, headTrim: PALETTE.marigold,
    hemY: 0.52, swingGain: 1,
  },
};

/* ------------------------------------------------------------------------------------------------------- */
/* the torso                                                                                                  */
/* ------------------------------------------------------------------------------------------------------- */

/** The top, seen from the front: x -0.25..0.25, y 0 (hem) .. h (shoulders). */
export function torsoFront(s: FigureSpec): Piece {
  const h = TOP_Y - s.hemY, t = s.top, W = BODY.torsoW / 2;
  return piece((g, ink) => {
    g.fillStyle = ink(t.base); D.rect(g, -W, 0, 2 * W, h, 0.08);
    if (t.kind === 'daura') {
      // the waistcoat over the long shirt: a V at the neck, gilt buttons, a brick hem border, a strap across the chest
      g.fillStyle = ink(t.over); D.poly(g, [[-W, 0.16], [W, 0.16], [W, h - 0.04], [0.11, h], [0.03, h - 0.24], [-0.03, h - 0.24], [-0.11, h], [-W, h - 0.04]]);
      g.fillStyle = ink(t.trim); D.rect(g, -W, 0, 2 * W, 0.05);
      g.fillStyle = ink(shade(t.over, -0.18)); D.rect(g, -W, 0.16, 2 * W, 0.035);
      g.fillStyle = ink('#9A7C5E'); D.poly(g, [[-0.15, h], [-0.07, h], [W, 0.34], [W, 0.24]]);
      g.fillStyle = ink(PALETTE.marigold, 'print'); D.poly(g, [[-0.115, h - 0.02], [-0.095, h - 0.02], [0.23, 0.30], [0.23, 0.27]]);
      g.fillStyle = ink(t.accent, 'print'); dots(g, [[0, h - 0.32], [0, h - 0.43], [0, h - 0.54], [0, h - 0.65]], 0.017);
      dots(g, [-0.2, -0.1, 0, 0.1, 0.2].map((x) => [x, 0.025] as Pt), 0.012);
    } else if (t.kind === 'kurta') {
      // a long kurta: a placket with buttons, a marigold shawl over one shoulder, a cream hem band
      g.fillStyle = ink(t.trim); D.rect(g, -0.025, 0.1, 0.05, h - 0.2); D.rect(g, -W, 0, 2 * W, 0.045);
      g.fillStyle = ink(t.over); D.poly(g, [[-W, h - 0.04], [-0.02, h], [W, 0.3], [W, 0.2], [-0.02, h - 0.2]]);
      g.fillStyle = ink(shade(t.over, -0.2), 'print'); for (let i = 0; i < 4; i++) D.rect(g, 0.0 + i * 0.065 - 0.12, 0.2 + i * 0.1 - 0.03, 0.03, 0.025);
      g.fillStyle = ink(t.accent, 'print'); dots(g, [[0, 0.28], [0, 0.4], [0, 0.52]], 0.014);
    } else if (t.kind === 'jacket') {
      // a zipped jacket over a cream hoodie: hood, a zip, two pockets, a rib hem, a stripe at the chest
      g.fillStyle = ink(t.over); D.rect(g, -0.17, h - 0.2, 0.34, 0.2, 0.08);
      g.fillStyle = ink(t.base); D.poly(g, [[-W, 0.07], [W, 0.07], [W, h - 0.03], [0.14, h], [0.02, h - 0.17], [-0.02, h - 0.17], [-0.14, h], [-W, h - 0.03]]);
      g.fillStyle = ink(t.trim); D.rect(g, -W, 0, 2 * W, 0.07);
      g.fillStyle = ink(t.accent, 'print'); D.rect(g, -W, h * 0.55, 2 * W, 0.04);
      g.fillStyle = ink(shade(t.base, -0.2), 'print'); D.rect(g, -0.012, 0.07, 0.024, h - 0.24); D.rect(g, -0.2, 0.12, 0.13, 0.12, 0.03); D.rect(g, 0.07, 0.12, 0.13, 0.12, 0.03);
    } else if (t.kind === 'uniform') {
      // a white shirt under a blue pinafore with a brick tie: the school colours
      g.fillStyle = ink(t.over); D.rect(g, -W, 0, 2 * W, h * 0.62, 0.05);
      g.fillStyle = ink(shade(t.over, -0.15)); D.rect(g, -W, h * 0.55, 2 * W, 0.035);
      g.fillStyle = ink(t.base); D.poly(g, [[-0.09, h], [0.09, h], [0.03, h * 0.62], [-0.03, h * 0.62]]);
      g.fillStyle = ink(t.trim); D.poly(g, [[-0.035, h * 0.88], [0.035, h * 0.88], [0.05, h * 0.5], [0, h * 0.4], [-0.05, h * 0.5]]);
      g.fillStyle = ink(t.accent); D.rect(g, -W, 0, 2 * W, 0.04);
      g.fillStyle = ink(t.accent, 'print'); dots(g, [[-0.14, h * 0.4], [0.14, h * 0.4]], 0.016);
    } else if (t.kind === 'sari') {
      // a blouse and a pleated drape: a marigold border, gilt dots, the loose end (pallu) across the chest
      g.fillStyle = ink(t.over); D.rect(g, -W, 0, 2 * W, 0.07); D.rect(g, -W, 0.12, 2 * W, 0.04);
      g.fillStyle = ink(shade(t.base, -0.18)); for (let i = 0; i < 5; i++) D.rect(g, -0.22 + i * 0.1, 0.05, 0.035, 0.22);
      g.fillStyle = ink(t.over); D.poly(g, [[-W, h * 0.58], [W, h * 0.58], [W, h - 0.03], [0.1, h], [-0.1, h], [-W, h - 0.03]]);
      g.fillStyle = ink(t.base); D.poly(g, [[-0.2, h], [-0.08, h], [W, 0.3], [W, 0.16], [0.14, 0.16]]);
      g.fillStyle = ink(t.trim, 'print'); dots(g, [[0.1, 0.4], [0.17, 0.3], [-0.1, 0.1], [0.0, 0.09], [0.12, 0.1]], 0.016);
    } else {
      // rider: a padded jacket with a reflective stripe
      g.fillStyle = ink(t.over); D.rect(g, -W, h * 0.45, 2 * W, 0.06); D.rect(g, -W, 0, 2 * W, 0.05);
      g.fillStyle = ink(shade(t.base, -0.2), 'print'); D.rect(g, -0.012, 0, 0.024, h);
    }
  }, 2 * W, h, `${s.kind} top`);
}

/** The top's back: a plain waistcoat or coat back (the front's colours without the buttons and the strap). */
export function torsoBack(s: FigureSpec): Paint {
  const t = s.top, h = TOP_Y - s.hemY, W = BODY.torsoW / 2;
  return (P) => {
    P.fill(t.kind === 'daura' ? t.over : t.kind === 'uniform' ? t.base : t.kind === 'sari' ? t.base : t.base);
    P.layer([[-W, 0], [W, 0], [W, h * 0.2], [-W, h * 0.2]], t.kind === 'daura' ? t.base : t.trim, { depth: 0.3 });
    P.layer([[-0.02, 0.1], [0.02, 0.1], [0.02, h - 0.1], [-0.02, h - 0.1]], shade(t.kind === 'daura' ? t.over : t.base, -0.2), { depth: 0.2 });
    if (t.kind === 'uniform') P.layer([[-W, h * 0.55], [W, h * 0.55], [W, h * 0.6], [-W, h * 0.6]], t.over, { depth: 0.2 });
    P.felt(0.2);
  };
}

/** The torso in profile: x -0.13..0.13 (forward +x). */
export function torsoSide(s: FigureSpec): Piece {
  const h = TOP_Y - s.hemY, t = s.top, d = BODY.torsoD / 2;
  return piece((g, ink) => {
    g.fillStyle = ink(shade(t.base, -0.05)); D.rect(g, -d, 0, 2 * d, h, 0.06);
    if (t.kind === 'daura') {
      g.fillStyle = ink(shade(t.over, -0.05)); D.rect(g, -d, 0.16, 2 * d, h - 0.2);
      g.fillStyle = ink(t.trim); D.rect(g, -d, 0, 2 * d, 0.05);
      g.fillStyle = ink(shade(t.over, -0.3), 'print'); D.rect(g, -0.015, 0.18, 0.03, h - 0.3); D.ell(g, 0.0, h - 0.26, 0.05, 0.05);
    } else if (t.kind === 'sari') {
      g.fillStyle = ink(t.over); D.rect(g, -d, 0, 2 * d, 0.07);
      g.fillStyle = ink(shade(t.base, -0.18)); for (let i = 0; i < 3; i++) D.rect(g, -0.1 + i * 0.08, 0.05, 0.03, 0.22);
    } else if (t.kind === 'uniform') {
      g.fillStyle = ink(t.over); D.rect(g, -d, 0, 2 * d, h * 0.6, 0.04);
      g.fillStyle = ink(t.accent); D.rect(g, -d, 0, 2 * d, 0.04);
    } else {
      g.fillStyle = ink(t.trim); D.rect(g, -d, 0, 2 * d, 0.05);
      g.fillStyle = ink(shade(t.base, -0.2), 'print'); D.rect(g, -0.012, 0.06, 0.024, h - 0.12);
    }
  }, 2 * d, h, `${s.kind} top side`);
}

/* ------------------------------------------------------------------------------------------------------- */
/* legs and arms                                                                                              */
/* ------------------------------------------------------------------------------------------------------- */

/** A leg from the front: x -0.085..0.085, y 0 (sole) .. 0.6 (hip). */
export function legFront(s: FigureSpec, side: number): Piece {
  const b = s.bottom, h = BODY.legLen;
  return piece((g, ink) => {
    const col = b.kind === 'skirt' ? mix(b.color, s.skin, 0.0) : b.color;
    g.fillStyle = ink(col); D.rect(g, -0.075, 0.1, 0.15, h - 0.1, 0.04);
    if (b.kind === 'skirt' || b.kind === 'sari') { g.fillStyle = ink(b.trim); D.rect(g, -0.085, 0.16, 0.17, 0.05); }
    if (b.kind === 'suruwal') { g.fillStyle = ink(b.trim); D.rect(g, -0.07, 0.11, 0.14, 0.05); D.rect(g, -0.085, 0.3, 0.17, 0.03); }
    if (b.kind === 'jeans') { g.fillStyle = ink(b.trim); D.rect(g, -0.075, 0.1, 0.15, 0.035); D.rect(g, side * 0.02 - 0.012, 0.3, 0.024, 0.28); }
    g.fillStyle = ink(s.shoe); D.rect(g, -0.085, 0, 0.17, 0.12, 0.05);
    g.fillStyle = ink(shade(s.shoe, 0.25), 'print'); D.rect(g, -0.07, 0.085, 0.14, 0.02);
  }, 0.17, h, `${s.kind} leg`);
}

/** A leg in profile: x -0.17..0.17 with the toe forward (+x). */
export function legSide(s: FigureSpec): Piece {
  const b = s.bottom, h = BODY.legLen;
  return piece((g, ink) => {
    g.fillStyle = ink(shade(b.color, -0.07)); D.rect(g, -0.1, 0.1, 0.17, h - 0.1, 0.04);
    if (b.kind === 'skirt' || b.kind === 'sari') { g.fillStyle = ink(b.trim); D.rect(g, -0.1, 0.16, 0.17, 0.05); }
    if (b.kind === 'suruwal') { g.fillStyle = ink(b.trim); D.rect(g, -0.1, 0.11, 0.17, 0.05); D.rect(g, -0.1, 0.3, 0.17, 0.03); }
    if (b.kind === 'jeans') { g.fillStyle = ink(b.trim); D.rect(g, -0.1, 0.1, 0.17, 0.035); }
    g.fillStyle = ink(s.shoe); D.poly(g, [[-0.1, 0], [0.17, 0], [0.17, 0.05], [0.09, 0.12], [-0.08, 0.13], [-0.11, 0.07]]);
    g.fillStyle = ink(shade(s.shoe, 0.25), 'print'); D.rect(g, -0.08, 0.012, 0.24, 0.018);
  }, 0.3, h, `${s.kind} leg side`);
}

/** An arm from the front: x -0.07..0.07, y 0 (hand) .. 0.54 (shoulder). */
export function armFront(s: FigureSpec, profile: boolean): Piece {
  const t = s.top, h = BODY.armLen, sleeve = t.kind === 'daura' ? t.base : t.kind === 'sari' ? t.over : t.kind === 'jacket' ? t.base : t.kind === 'uniform' ? t.base : t.base;
  return piece((g, ink) => {
    g.fillStyle = ink(profile ? shade(sleeve, -0.06) : sleeve); D.rect(g, -0.07, 0.1, 0.14, h - 0.1, 0.06);
    g.fillStyle = ink(t.kind === 'jacket' ? t.trim : t.kind === 'daura' ? t.trim : t.accent); D.rect(g, -0.07, 0.1, 0.14, 0.045);
    g.fillStyle = ink(s.skin); D.ell(g, 0, 0.065, 0.065, 0.065);
    if (t.kind === 'sari') { g.fillStyle = ink(t.trim, 'print'); dots(g, [[0, 0.18], [0, 0.26]], 0.012); }
  }, 0.14, h, `${s.kind} arm`);
}

/* ------------------------------------------------------------------------------------------------------- */
/* the head                                                                                                   */
/* ------------------------------------------------------------------------------------------------------- */

/** The face from the front: x -0.2..0.2, y 0 (chin) .. 0.4. Big toy head, a plain readable face. */
export function faceFront(s: FigureSpec): Piece {
  return piece((g, ink) => {
    g.fillStyle = ink(s.skin); D.ell(g, 0, 0.2, 0.19, 0.2);
    // the ears and the hair framing the face
    g.fillStyle = ink(shade(s.skin, -0.08)); D.ell(g, -0.19, 0.19, 0.03, 0.045); D.ell(g, 0.19, 0.19, 0.03, 0.045);
    if (s.head !== 'topi' && s.head !== 'helmet') { g.fillStyle = ink(s.hair); D.rect(g, -0.19, 0.3, 0.38, 0.1, 0.05); }
    if (s.head === 'braid') { g.fillStyle = ink(s.hair); D.rect(g, -0.2, 0.18, 0.04, 0.2, 0.02); D.rect(g, 0.16, 0.18, 0.04, 0.2, 0.02); }
    if (s.head === 'helmet') { g.fillStyle = ink(s.headColor); D.rect(g, -0.2, 0.28, 0.4, 0.12, 0.06); g.fillStyle = ink(s.headTrim); D.rect(g, -0.2, 0.28, 0.4, 0.03); }
    if (s.head === 'topi') { g.fillStyle = ink(s.hair); D.rect(g, -0.19, 0.31, 0.38, 0.07, 0.03); }
    const dark = '#2A1A12';
    g.fillStyle = ink(dark, 'print');
    D.ell(g, -0.075, 0.2, 0.026, 0.033); D.ell(g, 0.075, 0.2, 0.026, 0.033);               // eyes
    D.rect(g, -0.115, 0.255, 0.075, 0.016, 0.006); D.rect(g, 0.04, 0.255, 0.075, 0.016, 0.006);   // brows
    if (s.moustache) { D.poly(g, [[-0.07, 0.115], [0, 0.125], [0.07, 0.115], [0.055, 0.092], [0, 0.1], [-0.055, 0.092]]); }
    g.fillStyle = ink('#8A3A2A', 'print'); D.rect(g, -0.04, 0.062, 0.08, 0.016, 0.008);      // mouth
    g.fillStyle = ink('#E08A6A', 'print'); D.ell(g, -0.12, 0.13, 0.028, 0.02); D.ell(g, 0.12, 0.13, 0.028, 0.02);   // cheeks
    if (s.bindi) { g.fillStyle = ink(PALETTE.brick, 'print'); D.ell(g, 0, 0.275, 0.014, 0.014); }
    if (s.kind === 'kurta') { g.fillStyle = ink('#8E8A80', 'print'); D.rect(g, -0.12, 0.11, 0.24, 0.012, 0.005); }
  }, 0.46, 0.42, `${s.kind} face`);
}

/** The back of the head: hair all over (and the topi's or helmet's own back is a separate card). */
export function headBack(s: FigureSpec): Paint {
  return (P) => { P.fill(s.hair); P.layer([[-0.18, 0.02], [0.18, 0.02], [0.14, 0.2], [-0.14, 0.2]], shade(s.hair, 0.12), { depth: 0.3 }); P.felt(0.2); };
}

/** The head in profile: x -0.2..0.2, nose and face forward (+x), hair over the back half. */
export function headSide(s: FigureSpec): Piece {
  return piece((g, ink) => {
    g.fillStyle = ink(shade(s.skin, -0.04)); D.ell(g, 0, 0.2, 0.17, 0.2); D.poly(g, [[0.13, 0.19], [0.2, 0.15], [0.14, 0.12]]);   // face and a nose
    g.fillStyle = ink(s.hair); D.ell(g, -0.07, 0.24, 0.12, 0.17);
    g.fillStyle = ink(shade(s.skin, -0.16), 'print'); D.ell(g, -0.01, 0.17, 0.035, 0.05);   // the ear
    g.fillStyle = ink('#2A1A12', 'print'); D.ell(g, 0.1, 0.22, 0.02, 0.028);
    if (s.head === 'bun') { g.fillStyle = ink(s.hair); D.ell(g, -0.15, 0.31, 0.06, 0.06); g.fillStyle = ink(s.headTrim, 'print'); D.rect(g, -0.185, 0.3, 0.05, 0.02); }
    if (s.head === 'braid') { g.fillStyle = ink(s.hair); D.rect(g, -0.19, 0.0, 0.07, 0.3, 0.03); g.fillStyle = ink(s.headTrim); D.rect(g, -0.19, 0.0, 0.07, 0.035); }
    if (s.head === 'helmet') { g.fillStyle = ink(s.headColor); D.ell(g, -0.01, 0.27, 0.19, 0.13); g.fillStyle = ink(s.headTrim); D.rect(g, -0.19, 0.26, 0.38, 0.03); }
    if (s.moustache) { g.fillStyle = ink('#2A1A12', 'print'); D.rect(g, 0.1, 0.11, 0.07, 0.02, 0.008); }
  }, 0.54, 0.42, `${s.kind} head side`);
}

/** The topi (or cap) from the front: x -0.21..0.21, y 0 .. 0.22. A dhaka: marigold crown, brick and cream diamonds, a dark band. */
export function hatFront(s: FigureSpec): Piece | null {
  if (s.head !== 'topi' && s.head !== 'helmet') return null;
  if (s.head === 'helmet') {
    return piece((g, ink) => {
      g.fillStyle = ink(s.headColor); D.poly(g, Array.from({ length: 25 }, (_, i) => [Math.cos(Math.PI * i / 24) * 0.21, Math.sin(Math.PI * i / 24) * 0.19] as Pt));
      g.fillStyle = ink(s.headTrim); D.rect(g, -0.04, 0, 0.08, 0.19); D.rect(g, -0.21, 0.0, 0.42, 0.05);
      g.fillStyle = ink('#6B5A4C', 'print'); D.rect(g, -0.15, 0.1, 0.3, 0.05, 0.02);
    }, 0.42, 0.22, `${s.kind} helmet`);
  }
  return piece((g, ink) => {
    g.fillStyle = ink(s.headColor); D.poly(g, [[-0.19, 0], [0.19, 0], [0.21, 0.15], [0.17, 0.215], [-0.17, 0.215], [-0.21, 0.15]]);
    g.fillStyle = ink(shade(s.headColor, -0.28)); D.rect(g, -0.2, 0, 0.4, 0.05);
    g.fillStyle = ink(s.headTrim);
    for (let i = 0; i < 4; i++) { const x = -0.135 + i * 0.09; D.poly(g, [[x, 0.1], [x + 0.045, 0.145], [x, 0.19], [x - 0.045, 0.145]]); }
    g.fillStyle = ink(PALETTE.plaster, 'print'); dots(g, [-0.135, -0.045, 0.045, 0.135].map((x) => [x, 0.145] as Pt), 0.014);
    g.fillStyle = ink(PALETTE.plaster, 'print'); dots(g, [-0.18, -0.09, 0, 0.09, 0.18].map((x) => [x, 0.025] as Pt), 0.011);
  }, 0.42, 0.22, `${s.kind} topi`);
}

/** The topi (or helmet) in profile: x -0.2..0.2, crown higher at the front. */
export function hatSide(s: FigureSpec): Piece | null {
  if (s.head !== 'topi' && s.head !== 'helmet') return null;
  if (s.head === 'helmet') return null; // the helmet's profile is drawn on the head's side card
  return piece((g, ink) => {
    g.fillStyle = ink(shade(s.headColor, -0.06)); D.poly(g, [[-0.18, 0], [0.18, 0], [0.2, 0.12], [0.18, 0.215], [-0.1, 0.17], [-0.18, 0.1]]);
    g.fillStyle = ink(shade(s.headColor, -0.3)); D.rect(g, -0.19, 0, 0.38, 0.05);
    g.fillStyle = ink(s.headTrim); for (let i = 0; i < 3; i++) { const x = -0.1 + i * 0.1; D.poly(g, [[x, 0.09], [x + 0.045, 0.13], [x, 0.17], [x - 0.045, 0.13]]); }
    g.fillStyle = ink(PALETTE.plaster, 'print'); dots(g, [-0.1, 0, 0.1].map((x) => [x, 0.13] as Pt), 0.012);
  }, 0.4, 0.22, `${s.kind} topi side`);
}

/* ------------------------------------------------------------------------------------------------------- */
/* a pack on the back                                                                                         */
/* ------------------------------------------------------------------------------------------------------- */

export function bagFront(s: FigureSpec): Piece | null {
  const b = s.bag; if (!b) return null;
  return piece((g, ink) => {
    g.fillStyle = ink(b.color); D.rect(g, -b.w / 2, 0, b.w, b.h, 0.06);
    g.fillStyle = ink(shade(b.color, -0.12)); D.rect(g, -b.w / 2, b.h * 0.52, b.w, b.h * 0.48, 0.06);          // the flap
    g.fillStyle = ink(b.trim); D.rect(g, -b.w / 2, b.h * 0.5, b.w, 0.045);
    g.fillStyle = ink(PALETTE.plaster, 'print'); dots(g, [-b.w * 0.3, -b.w * 0.1, b.w * 0.1, b.w * 0.3].map((x) => [x, b.h * 0.76] as Pt), 0.017);
    g.fillStyle = ink(shade(b.color, 0.2), 'print'); D.rect(g, -0.025, b.h * 0.36, 0.05, 0.05, 0.01);
  }, b.w, b.h, `${s.kind} bag`);
}

export function bagSide(s: FigureSpec): Piece | null {
  const b = s.bag; if (!b) return null;
  return piece((g, ink) => {
    g.fillStyle = ink(shade(b.color, -0.08)); D.rect(g, -0.07, 0, 0.14, b.h, 0.04);
    g.fillStyle = ink(b.trim); D.rect(g, -0.07, b.h * 0.5, 0.14, 0.04);
  }, 0.14, b.h, `${s.kind} bag side`);
}
