/**
 * The valley's creatures and flyers as cards: the pigeon (body and wing cards, so it can perch and take off), the street
 * dog (standing and lying), the cow, the kite. Each is a printed card with the project's cut edge; the code that moves
 * them is life.ts.
 */
import * as THREE from 'three';
import { draw2 } from '../lib/paperkit-2d.js';
import { card, CONTACT, DEPTH, EDGE, INK, mounted, rngOf, THICK, type BuildCtx, type G, type Paint, type Pt, type Print } from './ink.ts';
import { drawnPiece } from './street.ts';

type Ink = (c: string, how?: 'print') => string;

// ---- pigeon ----------------------------------------------------------------------------------------------------------

/** The pigeon body in profile, head to +x, feet on y = 0, chunky and toy-scaled (about half a metre). */
export const PIGEON_BODY: Pt[] = [[-0.34, 0.12], [-0.26, 0.03], [0.12, 0.0], [0.2, 0.08], [0.26, 0.2], [0.34, 0.32], [0.4, 0.44], [0.37, 0.54], [0.27, 0.56], [0.21, 0.47], [0.14, 0.38], [-0.08, 0.36], [-0.28, 0.28], [-0.4, 0.17]];
/** The wing: hinged at its root on y = 0, 0.6 m out along +y. */
export const PIGEON_WING: Pt[] = [[-0.11, 0], [0.11, 0], [0.2, 0.22], [0.19, 0.5], [0.07, 0.63], [-0.06, 0.61], [-0.17, 0.42], [-0.2, 0.18]];

export function buildPigeonBody(ctx: BuildCtx): THREE.Object3D {
  const paint: Paint = (P: Print) => {
    P.fill('#7C8494'); P.felt(0.7);
    P.layer([[-0.4, 0.18], [-0.28, 0.3], [0.1, 0.38], [0.04, 0.12], [-0.22, 0.06]], '#5E6676', { depth: DEPTH * 0.7 });          // the folded wing
    P.layer([[-0.3, 0.2], [0.02, 0.3], [0.0, 0.25], [-0.26, 0.15]], INK.plaster, { depth: DEPTH * 0.5 });                         // its pale bar
    P.layer([[0.2, 0.34], [0.33, 0.4], [0.3, 0.5], [0.2, 0.46]], '#5E8A78', { depth: DEPTH * 0.5 });                              // the neck's green sheen
    P.layer([[0.36, 0.5], [0.47, 0.47], [0.38, 0.43]], INK.marigold, { depth: DEPTH * 0.4 });                                      // the beak
    P.layer((g) => { g.beginPath(); g.arc(0.31, 0.5, 0.025, 0, Math.PI * 2); g.fill(); }, INK.ink, { depth: DEPTH * 0.3, shadow: 0.2 });
    P.layer((g) => { g.fillRect(-0.04, 0, 0.035, 0.09); g.fillRect(0.06, 0, 0.035, 0.09); }, INK.brick, { depth: DEPTH * 0.3, shadow: 0.2 });   // pink feet
  };
  return card(PIGEON_BODY, paint, ctx, { pxPerUnit: 260, thickness: THICK * 0.7, edgeWidth: EDGE * 0.55, contact: { ...CONTACT, height: 0.2, amount: 0.1 } });
}

export function buildPigeonWing(ctx: BuildCtx): THREE.Object3D {
  const paint: Paint = (P: Print) => {
    P.fill('#6C7487'); P.felt(0.7);
    P.layer([[-0.2, 0.3], [0.2, 0.3], [0.19, 0.5], [0.07, 0.63], [-0.06, 0.61], [-0.17, 0.42]], '#515968', { depth: DEPTH * 0.6 });
    P.layer([[-0.2, 0.16], [0.2, 0.16], [0.2, 0.24], [-0.2, 0.24]], INK.plaster, { depth: DEPTH * 0.5 });
  };
  return card(PIGEON_WING, paint, ctx, { ...mounted, pxPerUnit: 260, thickness: THICK * 0.5, edgeWidth: EDGE * 0.5 });
}

// ---- dog ---------------------------------------------------------------------------------------------------------------

const DOGS: { coat: string; patch: string; ear: string }[] = [
  { coat: '#C9934E', patch: '#E8D2A8', ear: '#8A5A2E' },
  { coat: '#E4D6B8', patch: '#B07A3C', ear: '#7A5230' },
  { coat: '#6E5A48', patch: '#C9A56A', ear: '#3E3128' },
];

/** A street dog on its feet, in profile, head to +x: about a metre long. */
export function buildDog(ctx: BuildCtx): THREE.Object3D {
  const d = DOGS[ctx.variant % 3]!;
  const draw = (g: G, ink: Ink) => {
    g.fillStyle = ink(d.ear); draw2.poly(g, [[-0.5, 0.52], [-0.62, 0.7], [-0.7, 0.6], [-0.52, 0.42]]);                          // the tail, up and curled
    g.fillStyle = ink(d.coat); draw2.ell(g, -0.05, 0.5, 0.5, 0.26);                                                            // the body
    g.fillStyle = ink(d.coat); draw2.rect(g, -0.42, 0.0, 0.22, 0.4, 0.07); draw2.rect(g, -0.18, 0.0, 0.2, 0.34, 0.07); draw2.rect(g, 0.14, 0.0, 0.2, 0.34, 0.07); draw2.rect(g, 0.34, 0.0, 0.22, 0.4, 0.07);   // four stub legs
    g.fillStyle = ink(d.patch); draw2.ell(g, 0.1, 0.42, 0.3, 0.13);                                                            // a pale flank
    g.fillStyle = ink(d.coat); draw2.ell(g, 0.52, 0.68, 0.22, 0.2);                                                            // the head
    g.fillStyle = ink(d.patch); draw2.ell(g, 0.68, 0.62, 0.15, 0.1);                                                           // the muzzle
    g.fillStyle = ink(d.ear); draw2.poly(g, [[0.42, 0.8], [0.5, 0.97], [0.58, 0.8]]);                                          // an ear
    g.fillStyle = ink(INK.marigold); draw2.rect(g, 0.32, 0.55, 0.12, 0.09, 0.03);                                              // a marigold ribbon, a neighbour's gift
    g.fillStyle = ink(INK.ink, 'print'); draw2.ell(g, 0.6, 0.72, 0.028, 0.028); draw2.ell(g, 0.8, 0.66, 0.035, 0.03);
  };
  const [pts, paint] = drawnPiece(draw, 1.9, 1.1, ctx.seed, 130);
  return card(pts, paint, ctx, { pxPerUnit: 130, thickness: THICK * 0.9, edgeWidth: EDGE * 0.8 });
}

/** The same dog lying down, head on its paws. */
export function buildDogLying(ctx: BuildCtx): THREE.Object3D {
  const d = DOGS[ctx.variant % 3]!;
  const draw = (g: G, ink: Ink) => {
    g.fillStyle = ink(d.ear); draw2.ell(g, -0.62, 0.12, 0.25, 0.09);                                                           // the tail along the ground
    g.fillStyle = ink(d.coat); draw2.ell(g, -0.1, 0.25, 0.52, 0.24);                                                           // the body
    g.fillStyle = ink(d.patch); draw2.ell(g, -0.05, 0.2, 0.3, 0.1);
    g.fillStyle = ink(d.coat); draw2.ell(g, 0.5, 0.32, 0.2, 0.18);                                                             // the head
    g.fillStyle = ink(d.patch); draw2.rect(g, 0.4, 0.0, 0.5, 0.15, 0.06);                                                      // the paws
    g.fillStyle = ink(d.ear); draw2.poly(g, [[0.4, 0.44], [0.47, 0.6], [0.55, 0.44]]);
    g.fillStyle = ink(INK.ink, 'print'); draw2.ell(g, 0.58, 0.37, 0.025, 0.02); draw2.ell(g, 0.7, 0.3, 0.032, 0.028);
  };
  const [pts, paint] = drawnPiece(draw, 1.9, 0.8, ctx.seed + 1, 130);
  return card(pts, paint, ctx, { pxPerUnit: 130, thickness: THICK * 0.9, edgeWidth: EDGE * 0.8 });
}

// ---- cow -----------------------------------------------------------------------------------------------------------------

/** A cow standing in the road, in profile, head to +x: two metres long, a hump, a garland. */
export function buildCow(ctx: BuildCtx): THREE.Object3D {
  const draw = (g: G, ink: Ink) => {
    const R = rngOf(ctx.seed);
    g.fillStyle = ink('#D9CBB0'); draw2.rect(g, -1.12, 0.45, 0.2, 0.62, 0.07);                                                    // the tail
    g.fillStyle = ink('#9A6A44'); draw2.ell(g, -1.02, 0.5, 0.17, 0.2);
    g.fillStyle = ink('#E9DFC6'); draw2.ell(g, -0.1, 0.95, 0.85, 0.46);                                                         // the body
    g.fillStyle = ink('#E9DFC6'); draw2.ell(g, 0.45, 1.3, 0.3, 0.26);                                                           // the hump
    g.fillStyle = ink('#E9DFC6'); draw2.rect(g, -0.78, 0.0, 0.3, 0.75, 0.09); draw2.rect(g, -0.42, 0.0, 0.28, 0.7, 0.09); draw2.rect(g, 0.32, 0.0, 0.28, 0.7, 0.09); draw2.rect(g, 0.62, 0.0, 0.3, 0.75, 0.09);  // four legs
    g.fillStyle = ink('#9A6A44'); draw2.ell(g, -0.3, 1.05, 0.38, 0.22); draw2.ell(g, 0.3, 0.75, 0.2, 0.15);                     // brown patches
    g.fillStyle = ink('#E9DFC6'); draw2.ell(g, 1.02, 1.0, 0.3, 0.24);                                                           // the head
    g.fillStyle = ink('#C9A08A'); draw2.ell(g, 1.22, 0.92, 0.14, 0.1);                                                          // the muzzle
    g.fillStyle = ink('#9A6A44'); draw2.poly(g, [[0.85, 1.08], [0.72, 0.98], [0.78, 0.9], [0.92, 0.98]]);                       // an ear
    g.fillStyle = ink(INK.plaster); draw2.poly(g, [[0.92, 1.18], [0.98, 1.4], [1.06, 1.2]]);                                    // a chunky horn
    g.fillStyle = ink(INK.marigold); for (let i = 0; i < 6; i++) draw2.ell(g, 0.62 + i * 0.04 - Math.sin(i * 0.6) * 0.0, 1.18 - i * 0.1 - R() * 0.02, 0.09, 0.09);   // a marigold garland on the neck
    g.fillStyle = ink(INK.marigoldLight); for (let i = 0; i < 3; i++) draw2.ell(g, 0.68 + i * 0.05, 1.12 - i * 0.18, 0.06, 0.06);
    g.fillStyle = ink('#C0432E'); draw2.ell(g, 1.04, 1.12, 0.035, 0.05);                                                         // the tika
    g.fillStyle = ink(INK.ink, 'print'); draw2.ell(g, 1.05, 1.04, 0.03, 0.03);
  };
  const [pts, paint] = drawnPiece(draw, 2.9, 1.7, ctx.seed, 100);
  return card(pts, paint, ctx, { pxPerUnit: 100, thickness: THICK, edgeWidth: EDGE });
}

// ---- kite ------------------------------------------------------------------------------------------------------------------

const KITE_COLORS = [[INK.marigold, INK.flagBlue], [INK.flagRed, INK.flagWhite], [INK.flagBlue, INK.marigoldLight], [INK.flagGreen, INK.flagYellow]] as const;

/** A kite: a diamond of coloured quarters, with a tail of three bows (a group of cards, hung from its string end). */
export function buildKite(ctx: BuildCtx): THREE.Group {
  const [a, b] = KITE_COLORS[ctx.variant % 4]!, w = 0.9, h = 1.15;
  const diamond: Pt[] = [[0, h / 2], [w / 2, 0.08], [0, -h / 2], [-w / 2, 0.08]];
  const paint: Paint = (P) => {
    P.fill(a); P.felt(0.4);
    P.layer([[0, h / 2], [w / 2, 0.08], [0, 0.08]], b, { depth: DEPTH * 0.6 });
    P.layer([[0, -h / 2], [-w / 2, 0.08], [0, 0.08]], b, { depth: DEPTH * 0.6 });
    P.layer([[-0.05, h / 2 - 0.05], [0.05, h / 2 - 0.05], [0.05, -h / 2 + 0.05], [-0.05, -h / 2 + 0.05]], INK.plaster, { depth: DEPTH * 0.5 });
    P.layer([[-w / 2 + 0.06, 0.03], [w / 2 - 0.06, 0.03], [w / 2 - 0.06, 0.13], [-w / 2 + 0.06, 0.13]], INK.plaster, { depth: DEPTH * 0.5 });
  };
  const g = new THREE.Group();
  g.add(card(diamond, paint, ctx, { ...mounted, pxPerUnit: 180, thickness: THICK * 0.4, edgeWidth: EDGE * 0.6 }));
  for (let i = 0; i < 3; i++) {
    const bow: Pt[] = [[-0.16, 0], [0.16, 0], [0.04, 0.1], [0.16, 0.2], [-0.16, 0.2], [-0.04, 0.1]];
    const m = card(bow, (P) => { P.fill(i % 2 ? b : a); P.felt(0.3); }, ctx, { ...mounted, pxPerUnit: 200, thickness: THICK * 0.3, edgeWidth: EDGE * 0.5, seed: ctx.seed + i });
    m.position.set(Math.sin(i * 1.7) * 0.08, -h / 2 - 0.12 - i * 0.32, 0.0);
    g.add(m);
  }
  return g;
}


/** How the street builds each of its creatures: the seed and variant of its prints (the print worker builds them the same way). */
export function buildCreature(name: 'dog' | 'dogLying' | 'cow', paper: BuildCtx['paper']): THREE.Object3D {
  switch (name) {
    case 'dog': return buildDog({ paper, seed: 201, variant: 1 });
    case 'dogLying': return buildDogLying({ paper, seed: 202, variant: 1 });
    case 'cow': return buildCow({ paper, seed: 211, variant: 0 });
  }
}

/** The street's pigeons and kites: how many there are (life.ts builds them with these seeds, one print each). */
export const STREET_PIGEONS = 12;
export const STREET_KITES = 4;

/** The pigeons' and kites' cards as the street builds them (the print worker runs this to draw them; life.ts then only assembles). */
export function buildStreetFlyers(paper: BuildCtx['paper']): void {
  const base = { paper, seed: 1, variant: 0 };
  for (let i = 0; i < STREET_PIGEONS; i++) { const c = { ...base, seed: 90 + i, variant: i }; buildPigeonBody(c); buildPigeonWing(c); }
  for (let i = 0; i < STREET_KITES; i++) buildKite({ ...base, seed: 140 + i, variant: i });
}
