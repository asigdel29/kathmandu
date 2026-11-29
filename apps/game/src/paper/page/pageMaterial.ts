/**
 * The printed valley page, as a paper material. The page is printed in the fragment shader from small data: two
 * land-cover weight textures (one texel per terrain vertex), two mask canvases drawn from the tile's road, river,
 * building and marking geometry, and world-space noise. Everything that has an edge (region borders, road strips,
 * river layers, step walls) is sharpened from antialiased coverage, so edges stay crisp at the closest zoom while the
 * data stays small; everything else is a function of the world position, so tile prints meet without a seam.
 *
 *  - land cover: dust-ochre page, city lots a step darker, courtyards cream, farmland as printed stepped terrace rows,
 *    region borders torn with a pale fibrous fringe;
 *  - roads: warm grey strips with a thin darker printed edge, brick herringbone in the `*-core` zones, footpaths and
 *    tracks a pale line, zebra bars at junctions;
 *  - rivers: a grey-green wash with a three-layer paper wave stack (each layer a value step lighter, drifting slowly);
 *  - contour hills: each card layer a value step lighter, the page print continuing on its top; walls are card edge.
 */
import * as THREE from 'three';
import { paperMaterial, type PaperTextures } from '../lib/paperkit-3d.js';
import { PALETTE } from '../palette.ts';

/** Simulated seconds, set by the game each frame (the river's drift reads it, so captures repeat). */
export const PAGE_TIME = { value: 0 };
/** Horizontal direction (x, z) from the ground towards the key light, set with the light rig. */
export const PAGE_LIGHT = { value: new THREE.Vector2(-0.8, 0.55).normalize() };

export interface PageUniforms {
  mask1: THREE.Texture; mask2: THREE.Texture; cover0: THREE.Texture; cover1: THREE.Texture;
  /** 1 in a `*-core` zone (brick herringbone on the roads). */
  core: number;
  hasRoads: number; hasFootprints: number; hasWater: number;
  /** log2(mask 2 px / 1024): the blur levels below are authored for 1024 px. */
  mask2Lod: number;
}

const vec3 = (hex: string) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

/** The page colours, from the spec palette; the few that are only the page's are derived from it. */
export const PAGE_COLORS = {
  urban: PALETTE.groundLight, lot: '#C7B795', courtyard: PALETTE.plaster, park: '#BDB88E', forest: '#8E9668', grass: '#C4BE94', scrub: '#BBB08C',
  crop: PALETTE.farmland, earth: PALETTE.groundDark, fringe: '#EFE6D0',
  road: PALETTE.road, roadEdge: '#6C6052', brick: '#B08A72', dirt: '#CDBF9E', dirtEdge: '#9C8E72', mark: '#EBE1CB',
  water: PALETTE.water, cardEdge: PALETTE.kraft,
} as const;

const FRAG_COMMON = /* glsl */`
uniform sampler2D uMask1; uniform sampler2D uMask2; uniform sampler2D uCover0; uniform sampler2D uCover1;
uniform float uCore; uniform float uHasRoads; uniform float uHasFoot; uniform float uHasWater; uniform float uM2Lod;
uniform float uTime; uniform vec2 uLightDir;
varying vec3 vGP; varying vec2 vLocal; varying float vKind; varying float vLevel; varying float vWallV;
float pHash( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float pNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( pHash( i ), pHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( pHash( i + vec2( 0.0, 1.0 ) ), pHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float pFbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 4; i ++ ) { s += a * pNoise( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.9375; }
float sharpen( float m ) { float w = fwidth( m ) * 0.8 + 0.035; return smoothstep( 0.5 - w, 0.5 + w, m ); }
float lumaOf( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
`;

const FRAG_PRINT = /* glsl */`
{
  vec2 w = vGP.xz;
  vec2 ql = clamp( vLocal / 800.0, 0.0, 1.0 );
  vec3 col;
  float wallK = step( 0.5, vKind );
  // ------------------------------------------------------------------ land cover, torn borders
  vec2 warp = ( vec2( pFbm( w * 0.045 ), pFbm( w * 0.045 + 41.7 ) ) - 0.47 ) * 16.0;
  vec2 qc = clamp( ( vLocal + warp ) / 800.0, 0.0, 1.0 );
  vec2 cuv = ( qc * 64.0 + 0.5 ) / 65.0;
  vec4 c0 = texture2D( uCover0, cuv ), c1 = texture2D( uCover1, cuv );
  float cw[6]; cw[0] = c0.r; cw[1] = c0.g; cw[2] = c0.b; cw[3] = c0.a; cw[4] = c1.r; cw[5] = c1.g;
  float s1 = -1.0, s2 = -1.0; int i1 = 0, i2 = 0;
  for ( int i = 0; i < 6; i ++ ) {
    float s = cw[i] + ( pNoise( w * 0.8 + float( i ) * 13.7 ) - 0.5 ) * 0.5;
    if ( s > s1 ) { s2 = s1; i2 = i1; s1 = s; i1 = i; } else if ( s > s2 ) { s2 = s; i2 = i; }
  }
  // paper colours of the six covers
  vec3 cUrban = ${vec3(PAGE_COLORS.urban)}, cLot = ${vec3(PAGE_COLORS.lot)}, cCourt = ${vec3(PAGE_COLORS.courtyard)};
  vec3 cPark = ${vec3(PAGE_COLORS.park)}, cForest = ${vec3(PAGE_COLORS.forest)}, cGrass = ${vec3(PAGE_COLORS.grass)}, cScrub = ${vec3(PAGE_COLORS.scrub)};
  vec3 cCrop = ${vec3(PAGE_COLORS.crop)}, cEarth = ${vec3(PAGE_COLORS.earth)}, cFringe = ${vec3(PAGE_COLORS.fringe)};
  // built-up: footprint density from the blurred mask: lots darker, open ground inside a built-up area cream
  float dens12 = uHasFoot > 0.5 ? textureLod( uMask2, ql, 4.0 + uM2Lod ).g : 0.0;
  float dens35 = uHasFoot > 0.5 ? textureLod( uMask2, ql, 5.6 + uM2Lod ).g : 0.0;
  float dens60 = uHasFoot > 0.5 ? textureLod( uMask2, ql, 6.3 + uM2Lod ).g : 0.0;
  float dens120 = uHasFoot > 0.5 ? textureLod( uMask2, ql, 7.3 + uM2Lod ).g : 0.0;
  float lot = smoothstep( 0.28, 0.62, dens12 );
  // open ground with built-up land around it: a courtyard or plaza, paved in cream slabs with printed joints
  float dens6 = uHasFoot > 0.5 ? textureLod( uMask2, ql, 3.0 + uM2Lod ).g : 0.0;
  float court = ( 1.0 - smoothstep( 0.04, 0.3, dens6 ) ) * smoothstep( 0.012, 0.06, max( dens60, dens120 * 1.6 ) );
  vec3 urban = mix( cUrban, cLot, lot * 0.9 );
  {
    vec2 pv = w / vec2( 1.1, 0.55 ); float prow = floor( pv.y ); pv.x += prow * 0.5; vec2 pf = fract( pv );
    float jd = min( min( pf.x, 1.0 - pf.x ) * 1.1, min( pf.y, 1.0 - pf.y ) * 0.55 );
    float joint = 1.0 - smoothstep( 0.026, 0.04, jd );
    vec3 paved = cCourt * ( 0.88 + 0.2 * step( 0.5, pHash( floor( pv ) + prow * 3.7 ) ) * pHash( floor( pv ) + 1.3 ) + 0.06 * pHash( floor( pv ) + 7.7 ) ) * ( 0.97 + 0.06 * pFbm( w * 0.5 ) );
    paved = mix( paved, paved * 0.46, joint );
    urban = mix( urban, paved, court * 0.92 );
  }
  // farmland: printed stepped terrace rows in parcels, lanes of bare earth between them
  vec2 pw = w + ( vec2( pFbm( w * 0.02 + 5.0 ), pFbm( w * 0.02 + 23.0 ) ) - 0.47 ) * 26.0 + ( vec2( pNoise( w * 0.11 ), pNoise( w * 0.11 + 9.0 ) ) - 0.5 ) * 3.0;
  vec2 cell = floor( pw / 70.0 );
  float ang = ( pHash( cell ) - 0.5 ) * 1.3 + 0.35;
  float pitch = 3.0 + 1.8 * pHash( cell + 7.0 );
  float row = fract( dot( pw, vec2( cos( ang ), sin( ang ) ) ) / pitch + pHash( cell + 3.0 ) );
  float band = smoothstep( 0.09, 0.15, row ) * ( 1.0 - smoothstep( 0.86, 0.92, row ) );
  vec3 crop = cCrop * ( 0.9 + 0.16 * row ) * ( 0.96 + 0.08 * pHash( cell + 11.0 ) );
  vec3 farm = mix( cEarth, crop, band );
  farm = mix( farm, cEarth * 0.7, 1.0 - smoothstep( 0.0, 0.035, abs( row - 0.105 ) ) ); // the dark riser of each terrace
  farm = mix( farm, cCrop * 1.12, ( 1.0 - smoothstep( 0.0, 0.03, abs( row - 0.19 ) ) ) * 0.6 ); // the lit lip above it
  vec2 fc = fract( pw / 70.0 );
  float lane = 1.0 - smoothstep( 0.4, 1.2, min( min( fc.x, 1.0 - fc.x ), min( fc.y, 1.0 - fc.y ) ) * 70.0 );
  farm = mix( farm, cEarth, lane );
  // forest and park: dapple of darker and paler marks in drifts
  float dapple = smoothstep( 0.55, 0.75, pNoise( w * 1.3 ) ) * 0.14 - smoothstep( 0.62, 0.8, pNoise( w * 1.9 + 9.0 ) ) * 0.08;
  vec3 cols[6]; cols[0] = urban; cols[1] = cPark * ( 1.0 + dapple * 0.6 ); cols[2] = cForest * ( 1.0 + dapple ); cols[3] = farm; cols[4] = cGrass; cols[5] = cScrub;
  vec3 ca = urban, cb = urban;
  for ( int i = 0; i < 6; i ++ ) { if ( i == i1 ) ca = cols[i]; if ( i == i2 ) cb = cols[i]; }
  col = ca;
  // the pale fibrous fringe where two covers meet (the border is torn paper, not an outline)
  float fib = smoothstep( 0.32, 0.72, pNoise( w * 3.1 ) * 0.6 + pNoise( w * 8.3 ) * 0.4 );
  float fr = ( 1.0 - smoothstep( 0.0, 0.10, s1 - s2 ) ) * fib * smoothstep( 0.015, 0.07, distance( ca, cb ) );
  col = mix( col, cFringe, fr * 0.75 );
  // watercolour washes and quiet marks in drifts
  col *= 0.965 + 0.07 * pFbm( w * 0.11 );
  col *= 0.985 + 0.03 * pNoise( w * 5.0 );
  col *= 0.975 + 0.05 * pNoise( w * 17.0 );  // the paper's tooth
  float drift = smoothstep( 0.25, 0.8, pFbm( w * 0.05 + 3.3 ) );
  vec2 fcell = floor( w / 0.45 ); float fh = pHash( fcell ), fh2 = pHash( fcell + 31.7 );
  vec2 fq = fract( w / 0.45 ) - 0.5 - ( vec2( fh, fh2 ) - 0.5 ) * 0.5;
  float fleck = 1.0 - smoothstep( 0.85, 1.0, length( fq / vec2( 0.14, 0.08 ) ) );
  col *= mix( 1.0, fh < 0.55 ? 0.88 : 1.07, fleck * drift * step( 0.4, fh2 ) );
  // pebbles gathered in drifts: small dark and pale stones with crisp edges
  {
    vec2 pc = floor( w / 0.7 ); float ph = pHash( pc + 3.1 ), ph2 = pHash( pc + 9.7 );
    vec2 pq = fract( w / 0.7 ) - 0.5 - ( vec2( ph, ph2 ) - 0.5 ) * 0.5;
    float pr = 0.045 + 0.06 * ph2;
    float peb = 1.0 - smoothstep( pr * 0.82, pr, length( pq * 0.7 ) );
    float pdrift = smoothstep( 0.2, 0.55, pFbm( w * 0.07 + 8.0 ) );
    float on = peb * pdrift * step( 0.25, ph );
    col *= mix( 1.0, ph2 < 0.6 ? 0.85 : 1.07, on );
  }

  // ------------------------------------------------------------------ river: wash + a three-layer paper wave stack
  float riv = 0.0;
  if ( uHasWater > 0.5 ) {
    riv = sharpen( texture2D( uMask2, ql ).r );
    vec3 cW = ${vec3(PAGE_COLORS.water)};
    vec2 L = uLightDir;
    vec2 wob = vec2( sin( w.y * 0.33 + uTime * 0.21 ) + 0.6 * sin( w.y * 0.9 - uTime * 0.17 ), cos( w.x * 0.29 - uTime * 0.18 ) + 0.6 * sin( w.x * 0.8 + uTime * 0.14 ) ) * 0.5;
    vec3 wc = cW * ( 0.98 + 0.04 * pFbm( w * 0.4 ) );
    // layer insets from the blurred mask; shadow on the layer below and a pale lip on each lit edge
    float lv[3]; lv[0] = 0.62; lv[1] = 0.74; lv[2] = 0.86;
    for ( int j = 0; j < 3; j ++ ) {
      vec2 o = wob * ( 1.0 + float( j ) * 0.35 ) / 800.0;
      float I = smoothstep( lv[j] - 0.012, lv[j] + 0.012, textureLod( uMask2, ql + o, 3.4 + uM2Lod ).r );
      float Is = smoothstep( lv[j] - 0.012, lv[j] + 0.012, textureLod( uMask2, ql + o + L * 0.5 / 800.0, 3.4 + uM2Lod ).r );
      float Il = smoothstep( lv[j] - 0.012, lv[j] + 0.012, textureLod( uMask2, ql + o + L * 0.12 / 800.0, 3.4 + uM2Lod ).r );
      wc *= 1.0 - 0.2 * Is * ( 1.0 - I );              // the layer's soft shadow on the one below
      wc = mix( wc, cW * ( 1.0 + 0.1 * float( j + 1 ) ), I );
      wc = mix( wc, wc * 1.14, I * ( 1.0 - Il ) * 0.7 );
    }
    col = mix( col, wc * 1.0, riv );
  }

  // ------------------------------------------------------------------ roads, footpaths and markings
  if ( uHasRoads > 0.5 ) {
    vec4 m1 = texture2D( uMask1, ql );
    float e = 0.32 / 800.0;
    float ra = sharpen( m1.r ), rd = sharpen( m1.g ), mk = sharpen( m1.b );
    float ri = min( min( texture2D( uMask1, ql + vec2( e, 0.0 ) ).r, texture2D( uMask1, ql - vec2( e, 0.0 ) ).r ), min( texture2D( uMask1, ql + vec2( 0.0, e ) ).r, texture2D( uMask1, ql - vec2( 0.0, e ) ).r ) );
    float di = min( min( texture2D( uMask1, ql + vec2( e, 0.0 ) ).g, texture2D( uMask1, ql - vec2( e, 0.0 ) ).g ), min( texture2D( uMask1, ql + vec2( 0.0, e ) ).g, texture2D( uMask1, ql - vec2( 0.0, e ) ).g ) );
    float roadEdge = ra * ( 1.0 - sharpen( ri ) ), dirtEdge = rd * ( 1.0 - sharpen( di ) );
    // footpaths and tracks: a pale line (brick-set small in the old cores)
    vec3 cDirt = ${vec3(PAGE_COLORS.dirt)};
    vec3 dcol = cDirt * ( 0.97 + 0.06 * pNoise( w * 4.0 ) );
    if ( uCore > 0.5 ) {
      vec2 p = w / 0.2; float rowi = floor( p.y ); p.x += rowi * 0.5; vec2 bf = fract( p );
      float seam = 1.0 - smoothstep( 0.0, 0.1, min( min( bf.x, 1.0 - bf.x ), min( bf.y, 1.0 - bf.y ) ) );
      dcol *= ( 0.94 + 0.1 * pHash( floor( p ) + rowi ) ) * ( 1.0 - 0.1 * seam );
    }
    col = mix( col, dcol, rd );
    col = mix( col, ${vec3(PAGE_COLORS.dirtEdge)}, dirtEdge * 0.55 );
    // asphalt: warm grey, flecked; brick herringbone in the *-core zones
    vec3 cRoad = ${vec3(PAGE_COLORS.road)};
    vec3 rcol = cRoad * ( 0.95 + 0.1 * pFbm( w * 0.9 ) );
    float rfleck = 1.0 - smoothstep( 0.7, 1.0, length( fq / vec2( 0.12, 0.07 ) ) );
    rcol *= mix( 1.0, fh < 0.5 ? 0.88 : 1.08, rfleck * step( 0.35, fh2 ) );
    if ( uCore > 0.5 ) {
      float L2 = 0.36, W2 = 0.18;
      float k = floor( w.x / L2 ), xf = fract( w.x / L2 );
      float sg = mod( k, 2.0 ) < 0.5 ? 1.0 : -1.0;
      float u = w.y / W2 + sg * xf * ( L2 / W2 ) * 0.5;
      float bj = floor( u ), bf = fract( u );
      float seam = max( 1.0 - smoothstep( 0.0, 0.09, bf ), 1.0 - smoothstep( 0.0, 0.07, min( xf, 1.0 - xf ) ) * 0.6 );
      float tone = pHash( vec2( k, bj ) + floor( w / 40.0 ) );
      vec3 b = mix( cRoad, ${vec3(PAGE_COLORS.brick)}, 0.2 ) * ( 0.9 + 0.2 * tone );
      rcol = mix( b, b * 0.72, seam * 0.8 ) * ( 0.97 + 0.06 * pFbm( w * 0.9 ) );
    }
    col = mix( col, rcol, ra );
    col = mix( col, ${vec3(PAGE_COLORS.roadEdge)}, roadEdge * 0.75 );
    col = mix( col, ${vec3(PAGE_COLORS.mark)}, mk * max( ra, 0.0 ) );
  }

  // ------------------------------------------------------------------ contour hills: a value step lighter per card layer
  float lvl = min( max( vLevel, 0.0 ), 7.0 );   // eight value steps are enough: a hill of fifteen cards tops out pale, never white
  col = mix( col, cFringe, 0.02 * lvl );
  col *= 1.0 + 0.035 * lvl;
  if ( wallK > 0.5 ) {
    // the cut edge of the card stack: construction card, a step darker than the top, a pale lip, contact at the foot
    vec3 cardc = mix( col, ${vec3(PAGE_COLORS.cardEdge)} * ( 1.0 + 0.035 * lvl ), 0.55 ) * 0.84;
    float sheet = smoothstep( 0.46, 0.5, abs( fract( vGP.y / 0.9 ) - 0.5 ) ) * 0.06;
    cardc *= 1.0 - sheet;
    cardc *= 0.96 + 0.08 * pNoise( vec2( vGP.y * 2.6, ( vGP.x + vGP.z ) * 0.04 ) );
    col = cardc;
    col *= 0.62 + 0.38 * smoothstep( 0.0, 1.1, vWallV );
  }
  diffuseColor.rgb *= col;
}
`;

/**
 * A page material for one tile: the shared shader with this tile's textures. Materials are cheap (the program is
 * shared through the cache key); the textures are the tile's own and are disposed with it.
 */
export function createPageMaterial(paper: PaperTextures, u: PageUniforms): THREE.MeshLambertMaterial {
  const m = paperMaterial({ color: '#ffffff', map: paper.map, normalMap: paper.normalMap, normalScale: 0.45 });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    Object.assign(shader.uniforms, {
      uMask1: { value: u.mask1 }, uMask2: { value: u.mask2 }, uCover0: { value: u.cover0 }, uCover1: { value: u.cover1 },
      uCore: { value: u.core }, uHasRoads: { value: u.hasRoads }, uHasFoot: { value: u.hasFootprints }, uHasWater: { value: u.hasWater }, uM2Lod: { value: u.mask2Lod },
      uTime: PAGE_TIME, uLightDir: PAGE_LIGHT,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nattribute float aLevel;\nattribute float aWallV;\nvarying vec3 vGP; varying vec2 vLocal; varying float vKind; varying float vLevel; varying float vWallV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vLocal = transformed.xz; vKind = aKind; vLevel = aLevel; vWallV = aWallV;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_COMMON}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${FRAG_PRINT}`);
  };
  m.customProgramCacheKey = () => 'paper-page-v1';
  m.userData.paper = true;
  return m;
}
