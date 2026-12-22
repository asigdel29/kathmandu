/**
 * The map palette for colour-blind players. Each pair of map colours that must read apart is simulated for
 * protanopia, deuteranopia and tritanopia (Machado, Oliveira and Fernandes 2009, severity 1, in linear sRGB) and
 * must keep a CIEDE2000 difference of 10 or more, or differ by a cue that is not colour (width, dash or shape).
 * Each line on the card must also keep a WCAG contrast ratio of 3:1 or more against the ground in each tone.
 */
import { describe, expect, it } from 'vitest';
import { palette, type Tone } from './mapPaper.ts';
import { edgeStyle } from '../map/edgeStyle.ts';

type Rgb = [number, number, number];

const hex = (h: string): Rgb => {
  const n = parseInt(h.replace('#', '').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toLin = (c: number): number => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = (v: number): number => { const c = Math.min(1, Math.max(0, v)); return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); };

type Vision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia';
const MACHADO: Record<Exclude<Vision, 'normal'>, number[][]> = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const VISIONS: Vision[] = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'];

function simulate(c: Rgb, v: Vision): Rgb {
  if (v === 'normal') return c;
  const m = MACHADO[v]; const l = c.map(toLin);
  return m.map((row) => toSrgb(row[0]! * l[0]! + row[1]! * l[1]! + row[2]! * l[2]!)) as Rgb;
}

/** Canvas `multiply` of a colour over a base, then source-over at an alpha. */
const multiply = (a: Rgb, b: Rgb): Rgb => a.map((x, i) => (x * b[i]!) / 255) as Rgb;
const over = (top: Rgb, base: Rgb, alpha: number): Rgb => top.map((x, i) => x * alpha + base[i]! * (1 - alpha)) as Rgb;

function lab(c: Rgb): Rgb {
  const [r, g, b] = c.map(toLin) as Rgb;
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** CIEDE2000 colour difference of two CIELAB colours (Sharma, Wu and Dalal 2005). */
export function deltaE2000([L1, a1, b1]: Rgb, [L2, a2, b2]: Rgb): number {
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G);
  const Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hue = (b: number, a: number) => { if (a === 0 && b === 0) return 0; const h = Math.atan2(b, a) / rad; return h < 0 ? h + 360 : h; };
  const hp1 = hue(b1, ap1), hp2 = hue(b2, ap2);
  const dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = 0;
  if (Cp1 * Cp2 !== 0) { dh = hp2 - hp1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2, Cpm = (Cp1 + Cp2) / 2;
  let hm = hp1 + hp2;
  if (Cp1 * Cp2 !== 0) { if (Math.abs(hp1 - hp2) > 180) hm = hm < 360 ? hm + 360 : hm - 360; hm /= 2; }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), Sc = 1 + 0.045 * Cpm, Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

const luminance = (c: Rgb): number => { const [r, g, b] = c.map(toLin) as Rgb; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: Rgb, b: Rgb): number => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

const TONES: Tone[] = ['day', 'dusk', 'night'];
/** The printed ground under the lines: the card with the print multiplied over it. */
const printed = (t: Tone): Rgb => multiply(hex(palette(t).card), hex(palette(t).print));
/** The full map's ground in hill cells (terrain tiles): the printed ground with `ground` multiplied over it at 0.65. */
const hillGround = (t: Tone): Rgb => over(multiply(hex(palette(t).ground), printed(t)), printed(t), 0.65);
/** The full map's ground in city cells (content tiles): the printed ground with a pale wash at 0.32 (MapScreen). */
const cityGround = (t: Tone): Rgb => over([251, 246, 234], printed(t), 0.32);
/** A stroke as it lands on a ground: roads at 0.92 alpha, paths at 0.85 (Minimap and MapScreen). */
const alphaOf = (cls: string): number => (edgeStyle(cls).kind === 'path' ? 0.85 : 0.92);
/** The colour of a line where it meets the ground: its casing when it has one, else its stroke. */
const line = (cls: string, ground: Rgb): Rgb => { const s = edgeStyle(cls); return over(hex(s.casing?.color ?? s.color), ground, alphaOf(cls)); };
/** The colour of a line's own stroke (over its casing, when it has one). */
const core = (cls: string, ground: Rgb): Rgb => over(hex(edgeStyle(cls).color), line(cls, ground), alphaOf(cls));

interface Pair { name: string; a: Rgb; b: Rgb; /** a cue that is not colour, when the two also differ in shape, width or dash */ cue?: string }

function pairs(t: Tone): Pair[] {
  const p = palette(t); const g = printed(t);
  const major = edgeStyle('primary'), minor = edgeStyle('residential');
  const out: Pair[] = [
    { name: 'main road / other road', a: core('primary', g), b: line('residential', g), cue: major.casing && !minor.casing ? 'casing' : undefined },
    { name: 'mission marker / waypoint', a: hex(p.marigold), b: hex(p.brickDeep), cue: 'shape (disc / diamond)' },
    { name: 'player arrow / card', a: hex(p.brick), b: g },
  ];
  for (const [gname, ground] of [['printed ground', g], ['city ground', cityGround(t)], ['hill ground', hillGround(t)]] as const) {
    out.push({ name: `main road / ${gname}`, a: line('primary', ground), b: ground });
    out.push({ name: `other road / ${gname}`, a: line('residential', ground), b: ground });
    out.push({ name: `path / ${gname}`, a: line('footway', ground), b: ground });
  }
  return out;
}

describe('colour science helpers', () => {
  it('match the CIEDE2000 reference pairs', () => {
    // Sharma, Wu and Dalal (2005), table 1, pairs 1, 7 and 17
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(deltaE2000([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 3);
    expect(deltaE2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 3);
  });

  it('leave greys grey under each simulation, and fold red onto green for protanopia', () => {
    for (const v of VISIONS) for (const c of simulate([128, 128, 128], v)) expect(Math.abs(c - 128)).toBeLessThan(2);
    expect(deltaE2000(lab(simulate([200, 60, 50], 'protanopia')), lab(simulate([120, 110, 40], 'protanopia')))).toBeLessThan(deltaE2000(lab([200, 60, 50]), lab([120, 110, 40])));
  });
});

describe('map palette under colour deficiency', () => {
  for (const t of TONES) {
    for (const pr of pairs(t)) {
      it(`${t}: ${pr.name} differ by CIEDE2000 10 or more in every vision${pr.cue ? `, or by ${pr.cue}` : ''}`, () => {
        const worst = Math.min(...VISIONS.map((v) => deltaE2000(lab(simulate(pr.a, v)), lab(simulate(pr.b, v)))));
        // a pair below 10 passes only with its cue, which a test below checks in the drawing code
        expect(worst >= 10 || pr.cue !== undefined, `${t} ${pr.name}: ${worst.toFixed(2)}`).toBe(true);
      });
    }
  }

  it('main and other roads read apart by colour alone, not only by width', () => {
    for (const t of TONES) {
      const g = printed(t);
      for (const v of VISIONS) {
        for (const other of ['tertiary', 'residential']) {
          const d = deltaE2000(lab(simulate(core('primary', g), v)), lab(simulate(line(other, g), v)));
          expect(d, `${t} ${v} ${other}`).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });

  it('cases main roads in ink, so they differ from other roads by more than colour', () => {
    expect(edgeStyle('primary').casing?.color).toBe('#2E2520');
    expect(edgeStyle('primary').casing!.width).toBeGreaterThan(edgeStyle('tertiary').width);
    for (const cls of ['tertiary', 'residential', 'footway']) expect(edgeStyle(cls).casing).toBeUndefined();
  });

  it('marks the waypoint and the mission marker with a different shape', async () => {
    const src = await import('node:fs').then((fs) => fs.readFileSync(new URL('../map/Minimap.ts', import.meta.url), 'utf8'));
    expect(src).toMatch(/cutPiece\(ctx, dot\(\)[^;]*pal\.marigold/);
    expect(src).toMatch(/cutPiece\(ctx, diamond\(\)[^;]*pal\.brickDeep/);
  });

  // The printed ground is the ground the lines print on: the whole minimap, and the full map under its cell tints.
  // The city ground is the ground of the content tiles on the full map. Hill cells are terrain tiles, which have no
  // nav edges, so no line prints on them.
  it('keeps a contrast of 3:1 or more for each line against the printed and the city ground in each tone', () => {
    for (const t of TONES) {
      for (const [gname, ground] of [['printed', printed(t)], ['city', cityGround(t)]] as const) {
        for (const cls of ['primary', 'tertiary', 'residential', 'footway']) {
          expect(contrast(line(cls, ground), ground), `${t} ${gname} ${cls}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('keeps every map colour in the project palette (docs/paper-spec.md)', async () => {
    const fs = await import('node:fs');
    const spec = fs.readFileSync(new URL('../../../../docs/paper-spec.md', import.meta.url), 'utf8').toUpperCase();
    for (const cls of ['primary', 'tertiary', 'residential', 'footway']) {
      const s = edgeStyle(cls);
      for (const c of [s.color, s.casing?.color].filter((x): x is string => !!x)) expect(spec, `${cls} ${c}`).toContain(c.toUpperCase());
    }
  });
});
