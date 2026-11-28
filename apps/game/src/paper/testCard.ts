/**
 * `?test`: the material check (workflow step 2 of the paper skill). A few printed cards standing on a printed patch of
 * the valley page, under the spec's day light and lens: a Newari house front (brick, a carved timber window, a
 * marigold garland over the door, a kraft tile roof), a small brick shrine with a gilt finial, and a planter of
 * marigolds. Every later piece inherits what is fixed here: matte, a contact shadow in the world's colour, the cut
 * edge (dark line + lit-side highlight), quiet fibre, one sharp band.
 */
import * as THREE from 'three';
import { FlapSpring, hinge, makeCard, paperMaterial, type PaperTextures } from './lib/paperkit-3d.js';
import { rng } from './lib/paperkit-2d.js';
import { PALETTE } from './palette.ts';
import { UNIT } from './look.ts';

type Pt = [number, number];
type G = CanvasRenderingContext2D;
// The kit's print API (paperkit-2d printCard): fills, cut-paper layers, flat prints, the cut edge.
interface Print { fill(c: string): void; layer(shape: Pt[] | ((g: G) => void), color?: string, opts?: Record<string, unknown>): void; draw(fn: (g: G) => void): void; felt(a?: number): void }

/** A cut-paper hinge handle from the kit. */
export interface Hinge { group: THREE.Group; set(open: number, delay?: number): void; reset(p?: number): void; update(dt: number): number; p: number }

const PX_PER_M = 150;
const THICK = 0.08 * UNIT;
const EDGE = 0.08 * UNIT;
const CONTACT = { amount: 0.14, height: 0.4 * UNIT * 2, color: '#6b4524' };

const rectPts = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** The house front: brick wall on a cream plinth, a carved timber window, a door under a marigold garland, a tile roof. */
function houseFront(paper: PaperTextures, seed: number): THREE.Mesh {
  const outline: Pt[] = [[-1.4, 0], [1.4, 0], [1.4, 2.45], [1.78, 2.5], [0.9, 3.0], [0, 3.35], [-0.9, 3.0], [-1.78, 2.5], [-1.4, 2.45]];
  const r = rng(seed);
  const paint = (P: Print) => {
    P.fill(PALETTE.brick);
    // brick courses: staggered chunky bricks, a step darker, laid as one layer
    P.layer((g) => {
      for (let row = 0; row < 8; row++) {
        const y = 0.42 + row * 0.25, off = row % 2 ? 0.2 : 0;
        for (let x = -1.45 + off; x < 1.4; x += 0.4) if (r() < 0.55) g.fillRect(x, y, 0.34, 0.17);
      }
    }, '#9A4632', { depth: 0.5, shadow: 0.6 });
    P.layer(rectPts(-1.5, 0, 1.5, 0.38), PALETTE.plaster, { rim: 0.6 }); // the plinth
    P.layer(rectPts(-1.5, 2.3, 1.5, 2.5), PALETTE.timber); // cornice beam
    // the roof: kraft tiles in scalloped rows over a dark eave
    P.layer([[-1.85, 2.42], [1.85, 2.42], [0.9, 3.05], [0, 3.4], [-0.9, 3.05]], '#6E3A2A');
    P.layer((g) => {
      for (let row = 0; row < 4; row++) {
        const y = 2.5 + row * 0.2, half = 1.75 - row * 0.42;
        for (let x = -half; x < half; x += 0.3) { g.beginPath(); g.arc(x + 0.15, y, 0.15, Math.PI, 0, true); g.fill(); }
      }
    }, '#9A5238', { depth: 0.6 });
    // the carved window: frame, lattice, gilt studs (the ornament)
    P.layer(rectPts(-0.55, 1.15, 0.55, 2.05), PALETTE.timber, { rim: 0.5 });
    P.layer(rectPts(-0.42, 1.27, 0.42, 1.93), PALETTE.cutEdge);
    P.layer((g) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) g.fillRect(-0.38 + i * 0.2, 1.31 + j * 0.2, 0.16, 0.16); }, '#7A5238', { depth: 0.5 });
    P.layer((g) => { for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-0.42 + i * 0.21, 2.0, 0.05, 0, Math.PI * 2); g.fill(); } }, PALETTE.gilt, { depth: 0.5 });
    // the door and its garland (accent 1) with a blue lintel (accent 2)
    P.layer(rectPts(-0.38, 0.0, 0.38, 1.0), PALETTE.timber);
    P.layer(rectPts(-0.3, 0.0, 0.3, 0.92), '#3E2A1E');
    P.layer(rectPts(-0.48, 1.0, 0.48, 1.08), PALETTE.flagBlue);
    P.layer((g) => { for (let i = 0; i < 9; i++) { const x = -0.44 + i * 0.11, y = 0.98 - Math.sin((i / 8) * Math.PI) * 0.16; g.beginPath(); g.arc(x, y, 0.065, 0, Math.PI * 2); g.fill(); } }, PALETTE.marigold, { depth: 0.6 });
    P.felt(0.25);
  };
  return makeCard(outline, { paint, paper, thickness: THICK, edgeWidth: EDGE, contact: CONTACT, pxPerUnit: PX_PER_M, seed, rimLight: [-0.55, 0.83] });
}

/** A small brick shrine with a gilt finial and a marigold offering. */
function shrine(paper: PaperTextures, seed: number): THREE.Mesh {
  const outline: Pt[] = [[-0.45, 0], [0.45, 0], [0.45, 0.75], [0.55, 0.8], [0.3, 1.05], [0.08, 1.12], [0.08, 1.35], [0, 1.45], [-0.08, 1.35], [-0.08, 1.12], [-0.3, 1.05], [-0.55, 0.8], [-0.45, 0.75]];
  const paint = (P: Print) => {
    P.fill(PALETTE.brickDeep);
    P.layer(rectPts(-0.6, 0, 0.6, 0.16), PALETTE.plaster);
    P.layer([[-0.58, 0.76], [0.58, 0.76], [0.3, 1.06], [-0.3, 1.06]], PALETTE.gilt);
    P.layer(rectPts(-0.1, 1.04, 0.1, 1.5), PALETTE.gilt, { depth: 0.5 });
    P.layer(rectPts(-0.22, 0.24, 0.22, 0.62), PALETTE.cutEdge);
    P.layer((g) => { g.beginPath(); g.arc(0, 0.38, 0.1, 0, Math.PI * 2); g.fill(); }, PALETTE.marigold);
    P.felt(0.25);
  };
  return makeCard(outline, { paint, paper, thickness: THICK, edgeWidth: EDGE, contact: CONTACT, pxPerUnit: PX_PER_M, seed });
}

/** A low planter of marigolds: a clay pot band under a mound of flower heads. */
function planter(paper: PaperTextures, seed: number): THREE.Mesh {
  const outline: Pt[] = [];
  for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI; outline.push([Math.cos(a) * 0.55, 0.3 + Math.sin(a) * 0.42 * (1 - 0.12 * Math.abs(Math.sin(a * 5)))]); }
  outline.push([-0.42, 0.3], [-0.38, 0], [0.38, 0], [0.42, 0.3]);
  const r = rng(seed);
  const paint = (P: Print) => {
    P.fill(PALETTE.moss);
    P.layer((g) => { for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 0.85, y = 0.42 + r() * 0.24; g.beginPath(); g.arc(x, y, 0.1, 0, Math.PI * 2); g.fill(); } }, PALETTE.marigold);
    P.layer((g) => { for (let i = 0; i < 6; i++) { const x = (r() - 0.5) * 0.8, y = 0.4 + r() * 0.26; g.beginPath(); g.arc(x, y, 0.08, 0, Math.PI * 2); g.fill(); } }, '#F2B34A', { depth: 0.6 });
    P.layer([[-0.45, 0.33], [0.45, 0.33], [0.38, 0], [-0.38, 0]], '#A55A3A');
    P.layer(rectPts(-0.46, 0.26, 0.46, 0.33), PALETTE.plaster, { depth: 0.5 });
  };
  return makeCard(outline, { paint, paper, thickness: THICK, edgeWidth: EDGE, contact: CONTACT, pxPerUnit: PX_PER_M, seed });
}

/** The printed valley page under the test cards: dust-ochre washes, a lot a step darker, a road strip, small marks. */
function printedPage(paper: PaperTextures, size: number): THREE.Mesh {
  const N = 4096, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!, r = rng(11), m = (x: number) => (x / size + 0.5) * N, px = N / size;
  g.fillStyle = PALETTE.groundLight; g.fillRect(0, 0, N, N);
  // watercolour washes: soft pools with a slightly darker wet rim
  for (let i = 0; i < 40; i++) {
    const x = r() * N, y = r() * N, rad = (0.06 + r() * 0.12) * N;
    const gr = g.createRadialGradient(x, y, rad * 0.2, x, y, rad);
    const tone = r() < 0.6 ? '185,169,138' : '196,180,150';
    gr.addColorStop(0, `rgba(${tone},0.22)`); gr.addColorStop(0.85, `rgba(${tone},0.34)`); gr.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  // the courtyard (bahal): cream stone slabs with darker joints, a torn pale fringe round the patch
  g.save(); g.beginPath();
  for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2, rr = 1 + 0.05 * Math.sin(a * 6 + 1) + (r() - 0.5) * 0.03; g.lineTo(m(0) + Math.cos(a) * 4.6 * px * rr, m(-2.4) + Math.sin(a) * 2.6 * px * rr); }
  g.closePath(); g.strokeStyle = 'rgba(246,238,220,0.9)'; g.lineWidth = 0.1 * px; g.stroke(); g.clip();
  g.fillStyle = '#8A785E'; g.fillRect(0, 0, N, N);
  for (let y = m(-6.2); y < m(1.2); y += 0.3 * px) {
    for (let x = m(-5.6) + (r() * 0.3 * px); x < m(5.6);) {
      const w = (0.28 + r() * 0.3) * px;
      g.fillStyle = r() < 0.4 ? '#E6DAC0' : r() < 0.6 ? '#D6C7A8' : r() < 0.8 ? '#EDE3CC' : '#CDBB98';
      g.fillRect(x + 0.025 * px, y + 0.025 * px, w - 0.05 * px, 0.25 * px);
      for (let k = 0; k < 2; k++) if (r() < 0.45) { g.fillStyle = 'rgba(110,88,62,0.45)'; g.beginPath(); g.arc(x + w * r(), y + 0.05 * px + 0.18 * px * r(), (0.015 + 0.02 * r()) * px, 0, Math.PI * 2); g.fill(); }
      if (r() < 0.12) { g.fillStyle = PALETTE.marigold; g.beginPath(); g.arc(x + w * r(), y + 0.1 * px + 0.2 * px * r(), 0.035 * px, 0, Math.PI * 2); g.fill(); }
      x += w;
    }
  }
  g.restore();
  // the lane: brick herringbone of the old core, a darker kerb line, bending twice across the page
  const T = Math.round(0.6 * px), tile = document.createElement('canvas'); tile.width = tile.height = T;
  const tg = tile.getContext('2d')!;
  tg.fillStyle = '#C9B796'; tg.fillRect(0, 0, T, T);
  const L = T / 2, W = T / 4, gap = Math.max(2, T * 0.025);
  const brick = (x: number, y: number, w: number, h: number) => { tg.fillStyle = ['#A8765A', '#9A6A50', '#B4836A', '#A57058'][Math.floor(r() * 4)]!; tg.fillRect(x + gap / 2, y + gap / 2, w - gap, h - gap); };
  for (const [ox, oy, flip] of [[0, 0, 0], [L, 0, 1], [0, L, 1], [L, L, 0]] as const) {
    if (flip) { brick(ox, oy, W, L); brick(ox + W, oy, W, L); } else { brick(ox, oy, L, W); brick(ox, oy + W, L, W); }
  }
  const lanePat = g.createPattern(tile, 'repeat')!;
  lanePat.setTransform(new DOMMatrix().rotateSelf(45));
  const lane = (w: number, style: string | CanvasPattern) => {
    g.strokeStyle = style; g.lineWidth = w; g.lineCap = 'round'; g.beginPath();
    g.moveTo(m(-15), m(-3.5)); g.bezierCurveTo(m(-8), m(-8), m(-4), m(-4.5), m(2), m(-7)); g.bezierCurveTo(m(7), m(-9.5), m(11), m(-5), m(15), m(-7)); g.stroke();
  };
  lane(3.6 * px, '#7E6A58'); lane(3.3 * px, lanePat);
  // small marks in drifts: dust flecks and pebbles, two values
  for (let i = 0; i < 2400; i++) {
    const x = r() * N, y = r() * N; if (Math.sin(x * 0.003) * Math.cos(y * 0.0037) < 0.1) continue;
    g.fillStyle = r() < 0.5 ? 'rgba(150,128,96,0.45)' : 'rgba(236,226,204,0.6)';
    g.beginPath(); g.ellipse(x, y, (0.02 + r() * 0.03) * px, (0.015 + r() * 0.015) * px, r() * 3, 0, Math.PI * 2); g.fill();
  }
  // the paper sheet multiplied over the print
  g.globalCompositeOperation = 'multiply';
  const pat = g.createPattern(paper.sheet, 'repeat')!;
  pat.setTransform(new DOMMatrix().scaleSelf(px * (6 * UNIT) / paper.sheet.width));
  g.fillStyle = pat; g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const nrm = paper.normalMap.clone(); nrm.repeat.set(size / (6 * UNIT), size / (6 * UNIT)); nrm.needsUpdate = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), paperMaterial({ map: tex, normalMap: nrm, normalScale: 0.5 }));
  mesh.rotation.x = -Math.PI / 2; mesh.receiveShadow = true;
  return mesh;
}

/** A shopfront: a timber frame, a prayer-flag-blue roller shutter, a marigold awning with a scalloped edge. */
function shopfront(paper: PaperTextures, seed: number): THREE.Mesh {
  const outline: Pt[] = [[-1.1, 0], [1.1, 0], [1.1, 2.3], [1.25, 2.3], [1.25, 2.6], [-1.25, 2.6], [-1.25, 2.3], [-1.1, 2.3]];
  const paint = (P: Print) => {
    P.fill(PALETTE.plaster);
    P.layer(rectPts(-1.0, 0, 1.0, 1.75), PALETTE.timber, { rim: 0.5 });
    P.layer(rectPts(-0.88, 0, 0.88, 1.62), PALETTE.flagBlue);
    P.layer((g) => { for (let y = 0.1; y < 1.6; y += 0.16) g.fillRect(-0.86, y, 1.72, 0.06); }, '#33689A', { depth: 0.4, shadow: 0.5 });
    P.layer([[-1.25, 1.82], [1.25, 1.82], [1.1, 2.25], [-1.1, 2.25]], PALETTE.marigold);
    P.layer((g) => { for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(-1.12 + i * 0.28, 1.84, 0.13, Math.PI, 0, false); g.fill(); } }, '#D9761E', { depth: 0.6 });
    P.layer(rectPts(-1.25, 2.3, 1.25, 2.6), PALETTE.brickDeep);
    P.layer((g) => { for (let i = 0; i < 6; i++) g.fillRect(-1.0 + i * 0.36, 2.37, 0.2, 0.16); }, PALETTE.gilt, { depth: 0.5 });
    P.felt(0.25);
  };
  return makeCard(outline, { paint, paper, thickness: THICK, edgeWidth: EDGE, contact: CONTACT, pxPerUnit: PX_PER_M, seed });
}

/** A street dog sitting up: a chunky ochre body, a darker ear and tail, a cream muzzle and chest. */
function dog(paper: PaperTextures, seed: number): THREE.Mesh {
  const outline: Pt[] = [[-0.34, 0], [0.26, 0], [0.24, 0.22], [0.2, 0.42], [0.3, 0.5], [0.4, 0.52], [0.4, 0.6], [0.3, 0.7], [0.16, 0.74], [0.08, 0.66], [0.02, 0.52], [-0.16, 0.36], [-0.3, 0.22], [-0.46, 0.1], [-0.42, 0.04]];
  const paint = (P: Print) => {
    P.fill('#C9934E');
    P.layer([[-0.46, 0.1], [-0.3, 0.2], [-0.28, 0.12], [-0.42, 0.04]], '#8A5A2E');
    P.layer([[0.1, 0.62], [0.14, 0.78], [0.22, 0.66]], '#8A5A2E');
    P.layer([[0.3, 0.5], [0.42, 0.52], [0.42, 0.6], [0.3, 0.6]], PALETTE.plaster);
    P.layer([[0.06, 0.12], [0.22, 0.12], [0.2, 0.42], [0.08, 0.36]], '#E8D2A8', { depth: 0.5 });
    P.layer((g) => { g.beginPath(); g.arc(0.26, 0.64, 0.025, 0, Math.PI * 2); g.fill(); }, PALETTE.ink, { depth: 0.3 });
    P.layer(rectPts(-0.1, 0.0, 0.24, 0.06), '#B07A3C', { depth: 0.4 });
    P.layer(rectPts(0.08, 0.48, 0.24, 0.52), PALETTE.marigold, { depth: 0.3 });
  };
  return makeCard(outline, { paint, paper, thickness: THICK, edgeWidth: EDGE * 0.7, contact: CONTACT, pxPerUnit: PX_PER_M, seed });
}

/** A stack of clay water pots (gagri): three rounded lobes, a cream rim band, a dark mouth. */
function pots(paper: PaperTextures, seed: number): THREE.Mesh {
  const outline: Pt[] = [];
  for (let i = 0; i <= 30; i++) { const a = (i / 30) * Math.PI; outline.push([Math.cos(a) * 0.7, 0.02 + Math.sin(a) * 0.62 * (0.82 + 0.18 * Math.abs(Math.cos(a * 3)))]); }
  outline.push([-0.7, 0.0], [0.7, 0.0]);
  const paint = (P: Print) => {
    P.fill('#B8643E');
    P.layer((g) => { for (const [x, y, rr] of [[-0.38, 0.26, 0.28], [0.38, 0.26, 0.28], [0, 0.42, 0.24]] as const) { g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill(); } }, '#A35435');
    P.layer((g) => { for (const [x, y] of [[-0.38, 0.47], [0.38, 0.47], [0, 0.62]] as const) g.fillRect(x - 0.13, y, 0.26, 0.05); }, PALETTE.plaster, { depth: 0.5 });
    P.layer((g) => { for (const [x, y] of [[-0.38, 0.2], [0.38, 0.2], [0, 0.36]] as const) { g.beginPath(); g.arc(x, y, 0.06, 0, Math.PI * 2); g.fill(); } }, PALETTE.ink, { depth: 0.4 });
  };
  return makeCard(outline, { paint, paper, thickness: THICK, edgeWidth: EDGE, contact: CONTACT, pxPerUnit: PX_PER_M, seed });
}

/** A pigeon: slate body, a cream wing bar, a dark eye; chunky and toy-scale. */
function pigeon(paper: PaperTextures, seed: number): THREE.Mesh {
  const outline: Pt[] = [[-0.16, 0.0], [0.1, 0.0], [0.14, 0.1], [0.2, 0.2], [0.24, 0.32], [0.2, 0.4], [0.12, 0.4], [0.06, 0.3], [-0.12, 0.24], [-0.26, 0.14], [-0.28, 0.08]];
  const paint = (P: Print) => {
    P.fill('#7C8494');
    P.layer([[-0.24, 0.14], [0.06, 0.24], [0.04, 0.1], [-0.16, 0.06]], '#5E6676');
    P.layer([[-0.12, 0.16], [0.02, 0.2], [0.0, 0.15], [-0.1, 0.12]], PALETTE.plaster, { depth: 0.3 });
    P.layer([[0.1, 0.22], [0.22, 0.26], [0.2, 0.32], [0.1, 0.3]], '#5E8A78', { depth: 0.3 });
    P.layer((g) => { g.beginPath(); g.arc(0.17, 0.35, 0.022, 0, Math.PI * 2); g.fill(); }, PALETTE.ink, { depth: 0.2 });
    P.layer([[0.23, 0.35], [0.29, 0.33], [0.23, 0.31]], PALETTE.marigold, { depth: 0.2 });
  };
  return makeCard(outline, { paint, paper, thickness: THICK * 0.8, edgeWidth: EDGE * 0.6, contact: CONTACT, pxPerUnit: PX_PER_M * 1.5, seed });
}

/** Build the test diorama: the page, the cards on hinges (all flat until restart() raises them). */
export function buildTestCard(scene: THREE.Scene, paper: PaperTextures): { hinges: Hinge[]; focus: THREE.Vector3 } {
  const page = printedPage(paper, 30);
  scene.add(page);
  const beyond = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), paperMaterial({ color: PALETTE.groundLight }));
  beyond.rotation.x = -Math.PI / 2; beyond.position.y = -0.02; beyond.receiveShadow = true;
  scene.add(beyond);
  const pieces: [THREE.Mesh, number, number, number][] = [
    [houseFront(paper, 71), 0.6, -3.0, -0.22],
    [shopfront(paper, 83), -3.4, -4.3, 0.3],
    [shrine(paper, 73), -2.0, -1.3, 0.18],
    [planter(paper, 79), 2.7, -1.5, -0.1],
    [dog(paper, 89), 0.6, -0.4, -0.15],
    [pots(paper, 97), -0.9, -2.2, 0.12],
    [pigeon(paper, 101), 1.7, -0.9, 0.2],
    [pigeon(paper, 103), -1.0, -0.3, -0.25],
    // framing foreground across the bottom corners: big, blurred by the near depth of field (law 6)
    [planter(paper, 107), -4.4, 0.9, 0.2],
    [pots(paper, 109), 3.9, 1.0, -0.2],
  ];
  pieces[8]![0].scale.setScalar(2.4);
  pieces[9]![0].scale.setScalar(2.0);
  pieces[4]![0].scale.setScalar(1.7); // props 1.6-2x realistic against the hero (worlds.md section 8)
  pieces[6]![0].scale.setScalar(1.4);
  pieces[7]![0].scale.set(-1.4, 1.4, 1.4);
  const hinges: Hinge[] = [];
  pieces.forEach(([card, x, z, yaw], i) => {
    card.name = `test-card-${i}`;
    const h = hinge(card, { at: new THREE.Vector3(x, 0, z), yaw, open: 1, size: 0.4, rest: 0.03, spring: new FlapSpring({ p: 1, size: 0.4 }) }) as unknown as Hinge;
    h.group.name = `hinge-${i}`;
    scene.add(h.group);
    hinges.push(h);
  });
  return { hinges, focus: new THREE.Vector3(-0.5, 1.0, -2.4) };
}
