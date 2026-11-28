/**
 * Interim paper materials (P0 bridge until the printed pieces of P1-P4 land): every existing building, ground,
 * road, prop, vehicle and character renders through the kit's dead-matte paper material, its base colour taken from
 * the spec palette or from its current colour, the paper fibre on top, no specular. The silhouette cut edge comes
 * from the lens's edge pass (paper/moods.ts LENS_DAY edgeLine).
 */
import * as THREE from 'three';
import styles from '../../../../world/style/building-styles.json';
import { paperMaterial, type PaperTextures } from './lib/paperkit-3d.js';
import { PALETTE, PRACTICALS } from './palette.ts';

/** Strength of the lit panes and lamp glows (0 by day, ~1.6 at full night); the light moods drive it. */
export const PANE_GLOW = { value: 0 };

/** Ground colours of the valley page by land cover (spec GROUND line): pale and muted, so the pieces carry the colour. */
export const GROUND_BY_COVER = {
  urban: PALETTE.groundLight, park: '#BDB88E', forest: '#8E9668', farmland: PALETTE.farmland, grass: '#C4BE94', scrub: '#BBB08C',
} as const;

/** Land-cover tints the pipeline writes to terrain.glb COLOR_0 (linear), mirrored from its LANDCOVER table. */
export const LANDCOVER_TINTS: Record<keyof typeof GROUND_BY_COVER, [number, number, number]> = {
  urban: [0.52, 0.48, 0.42], park: [0.30, 0.45, 0.22], forest: [0.16, 0.30, 0.14],
  farmland: [0.55, 0.47, 0.25], grass: [0.36, 0.50, 0.26], scrub: [0.33, 0.40, 0.22],
};

const linear = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const COVER_LIN = Object.fromEntries(Object.entries(GROUND_BY_COVER).map(([k, v]) => [k, linear(v)])) as Record<keyof typeof GROUND_BY_COVER, [number, number, number]>;

/**
 * The page colour (linear rgb) for a terrain vertex tint: each land cover's paper colour, weighted by how close the
 * tint sits to that cover's tint, so the borders between covers stay soft.
 */
export function groundColorFor(r: number, g: number, b: number): [number, number, number] {
  let wsum = 0; const out: [number, number, number] = [0, 0, 0];
  for (const k of Object.keys(LANDCOVER_TINTS) as (keyof typeof LANDCOVER_TINTS)[]) {
    const t = LANDCOVER_TINTS[k], d2 = (t[0] - r) ** 2 + (t[1] - g) ** 2 + (t[2] - b) ** 2;
    const w = Math.exp(-d2 / (2 * 0.05 * 0.05));
    const c = COVER_LIN[k];
    out[0] += c[0] * w; out[1] += c[1] * w; out[2] += c[2] * w; wsum += w;
  }
  if (wsum < 1e-6) return COVER_LIN.urban;
  return [out[0] / wsum, out[1] / wsum, out[2] / wsum];
}

/** Recolour a terrain mesh to the printed page and give it uv in metres (for the paper fibre). */
export function printGround(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  const n = pos.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = col ? groundColorFor(col.getX(i), col.getY(i), col.getZ(i)) : COVER_LIN.urban;
    colors.set(c, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!geo.getAttribute('uv')) {
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = pos.getX(i); uv[i * 2 + 1] = pos.getZ(i); }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
}

/** Facade colours by building style (the `_style` vertex attribute indexes building-styles.json). */
export const STYLE_COLORS: Record<string, string> = {
  newari_brick: PALETTE.brick, rcc_plaster_white: PALETTE.plaster, rcc_plaster_pastel: '#E6CBA8', rcc_unfinished: PALETTE.rcc,
  commercial_glass: '#B9BDB4', tin_shed: '#7391AC', temple_brick: PALETTE.brickDeep, institutional: '#E8DCC0', tile_roof: PALETTE.kraft,
};
export const FACADE_STYLES: readonly string[] = styles.styles;

const vec3 = (hex: string) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

/**
 * The building material: matte paper in the style's colour with printed windows (dark timber frames, panes),
 * ground-floor shutters in the two accents, flat roofs a lighter concrete card; at night 40 % of the panes light up
 * in the shop-bulb warm. Expects uv in metres (u along the facade, v up the wall) and the `_style` attribute.
 */
export function facadeMaterial(paper: PaperTextures): THREE.MeshLambertMaterial {
  const m = paperMaterial({ map: paper.map, normalMap: paper.normalMap, normalScale: 0.5 });
  const base = m.onBeforeCompile;
  const idx = (s: string) => FACADE_STYLES.indexOf(s);
  const colorTable = FACADE_STYLES.map((s, i) => `${i === 0 ? '' : 'else '}if (s == ${i}) c = ${vec3(STYLE_COLORS[s] ?? PALETTE.plaster)};`).join('\n    ');
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uPaneGlow = PANE_GLOW;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _style;\nvarying float vStyle;\nvarying vec2 vMetres;\nvarying vec3 vWN;\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStyle = _style; vMetres = uv; vWN = normalize( mat3( modelMatrix ) * objectNormal ); vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPaneGlow;
varying float vStyle; varying vec2 vMetres; varying vec3 vWN; varying vec3 vWP;
float pHash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
vec3 styleColor( int s ) {
    vec3 c = ${vec3(PALETTE.plaster)};
    ${colorTable}
    return c;
}
float inR( float x, float a, float b ) { return step( a, x ) * step( x, b ); }
vec3 gPaneLit = vec3( 0.0 );`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  int s = int( vStyle + 0.5 );
  bool roof = vWN.y > 0.5;
  float wall = 1.0 - step( 0.5, abs( vWN.y ) );
  vec3 c = styleColor( s );
  if ( roof && s != ${idx('tile_roof')} ) c = ${vec3('#D2CBBB')};
  // pitched roofs: kraft tiles printed in overlapping rows (a dark lower lip on every row, scalloped)
  if ( s == ${idx('tile_roof')} ) {
    float rowF = fract( vMetres.y / 0.42 ), sc = fract( vMetres.x / 0.32 + floor( vMetres.y / 0.42 ) * 0.5 );
    float lip = 1.0 - smoothstep( 0.0, 0.22 + 0.12 * sin( sc * 3.14159 ), rowF );
    c *= 1.0 - 0.22 * lip;
  } else if ( roof ) {
    // flat RCC roofs: cast slabs with darker joints
    vec2 j = abs( fract( vWP.xz / 2.4 ) - 0.5 );
    c *= 1.0 - 0.12 * step( 0.47, max( j.x, j.y ) );
  }
  // per-building tone: "the same colour" from slightly different sheets
  float tone = pHash( floor( vWP.xz / 9.0 ) ) - 0.5;
  c *= 1.0 + tone * 0.12;
  bool brick = s == ${idx('newari_brick')} || s == ${idx('temple_brick')};
  // printed windows: a grid of openings on every upper floor, frames in dark timber (brick) or ink, panes dark by day
  float fu = fract( vMetres.x / 3.5 ), fv = fract( vMetres.y / 3.1 );
  float upper = step( 3.1, vMetres.y );
  vec2 cell = floor( vec2( vMetres.x / 3.5, vMetres.y / 3.1 ) ) + floor( vWP.xz / 50.0 ) * 7.0;
  float rnd = pHash( cell );
  float win = inR( fu, 0.28, 0.70 ) * inR( fv, 0.28, 0.80 ) * upper * wall;
  float pane = inR( fu, 0.33, 0.65 ) * inR( fv, 0.34, 0.74 ) * upper * wall;
  vec3 frame = brick ? ${vec3(PALETTE.timber)} : ${vec3('#6B5A4C')};
  vec3 glass = brick ? ${vec3('#3B2A1F')} : ${vec3('#4E5560')};
  c = mix( c, frame, win );
  c = mix( c, glass, pane );
  // ground-floor shutters: timber, marigold or prayer-flag blue
  float shut = inR( fu, 0.08, 0.92 ) * inR( fv, 0.04, 0.78 ) * ( 1.0 - upper ) * wall;
  vec3 sc = rnd < 0.45 ? ${vec3(PALETTE.timber)} : rnd < 0.75 ? ${vec3(PALETTE.marigold)} : ${vec3(PALETTE.flagBlue)};
  sc *= 0.92 + 0.08 * step( 0.5, fract( vMetres.y / 0.12 ) );
  c = mix( c, sc, shut );
  // contact darkening where the wall meets the page
  c *= 1.0 - wall * 0.22 * ( 1.0 - smoothstep( 0.0, 0.9, vMetres.y ) );
  diffuseColor.rgb *= c;
  gPaneLit = pane * step( 0.6, rnd ) * ${vec3(PRACTICALS.shopBulb)} * ( 0.7 + 0.3 * pHash( cell + 17.0 ) );
}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gPaneLit * uPaneGlow;');
  };
  m.customProgramCacheKey = () => 'paper-facade';
  m.userData.paper = true;
  return m;
}

/**
 * The printed page for the ground, roads and paths: matte paper with small marks gathered in drifts (dust flecks and
 * pebbles in two values, from a slow world-space noise), and for roads a thin darker kerb line along both edges.
 */
export function groundPaper(paper: PaperTextures, opts: { color: string; vertexColors?: boolean; kerb?: boolean; key: string }): THREE.MeshLambertMaterial {
  const m = paperMaterial({ color: opts.color, vertexColors: opts.vertexColors ?? false, map: paper.map, normalMap: paper.normalMap, normalScale: 0.3 }); // the page's grain stays quiet under the macro lens
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGP;\nvarying vec2 vGUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vGUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGP; varying vec2 vGUv;
float gHash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  // drifts: a slow field decides where marks gather; inside, one fleck per 0.4 m cell, dark or pale
  float drift = sin( vGP.x * 0.11 + 1.3 ) * cos( vGP.z * 0.13 - 0.7 ) + 0.5 * sin( ( vGP.x + vGP.z ) * 0.31 );
  vec2 cell = floor( vGP.xz / 0.4 );
  float h = gHash( cell ), h2 = gHash( cell + 31.7 );
  vec2 q = fract( vGP.xz / 0.4 ) - 0.5 - ( vec2( h, h2 ) - 0.5 ) * 0.5;
  float ang = h * 6.2831;
  vec2 rq = mat2( cos( ang ), -sin( ang ), sin( ang ), cos( ang ) ) * q;
  float fleck = 1.0 - smoothstep( 0.8, 1.0, length( rq / vec2( 0.13, 0.07 ) ) );
  float on = step( 0.15, drift ) * step( 0.45, h2 );
  vec3 tone = h < 0.55 ? vec3( 0.80, 0.74, 0.66 ) : vec3( 1.08, 1.06, 1.02 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), tone, fleck * on );
  // large soft washes a step darker (watercolour pooling), never a hard edge
  float wash = 0.5 + 0.5 * sin( vGP.x * 0.045 + sin( vGP.z * 0.06 ) * 1.7 ) * cos( vGP.z * 0.05 - 0.4 );
  diffuseColor.rgb *= 1.0 - 0.06 * smoothstep( 0.55, 0.95, wash );
  ${opts.kerb ? '// the kerb: a thin darker line along both edges of the strip\n  float e = min( vGUv.y, 1.0 - vGUv.y );\n  diffuseColor.rgb *= 1.0 - 0.28 * ( 1.0 - smoothstep( 0.02, 0.06, e ) );' : ''}
}`);
  };
  m.customProgramCacheKey = () => `paper-ground-${opts.key}`;
  m.userData.paper = true;
  return m;
}

/**
 * Paper with an emissive term from a vertex attribute (a lamp mask): glows in `color` scaled by PANE_GLOW at night.
 * `attr` names a float attribute, or `surf.z` style access on a vec3 one.
 */
export function glowingPaper(paper: PaperTextures | null, opts: { vertexColors?: boolean; attr: string; type: 'float' | 'vec3'; expr: string; color: string; gain: number; key: string }): THREE.MeshLambertMaterial {
  const m = paperMaterial({ vertexColors: opts.vertexColors ?? false, map: paper?.map ?? null, normalMap: paper?.normalMap ?? null });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uPaneGlow = PANE_GLOW;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute ${opts.type} ${opts.attr};\nvarying float vGlowMask;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlowMask = ${opts.expr};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPaneGlow;\nvarying float vGlowMask;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += ${opts.color === 'vertex' ? 'vColor.rgb' : vec3(opts.color)} * vGlowMask * uPaneGlow * ${opts.gain.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => `paper-glow-${opts.key}`;
  m.userData.paper = true;
  return m;
}

/** Shared matte paper materials by colour (and whether the geometry carries uv for the fibre / vertex colours). */
export class PaperMaterials {
  private cache = new Map<string, THREE.Material>();
  private swept = new WeakMap<THREE.Material, Map<string, THREE.Material>>();
  constructor(readonly paper: PaperTextures) {}

  /** A matte paper card in `color`; `uv` false leaves the fibre off (geometry without uv cannot carry it). */
  matte(color: THREE.ColorRepresentation, { vertexColors = false, uv = true, side = THREE.FrontSide as THREE.Side, decal = false } = {}): THREE.MeshLambertMaterial {
    const key = `${new THREE.Color(color).getHexString()}|${vertexColors}|${uv}|${side}|${decal}`;
    let m = this.cache.get(key) as THREE.MeshLambertMaterial | undefined;
    if (!m) {
      m = paperMaterial({ color, vertexColors, side, map: uv ? this.paper.map : null, normalMap: uv ? this.paper.normalMap : null, normalScale: 0.5 });
      if (decal) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
      m.userData.paper = true;
      this.cache.set(key, m);
    }
    return m;
  }

  /** The paper version of a material loaded from a model file (colour, texture, vertex colours, glow kept). */
  convert(src: THREE.Material, hasUv: boolean): THREE.Material {
    if (src.userData.paper) return src;
    const s = src as THREE.MeshStandardMaterial;
    if (!(s.isMeshStandardMaterial || (s as unknown as THREE.MeshPhongMaterial).isMeshPhongMaterial || (s as unknown as THREE.MeshLambertMaterial).isMeshLambertMaterial)) return src;
    let byUv = this.swept.get(src);
    if (!byUv) { byUv = new Map(); this.swept.set(src, byUv); }
    const k = String(hasUv);
    let m = byUv.get(k);
    if (!m) {
      const map = s.map ?? null;
      const pm = paperMaterial({
        color: s.color, vertexColors: s.vertexColors, side: s.side,
        map: map ?? (hasUv ? this.paper.map : null), normalMap: hasUv ? this.paper.normalMap : null, normalScale: 0.4,
        alphaTest: s.alphaTest,
      });
      if (s.emissiveMap || (s.emissive && s.emissive.getHex() !== 0)) { pm.emissive.copy(s.emissive); pm.emissiveMap = s.emissiveMap; pm.emissiveIntensity = s.emissiveIntensity; }
      pm.transparent = s.transparent; pm.opacity = s.opacity;
      pm.userData.paper = true;
      byUv.set(k, pm);
      m = pm;
    }
    return m;
  }

  /** Put every lit surface under `root` on paper (meshes that already are stay as they are). */
  sweep(root: THREE.Object3D): number {
    let n = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const hasUv = !!mesh.geometry?.getAttribute('uv');
      if (Array.isArray(mesh.material)) {
        if (mesh.material.every((x) => x.userData.paper)) return;
        mesh.material = mesh.material.map((x) => this.convert(x, hasUv)); n++;
      } else if (!mesh.material.userData.paper) {
        const c = this.convert(mesh.material, hasUv);
        if (c !== mesh.material) { mesh.material = c; n++; } else mesh.material.userData.paper = true; // basic, sprite: leave, and stop re-checking
      }
    });
    return n;
  }
}
