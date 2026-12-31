/**
 * The building materials: printed facades (walls) and printed roofs, both reading the shared print arrays and both
 * rising on a crease (the vertex shader folds each wall quad out flat about its own base edge, and carries the roof
 * lid along the far wall's top edge), plus the shadow-pass twins so cast shadows follow the folding card, and the
 * plain paper material of the far ring (no print, no rise).
 *
 * Expected geometry (the pipeline's buildings.glb, with the bake's attributes): `uv` in metres (walls: along the
 * facade and up it; flat roofs: world x, z; pitched roofs: along the ridge, down from it), `_style`, and
 *   `_bld` = (print variant, eave height, rise start, fold start)   rise / fold start in seconds of the rise clock
 *   `_bhg` = (base y, unused, unused, seed 0..1)
 */
import * as THREE from 'three';
import { paperMaterial, type PaperTextures } from '../lib/paperkit-3d.js';
import styles from '../../../../../world/style/building-styles.json';
import { PALETTE, PRACTICALS } from '../palette.ts';
import { FAR_ROOF, PANE_GLOW } from '../materials.ts';
import { CURVE_HZ, CURVE_N, LID_LAG_S, LID_LIFT_M, WALL_LIFT_M, WALL_LIFT_SPREAD_M, type RiseClock } from './rise.ts';
import { BANDS, CELL_M, FACADE_STYLES, PARAPET_M, ROOF_KINDS, STOREY_M, VARIANTS } from './prints.ts';
import type { PrintAtlas } from './atlas.ts';

const NAMES = styles.styles as readonly string[];
const idx = (s: string) => NAMES.indexOf(s);
const vec3 = (hex: string) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

/** Window columns across one 8 m cell per style (the night shader hashes lit panes by column and storey). */
export const WINDOW_COLS: Record<string, number> = { newari_brick: 2, rcc_plaster_white: 2, rcc_plaster_pastel: 2, rcc_unfinished: 2, commercial_glass: 4, tin_shed: 4, temple_brick: 2, institutional: 2, tile_roof: 2 };
/** Share of the panes that are lit at full night. */
export const LIT_SHARE = 0.42;

const VERT_COMMON = `
attribute vec4 _bld;
attribute vec4 _bhg;
uniform float uRiseTime;
uniform sampler2D uRiseCurve;
float riseCurve( float t, int row, float start ) {
  if ( t <= 0.0 ) return start;
  float f = t * ${CURVE_HZ.toFixed(1)};
  int i = int( f );
  if ( i >= ${CURVE_N - 1} ) return texelFetch( uRiseCurve, ivec2( ${CURVE_N - 1}, row ), 0 ).r;
  float a = texelFetch( uRiseCurve, ivec2( i, row ), 0 ).r, b = texelFetch( uRiseCurve, ivec2( i + 1, row ), 0 ).r;
  return mix( a, b, f - float( i ) );
}
// the flap p of this building: 0 lying flat, 1 upright, above 1 the overshoot; the fold (after its start) wins
float risePhase( float lag ) {
  float tf = uRiseTime - _bld.w - lag;
  if ( tf >= 0.0 ) return riseCurve( tf, 1, 1.0 );
  return riseCurve( uRiseTime - _bld.z - lag, 0, 0.0 );
}
`;

/**
 * Walls: each quad hinges on its own base edge and falls inward, outer face up, so a folded building is a stack of
 * printed cards lying on its footprint (a paper tube flattened). Roofs: the lid closes straight down onto them, last.
 */
function displace(kind: 'wall' | 'roof'): string {
  if (kind === 'roof') return `
{
  vec4 gw = modelMatrix * vec4( transformed, 1.0 );
  float gp = risePhase( ${LID_LAG_S.toFixed(3)} );
  float gphi = ( 1.0 - gp ) * 1.5707963;
  gw.y += _bld.y * ( cos( gphi ) - 1.0 ) + ( 1.0 - gp ) * ${LID_LIFT_M.toFixed(3)};
  transformed = ( inverse( modelMatrix ) * gw ).xyz;
}`;
  return `
{
  vec4 gw = modelMatrix * vec4( transformed, 1.0 );
  float gp = risePhase( 0.0 );
  float gphi = ( 1.0 - gp ) * 1.5707963;
  vec3 gn = normalize( vec3( ( mat3( modelMatrix ) * normal ).xz, 0.0 ).xzy );
  float gh = gw.y - _bhg.x;
  // every wall lies a hair above the next (a hash of its facing and the building), so stacked cards never share a plane
  float gl = ${WALL_LIFT_M.toFixed(3)} + ${WALL_LIFT_SPREAD_M.toFixed(3)} * fract( sin( dot( gn.xz, vec2( 12.9898, 78.233 ) ) + _bhg.w * 37.719 ) * 43758.5453 );
  gw.xyz = vec3( gw.x, _bhg.x + ( 1.0 - gp ) * gl, gw.z ) - gn * ( gh * sin( gphi ) ) + vec3( 0.0, gh * cos( gphi ), 0.0 );
  transformed = ( inverse( modelMatrix ) * gw ).xyz;
}`;
}

const NORMAL_FOLD = `
{
  float gph = ( 1.0 - risePhase( 0.0 ) ) * 1.5707963;
  vec3 gn0 = normalize( vec3( objectNormal.x, 0.0, objectNormal.z ) );
  objectNormal = gn0 * cos( gph ) + vec3( 0.0, 1.0, 0.0 ) * sin( gph );
}`;

function uniformsOf(shader: { uniforms: Record<string, { value: unknown }> }, rise: RiseClock): void {
  shader.uniforms.uRiseTime = rise.time;
  shader.uniforms.uRiseCurve = rise.curve;
}

const VARYINGS = 'varying vec4 vBld;\nvarying vec4 vBhg;\nvarying float vStyleV;\nvarying vec2 vUvM;\n';

function patchVertex(shader: { vertexShader: string }, kind: 'wall' | 'roof'): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float _style;\n${VARYINGS}${VERT_COMMON}`)
    .replace('#include <beginnormal_vertex>', kind === 'wall' ? `#include <beginnormal_vertex>\n${NORMAL_FOLD}` : '#include <beginnormal_vertex>')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBld = _bld; vBhg = _bhg; vStyleV = _style; vUvM = uv;\n${displace(kind)}`);
}

const FRAG_HASH = `
float bHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
`;

function windowColsGLSL(): string {
  return FACADE_STYLES.map((s, i) => `${i === 0 ? '' : 'else '}if ( s == ${i} ) c = ${(WINDOW_COLS[s] ?? 2).toFixed(1)};`).join('\n  ');
}

/** The printed wall: the storeys of the print read from the building's height, lit panes at night. */
export function facadeWallMaterial(paper: PaperTextures, atlas: PrintAtlas, rise: RiseClock): THREE.MeshLambertMaterial {
  const m = paperMaterial({ map: paper.map, normalMap: paper.normalMap, normalScale: 0.4, side: THREE.DoubleSide });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    uniformsOf(shader, rise);
    shader.uniforms.uFacades = { value: atlas.facades };
    shader.uniforms.uPaneGlow = PANE_GLOW;
    patchVertex(shader, 'wall');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform highp sampler2DArray uFacades;
uniform float uPaneGlow;
${VARYINGS}${FRAG_HASH}
vec3 gLit = vec3( 0.0 );
float windowCols( int s ) {
  float c = 2.0;
  ${windowColsGLSL()}
  return c;
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float um = vUvM.x, vm = vUvM.y, H = vBld.y;
  vec3 fib = diffuseColor.rgb;
  int s = int( vStyleV + 0.5 ), variant = int( vBld.x + 0.5 );
  float gnd = ${STOREY_M.toFixed(1)}, par = ${PARAPET_M.toFixed(1)};
  float cv, storey = 0.0;
  if ( H < gnd + par + 1.2 ) {
    // a one-storey building: the ground floor is squeezed to fit under the parapet
    float k = max( H - par, 0.5 ) / gnd;
    if ( vm < H - par ) cv = vm / k;
    else if ( vm < H ) cv = ${BANDS.top[0].toFixed(1)} + ( vm - ( H - par ) );
    else cv = 6.95 + fract( ( vm - H ) );
  } else {
    // upper floors repeat the print's storey band, stretched a little so a whole number of storeys fits
    float mid = H - par - gnd, n = max( 1.0, floor( mid / ${STOREY_M.toFixed(1)} + 0.5 ) ), sh = mid / n;
    if ( vm < gnd ) cv = vm;
    else if ( vm < H - par ) { float f = ( vm - gnd ) / sh; storey = min( floor( f ), n - 1.0 ); cv = ${STOREY_M.toFixed(1)} + clamp( f - storey, 0.0, 1.0 ) * ${STOREY_M.toFixed(1)}; }
    else if ( vm < H ) cv = ${BANDS.top[0].toFixed(1)} + ( vm - ( H - par ) );
    else cv = 6.95 + fract( ( vm - H ) );
  }
  vec2 gc = vec2( um, vm ) / ${CELL_M.toFixed(1)};
  // a long wall repeats the print every 8 m: each repeat reads the next variant of the style, so no two neighbouring bays are twins
  int variantHere = ( variant + int( mod( floor( um / ${CELL_M.toFixed(1)} ), ${VARIANTS}.0 ) ) ) % ${VARIANTS};
  vec4 tex = textureGrad( uFacades, vec3( um / ${CELL_M.toFixed(1)}, cv / ${CELL_M.toFixed(1)}, float( s * ${VARIANTS} + variantHere ) ), dFdx( gc ), dFdy( gc ) );
  vec3 c = tex.rgb * ( 1.0 + ( vBhg.w - 0.5 ) * 0.1 );
  // contact darkening where the wall meets the page
  c *= 1.0 - 0.2 * ( 1.0 - smoothstep( 0.0, 0.9, vm ) );
  diffuseColor.rgb *= c;
  // the back of the card (seen when a wall lies flat, or through a parapet): plain kraft, no print
  if ( !gl_FrontFacing ) diffuseColor.rgb = fib * ${vec3(PALETTE.kraft)};
  // lit panes: 42 % of them, chosen per building, column and storey; shop bulbs below, butter lamps above
  float cols = windowCols( s );
  float col = floor( fract( um / ${CELL_M.toFixed(1)} ) * cols ) + 11.0 * floor( um / ${CELL_M.toFixed(1)} );
  float row = cv < gnd ? -1.0 : storey;
  float rnd = bHash( vec3( col, row, vBhg.w * 91.7 ) );
  float lit = step( rnd, ${LIT_SHARE.toFixed(2)} );
  gLit = tex.a * lit * ( cv < gnd ? ${vec3(PRACTICALS.shopBulb)} : mix( ${vec3(PRACTICALS.butterLamp)}, ${vec3(PRACTICALS.shopBulb)}, bHash( vec3( col, row, 3.3 ) ) ) ) * ( 0.75 + 0.25 * bHash( vec3( col, row, 7.1 ) ) );
}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gLit * uPaneGlow;');
  };
  m.customProgramCacheKey = () => 'paper-facade-wall';
  m.userData.paper = true;
  return m;
}

/** The printed roof: poured slab, corrugated tin or kraft tile rows from the building's style and pitch. */
export function facadeRoofMaterial(paper: PaperTextures, atlas: PrintAtlas, rise: RiseClock): THREE.MeshLambertMaterial {
  const m = paperMaterial({ map: paper.map, normalMap: paper.normalMap, normalScale: 0.4 });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    uniformsOf(shader, rise);
    shader.uniforms.uRoofs = { value: atlas.roofs };
    shader.uniforms.uFarRoof = FAR_ROOF;
    patchVertex(shader, 'roof');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform highp sampler2DArray uRoofs;
uniform float uFarRoof;
${FRAG_HASH}
${VARYINGS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  int s = int( vStyleV + 0.5 ), variant = int( vBld.x + 0.5 );
  int kind = s == ${idx('tile_roof')} ? ${ROOF_KINDS.indexOf('tile')} : s == ${idx('tin_shed')} ? ${ROOF_KINDS.indexOf('tin')} : ${ROOF_KINDS.indexOf('flat')};
  vec2 g = vUvM / ${CELL_M.toFixed(1)};
  // a big roof repeats the print every 8 m: each repeat takes a different variant of it, so nothing is stamped
  float cellHash = bHash( vec3( floor( g ), vBhg.w * 13.0 ) );
  int variantHere = ( variant + int( cellHash * ${VARIANTS}.0 ) ) % ${VARIANTS};
  vec4 tex = textureGrad( uRoofs, vec3( g, float( kind * ${VARIANTS} + variantHere ) ), dFdx( g ), dFdy( g ) );
  vec3 c = tex.rgb * ( 1.0 + ( vBhg.w - 0.5 ) * 0.1 );
  if ( s != ${idx('tile_roof')} ) c = mix( c, ${vec3(PALETTE.roofFar)}, uFarRoof );
  diffuseColor.rgb *= c;
}`);
  };
  m.customProgramCacheKey = () => 'paper-facade-roof';
  m.userData.paper = true;
  return m;
}

/** Shadow-pass twin: the depth the key light sees follows the folding card. */
export function risingDepthMaterial(kind: 'wall' | 'roof', rise: RiseClock): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (shader) => {
    uniformsOf(shader, rise);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_COMMON}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${displace(kind)}`);
  };
  m.customProgramCacheKey = () => `paper-rise-depth-${kind}`;
  return m;
}

/** Facade colours of the far ring: plain card in the style's colour, flat roofs a step lighter, no print and no rise. */
export const PLAIN_COLORS: Record<string, string> = {
  newari_brick: PALETTE.brick, rcc_plaster_white: PALETTE.plaster, rcc_plaster_pastel: '#E6CBA8', rcc_unfinished: PALETTE.rcc,
  commercial_glass: '#B9BDB4', tin_shed: '#7391AC', temple_brick: PALETTE.brickDeep, institutional: '#E8DCC0', tile_roof: PALETTE.kraft,
};

export function plainBuildingMaterial(paper: PaperTextures): THREE.MeshLambertMaterial {
  const m = paperMaterial({ map: paper.map, normalMap: paper.normalMap, normalScale: 0.5 });
  const base = m.onBeforeCompile;
  const table = NAMES.map((s, i) => `${i === 0 ? '' : 'else '}if ( s == ${i} ) c = ${vec3(PLAIN_COLORS[s] ?? PALETTE.plaster)};`).join('\n    ');
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uFarRoof = FAR_ROOF;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _style;\nvarying float vStyleP;\nvarying vec3 vWNP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStyleP = _style; vWNP = normalize( mat3( modelMatrix ) * objectNormal );');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vStyleP; varying vec3 vWNP; uniform float uFarRoof;
vec3 plainColor( int s ) {
    vec3 c = ${vec3(PALETTE.plaster)};
    ${table}
    return c;
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  int s = int( vStyleP + 0.5 );
  vec3 c = plainColor( s );
  if ( vWNP.y > 0.5 && s != ${idx('tile_roof')} ) c = mix( ${vec3('#D2CBBB')}, ${vec3(PALETTE.roofFar)}, uFarRoof );
  diffuseColor.rgb *= c;
}`);
  };
  m.customProgramCacheKey = () => 'paper-building-plain';
  m.userData.paper = true;
  return m;
}
