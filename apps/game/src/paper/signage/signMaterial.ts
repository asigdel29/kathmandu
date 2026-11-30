/**
 * The paper material of printed signs: shop boards, bus-stop poles with their number discs, and the tags that lie on the
 * page. One Lambert paper material (the kit's matte light, soft terminator, no specular) whose fragment colour is
 * laid down layer by layer like a print: the field, a pale lip on the lit edges and a thin cut-edge line, an inset frame
 * band standing on a short soft shadow, rivets, and the letters, which come from the tile's text atlas (ink coverage in
 * the red channel) with their own pale lip and short shadow. At night the field is a lit pane (the shop bulb's warm light
 * scaled by the mood's pane glow) and the letters stay dark on it.
 */
import * as THREE from 'three';
import { paperMaterial, type PaperTextures } from '../lib/paperkit-3d.js';
import { PANE_GLOW } from '../materials.ts';

export type SignMode = 'board' | 'stop' | 'tag';

export interface SignInks {
  /** The board's field, the frame band, the rivets and the letters. */
  field: string; border: string; rivet: string; ink: string;
}

/** Card depth of a board (m). */
export const BOARD_DEPTH_M = 0.045;

const colour = (hex: string): THREE.Color => new THREE.Color(hex);

const VERT_PARS = `
attribute vec4 aRect;
attribute vec2 aDim;
attribute vec3 aFace;
varying vec4 vRect;
varying vec2 vDim;
varying vec3 vFace;
`;

const FRAG_PARS = `
uniform sampler2D uAtlas;
uniform sampler2D uFibre;
uniform vec2 uTexel;
uniform vec3 uField;
uniform vec3 uBorder;
uniform vec3 uRivet;
uniform vec3 uInk;
uniform vec3 uBulb;
uniform vec3 uShade;
uniform float uPaneGlow;
uniform float uFade;
varying vec4 vRect;
varying vec2 vDim;
varying vec3 vFace;

float inkAt(vec2 uv, vec2 texels) {
  vec2 a = vec2(vRect.x + uv.x * vRect.z, vRect.y + (1.0 - uv.y) * vRect.w) + texels * uTexel;
  return texture2D(uAtlas, a).r;
}
// distance (m) from the edge of the sheet (a rectangle for boards and tags, a disc for stops)
float edgeDist(vec2 P) {
#ifdef SIGN_ROUND
  return vDim.x * 0.5 - length(P - vDim * 0.5);
#else
  return min(min(P.x, vDim.x - P.x), min(P.y, vDim.y - P.y));
#endif
}
float frameBand(vec2 P, float inset, float width) {
  float d = edgeDist(P) - inset;
  return smoothstep(-0.004, 0.003, d) * (1.0 - smoothstep(width - 0.003, width + 0.004, d));
}
`;

// the print of the front face; sets diffuseColor and the lit-pane mask
const PRINT = `
float signLit = 0.0;
{
  vec2 uv = vFace.xy;
  vec2 P = uv * vDim;
  vec3 fibre = texture2D(uFibre, P * 0.7).rgb;
  fibre = mix(vec3(1.0), fibre / 0.93, 0.75);
  if (vFace.z > 0.5 && vFace.z < 1.5) {
    float ed = edgeDist(P);
    vec3 c = uField * fibre;
    vec3 pale = mix(c, vec3(0.99, 0.94, 0.82), 0.55);
    // the frame band: a raised layer on a short soft shadow (down and to the right, away from the key)
#ifdef SIGN_ROUND
    float inset = 0.045, bw = 0.045;
#else
#ifdef SIGN_TAG
    float inset = 0.05, bw = 0.026;
#else
    float inset = 0.065, bw = 0.045;
#endif
#endif
    float band = frameBand(P, inset, bw);
    float under = frameBand(P - vec2(0.012, -0.012), inset, bw) * (1.0 - band);
    c = mix(c, uShade, under * 0.34);
    c = mix(c, uBorder * fibre, band);
    float bandLip = band * (1.0 - frameBand(P + vec2(-0.008, 0.008), inset, bw));
    c = mix(c, pale, bandLip * 0.45);
#if defined(SIGN_BOARD) || defined(SIGN_ROUND)
    // rivets
#ifdef SIGN_ROUND
    float rivet = 0.0;
#else
    float rv = 0.020;
    vec2 q = vec2(min(P.x, vDim.x - P.x), min(P.y, vDim.y - P.y));
    float rd = length(q - vec2(0.085));
    float rivet = 1.0 - smoothstep(rv - 0.004, rv + 0.003, rd);
    float rivetUnder = 1.0 - smoothstep(rv - 0.004, rv + 0.003, length(q - vec2(0.085) + vec2(0.006, -0.006)));
    c = mix(c, uShade, rivetUnder * (1.0 - rivet) * 0.3);
    c = mix(c, uRivet, rivet);
#endif
#endif
    // the letters: cut-paper look, a pale lip on the upper left of each stroke, a short shadow to the lower right
    float a = inkAt(uv, vec2(0.0));
    float sh = inkAt(uv, vec2(-2.0, -2.0));
    float lipA = a * (1.0 - inkAt(uv, vec2(-1.3, -1.3)));
    c = mix(c, uShade, sh * (1.0 - a) * 0.4);
    c = mix(c, uInk, a);
    c = mix(c, mix(uInk, vec3(1.0, 0.95, 0.84), 0.5), lipA * 0.7);
    // the cut edge: a pale lip on the lit sides (top, left) and a thin dark line round the sheet
#ifdef SIGN_ROUND
    float litSide = clamp(dot(normalize(P - vDim * 0.5 + 1e-5), vec2(-0.55, 0.83)) * 1.6, 0.0, 1.0);
    float lipEdge = (1.0 - smoothstep(0.012, 0.03, ed)) * litSide;
#else
    float lipEdge = 1.0 - smoothstep(0.012, 0.03, min(P.x, vDim.y - P.y));
#endif
    c = mix(c, pale, lipEdge * 0.5 * (1.0 - a));
    float line = 1.0 - smoothstep(0.004, 0.013, ed);
    c = mix(c, vec3(0.23, 0.165, 0.12), line * 0.7);
    diffuseColor.rgb = c;
    signLit = (1.0 - a) * (1.0 - line);
  } else if (vFace.z > 1.5 && vFace.z < 2.5) {
    diffuseColor.rgb = uBorder * mix(vec3(1.0), fibre, 0.6);   // the pole
  } else if (vFace.z > 2.5) {
    diffuseColor.rgb = uField * 0.5 + uBorder * 0.5;           // the foot plate
  } else {
    diffuseColor.rgb = uField * 0.58 * mix(vec3(1.0), fibre, 0.5); // the card's side: the stock's thickness
  }
}
`;

export interface SignMaterial extends THREE.MeshLambertMaterial { signUniforms: { uFade: { value: number }; uAtlas: { value: THREE.Texture | null } } }

/**
 * A sign material for one colour of one tile: its atlas is the tile's. `mode` picks what the geometry is (a board, a stop
 * with its round disc, a flat tag); the same program serves every instance of a mode.
 */
export function signMaterial(mode: SignMode, paper: PaperTextures, atlas: { texture: THREE.Texture; width: number; height: number }, inks: SignInks): SignMaterial {
  const m = paperMaterial({ color: '#ffffff' }) as SignMaterial;
  const base = m.onBeforeCompile;
  const uniforms = {
    uAtlas: { value: atlas.texture as THREE.Texture | null }, uFibre: { value: paper.map as THREE.Texture },
    uTexel: { value: new THREE.Vector2(1 / atlas.width, 1 / atlas.height) },
    uField: { value: colour(inks.field) }, uBorder: { value: colour(inks.border) }, uRivet: { value: colour(inks.rivet) }, uInk: { value: colour(inks.ink) },
    uBulb: { value: colour('#FFD27A') }, uShade: { value: colour('#6b4524') },
    uPaneGlow: PANE_GLOW, uFade: { value: 1 },
  };
  const defines = mode === 'board' ? '#define SIGN_BOARD\n' : mode === 'stop' ? '#define SIGN_ROUND\n' : '#define SIGN_TAG\n';
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRect = aRect; vDim = aDim; vFace = aFace;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `${defines}#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PRINT}\ndiffuseColor.a *= uFade;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uBulb * diffuseColor.rgb * uPaneGlow * 0.7 * signLit;');
  };
  m.customProgramCacheKey = () => `ktm-sign-${mode}`;
  m.userData.paper = true;
  m.signUniforms = uniforms;
  if (mode === 'tag') m.transparent = false; // a tag is opaque card; it is blended only while it fades (Signage.update)
  return m;
}

// ---- geometry -----------------------------------------------------------------------------------------------------

function withFace(g: THREE.BufferGeometry, face: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number]): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) out.set(face(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)), i * 3);
  g.setAttribute('aFace', new THREE.BufferAttribute(out, 3));
  return g;
}

/** The unit board: 1 m wide, 1 m tall, standing on y = 0 with its back on z = 0; the instance scales it to the board's size. */
export function boardGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, BOARD_DEPTH_M).translate(0, 0.5, BOARD_DEPTH_M / 2);
  return withFace(g, (x, y, _z, _nx, _ny, nz) => (nz > 0.5 ? [x + 0.5, y, 1] : [0, 0, 0]));
}

/** Pole height and disc position of a bus stop (m). */
export const STOP = { post: 2.5, discY: 2.66, discR: 0.36, discZ: 0.085 } as const;

/** A bus stop at the origin facing +Z: a foot plate, a square pole, and a double-faced disc standing off the pole's front. */
export function stopGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const post = withFace(new THREE.BoxGeometry(0.11, STOP.post, 0.11).translate(0, STOP.post / 2, 0), () => [0, 0, 2]);
  const plate = withFace(new THREE.BoxGeometry(0.5, 0.05, 0.5).translate(0, 0.025, 0), () => [0, 0, 3]);
  parts.push(post, plate);
  // the disc: two fans (front +Z and back -Z, the back printed mirrored so it reads from behind) and a rim
  const seg = 28, R = STOP.discR, zf = STOP.discZ + 0.018, zb = STOP.discZ - 0.018;
  const pos: number[] = [], nor: number[] = [], face: number[] = [], idx: number[] = [];
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, k: number): number => { pos.push(x, y, z); nor.push(nx, ny, nz); face.push(u, v, k); return pos.length / 3 - 1; };
  for (const front of [true, false]) {
    const z = front ? zf : zb, nz = front ? 1 : -1;
    const c = push(0, STOP.discY, z, 0, 0, nz, 0.5, 0.5, 1);
    const ring: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a);
      ring.push(push(cx * R, STOP.discY + cy * R, z, 0, 0, nz, front ? 0.5 + cx * 0.5 : 0.5 - cx * 0.5, 0.5 + cy * 0.5, 1));
    }
    for (let i = 0; i < seg; i++) { if (front) idx.push(c, ring[i]!, ring[i + 1]!); else idx.push(c, ring[i + 1]!, ring[i]!); }
  }
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const q = [[a0, zf], [a1, zf], [a1, zb], [a0, zb]].map(([a, z]) => push(Math.cos(a!) * R, STOP.discY + Math.sin(a!) * R, z!, Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0, 0, 0, 0));
    idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
  }
  const disc = new THREE.BufferGeometry();
  disc.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  disc.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  disc.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 3));
  disc.setIndex(idx);
  parts.push(disc);
  return mergeParts(parts);
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], face: number[] = [], idx: number[] = [];
  for (const p of parts) {
    const base = pos.length / 3, pp = p.getAttribute('position'), nn = p.getAttribute('normal'), ff = p.getAttribute('aFace');
    for (let i = 0; i < pp.count; i++) { pos.push(pp.getX(i), pp.getY(i), pp.getZ(i)); nor.push(nn.getX(i), nn.getY(i), nn.getZ(i)); face.push(ff.getX(i), ff.getY(i), ff.getZ(i)); }
    const ix = p.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i)); else for (let i = 0; i < pp.count; i++) idx.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 3));
  g.setIndex(idx);
  return g;
}
