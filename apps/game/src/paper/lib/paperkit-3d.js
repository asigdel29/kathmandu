// papercraft / paperkit-3d.js
// three.js building blocks for paper worlds: a dead-matte paper material (wrap light, a shadow leak in the world's
// colour, back-lit translucency), cut cards with real thickness and a printed cut edge, springs and hinges, the
// structure types' constructors (references/structures.md), a key / fill rig with
// contact-hardening soft shadows (PCSS), and a macro-lens post chain (tilt-shift DOF from depth AND screen height,
// light falloff, silhouette depth line, ACES grade, display-space haze, vignette, grain).
// Pairs with paperkit-2d.js for every texture. Tested with three r187 (import map or bundler providing 'three').
// Units are yours; the defaults assume 1 unit = 1 cm (a 3.6 cm hero, 0.08 cm card).
import * as THREE from 'three';
import { paperSheet, normalMap as sheetNormal, rng, mix } from './paperkit-2d.js';
import { Spring, FlapSpring, windSway, WalkField } from './paper-motion.js';
export { Spring, FlapSpring, windSway, WalkField };

// ---------------------------------------------------------------------------------------------------------------
// paper surface
// ---------------------------------------------------------------------------------------------------------------

/**
 * Shared paper textures: a tileable sheet (albedo detail) and its normal map. `unitsPerTile` = how much paper one
 * 512 px tile covers. Fibre must stay a few screen pixels wide where it is seen (5-8 cm per tile at macro distance).
 */
export function paperTextures(renderer, { color = '#f6efe2', seed = 7, size = 512, unitsPerTile = 6, normalStrength = 2.5, fibres = 1, mottle = 0.05 } = {}) {
  const sheet = paperSheet({ size, color, seed, fibres, mottle });
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = aniso;
  map.repeat.set(1 / unitsPerTile, 1 / unitsPerTile);
  const nrm = new THREE.CanvasTexture(sheetNormal(sheet, normalStrength));
  nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping;
  nrm.anisotropy = aniso;
  nrm.repeat.set(1 / unitsPerTile, 1 / unitsPerTile);
  return { sheet, map, normalMap: nrm, unitsPerTile };
}

/** Look of the paper BRDF, shared by every paper material (change values at runtime, they are uniforms). */
export const PAPER_LIGHT = {
  wrap: { value: 0.3 },                                   // soft terminator: 0 = Lambert, 0.3 day, 0.42 night
  leak: { value: new THREE.Color('#a0602c') },            // what a shadow lets through, never black: the world's shadow colour (default: a warm ground's day amber; lilac-blue on snow, teal under water, navy at night)
  trans: { value: 0.3 },                                  // back-lit glow of thin card
  transTint: { value: new THREE.Color('#ffb070') },       // warm by day; make it cool and weak at night
};

const LAMBERT_PAPER = /* glsl */`
varying vec3 vViewPosition;
uniform float uPaperWrap; uniform vec3 uPaperLeak; uniform float uPaperTrans; uniform vec3 uPaperTransTint;
float gPaperShadow = 1.0; float gPaperShadowT = 1.0;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = dot( geometryNormal, directLight.direction );
  float front = saturate( ( nl + uPaperWrap ) / ( 1.0 + uPaperWrap ) );
  vec3 irradiance = front * directLight.color * mix( uPaperLeak, vec3( 1.0 ), gPaperShadow );
  float back = saturate( ( - nl + 0.1 ) / 1.1 );
  irradiance += back * uPaperTrans * uPaperTransTint * directLight.color * gPaperShadowT;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  gPaperShadow = 1.0; gPaperShadowT = 1.0;
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;

let lightsPatched = null;
function paperLightsChunk() {
  if (lightsPatched !== null) return lightsPatched;
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const key = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
  const at = src.indexOf(key);
  if (at < 0) { console.warn('papercraft: lights chunk changed; paper shadows fall back to plain multiply'); lightsPatched = src; return src; }
  const end = src.indexOf(';', at) + 1;
  const call = src.slice(at + 'directLight.color *= '.length, end);
  lightsPatched = src.slice(0, at) + 'gPaperShadow = ' + call + '\n#ifdef PAPERCRAFT_PCSS\ngPaperShadowT = orLitT;\n#else\ngPaperShadowT = gPaperShadow;\n#endif\n' + src.slice(end);
  return lightsPatched;
}

/**
 * Dead-matte paper: Lambert with a soft terminator, shadows that leak the world's colour instead of going black, and a back-lit
 * glow. No specular, no environment reflection: any GGX sheen at grazing angles reads as plastic or wet.
 */
export function paperMaterial({ color = '#ffffff', map = null, normalMap = null, normalScale = 0.4, side = THREE.FrontSide, emissive = null, emissiveIntensity = 1, vertexColors = false, alphaTest = 0 } = {}) {
  const m = new THREE.MeshLambertMaterial({ color, map, normalMap, side, vertexColors, ...(alphaTest > 0 ? { alphaTest } : {}) });
  if (normalMap) m.normalScale.set(normalScale, normalScale);
  if (emissive) { m.emissive.set(emissive); m.emissiveIntensity = emissiveIntensity; }
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPaperWrap = PAPER_LIGHT.wrap;
    shader.uniforms.uPaperLeak = PAPER_LIGHT.leak;
    shader.uniforms.uPaperTrans = PAPER_LIGHT.trans;
    shader.uniforms.uPaperTransTint = PAPER_LIGHT.transTint;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_lambert_pars_fragment>', LAMBERT_PAPER)
      .replace('#include <lights_fragment_begin>', paperLightsChunk());
  };
  m.customProgramCacheKey = () => (alphaTest > 0 ? 'papercraft-paper-cutout' : 'papercraft-paper');
  return m;
}

/** A copy of a paper material that keeps its paper lighting (three's clone() drops onBeforeCompile) and shares its
 *  textures (no second upload): a second plane, a tinted twin, the same print on another card. */
export function cloneMaterial(m) {
  const c = m.clone();
  c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
  return c;
}

// ---------------------------------------------------------------------------------------------------------------
// cards: a cut outline extruded to paper thickness; the print carries the cut edge INSIDE the silhouette (a thin dark
// line + a pale highlight on the lit edges only, none on folds); card sides a darker copy of the print (never a pale
// side strip: it reads as a sticker halo; never a second rim on top of the printed one)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Patch three's BASIC shadow path into PCSS (blocker search + variable-width filter): crisp where a card meets the
 * page, wider with the gap - the cue that separates stacked paper layers. Also records a "thick" lit fraction that
 * ignores blockers within one sheet thickness, so a card never shadows its own back (for back-lit glow).
 * Call once after creating the key light, before the first render; set renderer.shadowMap.type = THREE.BasicShadowMap.
 * softness = penumbra width per unit of caster-receiver gap (0.2-0.3 = big soft window light; the sun is 0.01).
 */
export function enableSoftShadows(light, { softness = 0.26, maxPenumbra = 1.2, minPenumbra = 0.02, sheet = 0.3, blockerSamples = 16, filterSamples = 24 } = {}) {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes('papercraftPCSS')) return true;
  const cam = light.shadow.camera;
  const width = cam.right - cam.left, range = cam.far - cam.near;
  const f = (v) => v.toFixed(6);
  const fn = /* glsl */`
#define PAPERCRAFT_PCSS
#define OR_SEARCH_UV ${f(maxPenumbra / width)}
#define OR_PENUMBRA ${f((range * softness) / width)}
#define OR_MIN_UV ${f(minPenumbra / width)}
#define OR_THICK ${f(sheet / range)}
float orLitT = 1.0;
float orIGN( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
vec2 orVogel( int i, int n, float phi ) { float r = sqrt( ( float( i ) + 0.5 ) / float( n ) ); float t = float( i ) * 2.39996323 + phi; return vec2( cos( t ), sin( t ) ) * r; }
float papercraftPCSS( sampler2D sm, vec2 uv, float zr ) {
  float phi = orIGN( gl_FragCoord.xy ) * 6.2831853;
  float blk = 0.0; float n = 0.0;
  for ( int i = 0; i < ${blockerSamples}; i ++ ) {
    float d = textureLod( sm, uv + orVogel( i, ${blockerSamples}, phi ) * OR_SEARCH_UV, 0.0 ).r;
    if ( d < zr ) { blk += d; n += 1.0; }
  }
  if ( n < 0.5 ) { orLitT = 1.0; return 1.0; }
  blk /= n;
  float rad = clamp( ( zr - blk ) * OR_PENUMBRA, OR_MIN_UV, OR_SEARCH_UV );
  float s = 0.0; float st = 0.0;
  for ( int i = 0; i < ${filterSamples}; i ++ ) {
    float d = textureLod( sm, uv + orVogel( i, ${filterSamples}, phi + 1.7 ) * rad, 0.0 ).r;
    s += step( zr, d ); st += step( zr - OR_THICK, d );
  }
  orLitT = st / float( ${filterSamples} );
  return s / float( ${filterSamples} );
}
`;
  // anchor on structure, not comments (built three strips GLSL comments): the BASIC getShadow is the last
  // sampler2D getShadow in the chunk; replace its single depth read with the PCSS result
  const basic = chunk.lastIndexOf('float getShadow( sampler2D shadowMap');
  const read = 'float depth = texture2D( shadowMap, shadowCoord.xy ).r;';
  const at = basic < 0 ? -1 : chunk.indexOf(read, basic);
  if (at < 0) { console.warn('papercraft: shadow chunk changed in this three version; soft shadows disabled'); return false; }
  const patched = chunk.slice(0, at) + 'return mix( 1.0, papercraftPCSS( shadowMap, shadowCoord.xy, shadowCoord.z ), shadowIntensity );\n' + chunk.slice(at);
  THREE.ShaderChunk.shadowmap_pars_fragment = patched.replace('#ifdef USE_SHADOWMAP', '#ifdef USE_SHADOWMAP\n' + fn);
  return true;
}

/**
 * Key + frontal fill + hemisphere sky; the defaults are the template's clear-day set (assets/lights.json 'day'): pass
 * your light's colours and `ground` = your world's ground bounce. keyDir points FROM the scene TO the light: upper
 * left, a little toward the viewer (elevation ~44 deg). Key:fill ~3:1. Never a literal 3000 K key: put warmth in the
 * grade's tint (look.md section 5). Night: cool moon key + cool fill, warm practical lights (look.md section 8).
 */
export function paperLights(scene, { key = '#ffdcb2', keyIntensity = 3.0, keyDir = [-0.8, 0.95, 0.55], fill = '#f2dcc2', fillIntensity = 0.95, fillDir = [0.45, 0.5, 1.0], sky = '#fff0da', ground = '#b39a78', skyIntensity = 0.42, target = new THREE.Vector3(), shadowExtent = 30, mapSize = 2048, distance = 60 } = {}) {
  const k = new THREE.DirectionalLight(key, keyIntensity);
  k.position.copy(target).addScaledVector(new THREE.Vector3(...keyDir).normalize(), distance);
  k.target.position.copy(target);
  k.castShadow = true;
  const s = k.shadow;
  s.mapSize.set(mapSize, mapSize);
  s.camera.left = -shadowExtent; s.camera.right = shadowExtent; s.camera.top = shadowExtent; s.camera.bottom = -shadowExtent;
  s.camera.near = distance * 0.4; s.camera.far = distance * 1.6;
  s.bias = -0.0004; s.normalBias = 0.02;
  const f = new THREE.DirectionalLight(fill, fillIntensity);
  f.position.copy(target).addScaledVector(new THREE.Vector3(...fillDir).normalize(), distance);
  f.target.position.copy(target);
  const h = new THREE.HemisphereLight(sky, ground, skyIntensity);
  scene.add(k, k.target, f, f.target, h);
  return { key: k, fill: f, sky: h };
}

/**
 * A camera that moves (follows a hero, pans a long world): keep the key's shadow box centred on what the camera sees.
 * Call when the camera's look-at point moves; the centre snaps to whole shadow texels so soft edges do not crawl. The
 * fill follows too. For a low key (under ~25 deg) also raise paperLights' `distance` so the box's depth covers the scene.
 */
const _fsC = new THREE.Vector3(), _fsOff = new THREE.Vector3();
export function fitShadow(lights, center) {
  const k = lights.key, cam = k.shadow.camera, texel = (cam.right - cam.left) / k.shadow.mapSize.x;
  _fsC.set(Math.round(center.x / texel) * texel, center.y, Math.round(center.z / texel) * texel);
  for (const L of [lights.key, lights.fill]) {
    if (!L) continue;
    _fsOff.copy(L.position).sub(L.target.position);
    L.target.position.copy(_fsC); L.position.copy(_fsC).add(_fsOff); L.target.updateMatrixWorld();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the macro lens: tilt-shift DOF -> falloff + depth line -> ACES grade -> haze -> vignette -> grain
// ---------------------------------------------------------------------------------------------------------------

export const LENS_DEFAULTS = {
  // depth of field. band / ramp = fractions of the height of a 16:9 frame (post.bandScale converts them for another
  // shape); maxBlur = radius in px for a 1080 px short side
  focusBand: 0.26, ramp: 0.34, maxBlur: 14, nearGain: 1.6, farGain: 1.0, depthWeight: 0.8, taps: 40, highlightBoost: 0.35,
  // light falloff across the frame (warmer, brighter toward the key side), as a fraction at the frame edge
  falloff: 0.12, falloffTint: 0.07,
  // silhouette depth line: a thin darker line where a card stands in front of something further away
  edgeLine: 0.3, edgeLineColor: '#c2aa94', edgeLinePx: 1.1,   // subtle: the printed rim is the edge; depth is single-sample
  // contact occlusion (SSAO) tinted with the world's shadow colour: every stand-up piece visibly touches the page.
  // radius / bias in world units (~0.4 x hero height / ~0.02 x hero height); grey AO reads as dirt (aoTint default:
  // a warm ground's umber; match it to the leak in other light)
  ao: 1.2, aoRadius: 1.6, aoBias: 0.08, aoTint: '#5a3214',
  // grade
  exposure: 0.8, tint: [1.02, 0.99, 0.97], saturation: 0.95, contrast: 1.1, greenDesat: 0.25, shadowTint: '#3a200c', shadowLift: 0.03,
  // haze: fade toward a colour with GROUND distance from the focus point (world units), applied in display space;
  // subtle and far only (never a colour fog over the frame)
  haze: '#d8bf8e', hazeStart: 34, hazeEnd: 95, hazeAmount: 0.3,
  vignette: 0.05, vignetteColor: '#2a170b', grain: 0.012, grainSize: 1.3, chroma: 0.55, sharpen: 0.3,
};

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const COMMON = /* glsl */`
#include <packing>
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform vec2 uRes; uniform float uNear; uniform float uFar;
uniform vec4 uDof;  // focusY (0..1 from bottom), focus view depth, band, ramp
uniform vec4 uDof2; // max blur px, near gain, far gain, depth weight
uniform float uKD;  // relative depth error -> frame-height fraction: 1 / (fovY * cot(pitch))
varying vec2 vUv;
float rawDepth( vec2 uv ) { return textureLod( tDepth, uv, 0.0 ).r; }
float viewDepth( vec2 uv ) { return -perspectiveDepthToViewZ( rawDepth( uv ), uNear, uFar ); }
float coc( vec2 uv ) {
  float z = viewDepth( uv );
  float c = mix( uv.y - uDof.x, ( z - uDof.y ) / uDof.y * uKD, uDof2.w );
  float a = clamp( ( abs( c ) - uDof.z * 0.5 ) / uDof.w, 0.0, 1.0 );
  a = a * a * ( 3.0 - 2.0 * a ) * 0.35 + a * 0.65;
  return min( a * ( c < 0.0 ? uDof2.y : uDof2.z ), 1.0 ) * uDof2.x;
}
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
// white-noise hash (no diagonal structure: interleaved gradient noise needs TAA to vanish, without it the blur shows
// a fine diagonal hatch that the references do not have)
float hash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
`;

const DOF_FRAG = COMMON + /* glsl */`
uniform float uBoost;
void main() {
  vec2 texel = 1.0 / uRes;
  vec3 base = textureLod( tColor, vUv, 0.0 ).rgb;
  float c = coc( vUv );
  if ( c < 0.6 ) { gl_FragColor = vec4( base, 1.0 ); return; }
  float phi = hash12( gl_FragCoord.xy ) * 6.2831853;
  vec3 acc = base; float wsum = 1.0;
  for ( int i = 0; i < TAPS; i ++ ) {
    float tr = pow( ( float( i ) + 0.5 ) / float( TAPS ), 0.75 );   // centre-dense radii ...
    float t = float( i ) * 2.39996323 + phi;
    vec2 o = vec2( cos( t ), sin( t ) ) * tr * c;
    vec2 uv = vUv + o * texel;
    float d = length( o );
    float w = smoothstep( d - 1.0, d + 1.0, coc( uv ) ) * pow( tr, 0.6667 ); // ... re-weighted to the area; tap must reach us
    vec3 s = min( textureLod( tColor, uv, 0.0 ).rgb, vec3( 24.0 ) );
    w *= 1.0 + uBoost * min( dot( s, vec3( 0.2126, 0.7152, 0.0722 ) ), 6.0 );
    acc += s * w; wsum += w;
  }
  gl_FragColor = vec4( acc / wsum, 1.0 );
}
`;

const GRADE_FRAG = COMMON + /* glsl */`
uniform sampler2D tSharp;
// Game addition: with DOF_HALF the blur pass was drawn at half the frame's size. Where the pixel is in focus the blur pass
// would only have copied the scene, so the full-size scene stands in for it there and edges stay as sharp as before.
#ifdef DOF_HALF
float dofShare( float c ) { return smoothstep( 0.5, 1.2, c ); }
vec3 dofAt( vec2 uv, float t ) { return t >= 1.0 ? texture2D( tColor, uv ).rgb : mix( texture2D( tSharp, uv ).rgb, texture2D( tColor, uv ).rgb, t ); }
#else
float dofShare( float c ) { return 1.0; }
vec3 dofAt( vec2 uv, float t ) { return texture2D( tColor, uv ).rgb; }
#endif
uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform vec3 uFocusW; uniform vec3 uRight; uniform float uFallR;
uniform vec4 uGrade;   // exposure, contrast, saturation, shadow lift
uniform vec3 uTint; uniform vec3 uShadowTint; uniform float uGreen;
uniform vec4 uFall;    // falloff, tint, edge line strength, edge line px
uniform vec3 uEdgeCol;
uniform vec4 uAo;      // strength, world radius, bias, -
uniform vec3 uAoTint; uniform vec2 uProjXY;
uniform vec3 uHaze; uniform vec3 uHazeP;
uniform vec4 uLens;    // vignette, grain, grain px, chroma px
uniform vec3 uVignetteColor; uniform float uTime; uniform float uSharpen; uniform float uSky;
vec3 aces( vec3 x ) { return clamp( ( x * ( 2.51 * x + 0.03 ) ) / ( x * ( 2.43 * x + 0.59 ) + 0.14 ), 0.0, 1.0 ); }
vec3 toSRGB( vec3 c ) { c = max( c, 0.0 ); return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
float luma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec3 viewAt( vec2 uv ) { vec4 v = uInvProj * vec4( uv * 2.0 - 1.0, rawDepth( uv ) * 2.0 - 1.0, 1.0 ); return v.xyz / v.w; }
float contactAO( vec2 uv, vec2 texel ) {
  vec3 P = viewAt( uv );
  if ( -P.z > uFar * 0.9 ) return 1.0;
  vec3 pr = viewAt( uv + vec2( texel.x, 0.0 ) ), pl = viewAt( uv - vec2( texel.x, 0.0 ) );
  vec3 pu = viewAt( uv + vec2( 0.0, texel.y ) ), pd = viewAt( uv - vec2( 0.0, texel.y ) );
  vec3 dx = abs( pr.z - P.z ) < abs( P.z - pl.z ) ? pr - P : P - pl;   // smaller-difference neighbours: no smear
  vec3 dy = abs( pu.z - P.z ) < abs( P.z - pd.z ) ? pu - P : P - pd;   // across silhouettes
  vec3 N = normalize( cross( dx, dy ) );
  float R = uAo.y;
  vec2 rUv = R * uProjXY / ( 2.0 * max( -P.z, 1e-3 ) );
  float phi = ign( gl_FragCoord.xy * 1.37 ) * 6.2831853, occ = 0.0;
  for ( int i = 0; i < 10; i ++ ) {
    float r = sqrt( ( float( i ) + 0.5 ) / 10.0 ), t = float( i ) * 2.39996323 + phi;
    vec3 v = viewAt( uv + vec2( cos( t ), sin( t ) ) * r * rUv ) - P;
    float dv = dot( v, v );
    float fall = clamp( 1.0 - dv / ( R * R ), 0.0, 1.0 );
    occ += min( max( dot( v, N ) - uAo.z, 0.0 ) / ( dv + 1e-4 ) * R, 1.6 ) * fall;
  }
  return clamp( 1.0 - uAo.x * occ / 10.0, 0.0, 1.0 );
}
vec3 worldAt( vec2 uv, float depth ) {
  vec4 v = uInvProj * vec4( uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0 );
  return ( uCamWorld * vec4( v.xyz / v.w, 1.0 ) ).xyz;
}
void main() {
  vec2 texel = 1.0 / uRes;
  vec2 d = vUv - 0.5;
  float c = coc( vUv );
  // the DOF pass output, with a tiny lateral chromatic aberration toward the frame edges
  vec2 ca = d * dot( d, d ) * 4.0 * uLens.w * texel;
  float dofT = dofShare( c );
  vec3 col = vec3( dofAt( vUv + ca, dofT ).r, dofAt( vUv, dofT ).g, dofAt( vUv - ca, dofT ).b );
  // inside the blur: average away the gather's residual sampling noise (the references' blur is creamy)
  if ( c > 2.0 ) {
    float rr = min( c * 0.18, 3.0 ); vec3 sm = col;
    for ( int k = 0; k < 6; k ++ ) { float a = float( k ) * 1.0471976 + 0.5; sm += dofAt( vUv + vec2( cos( a ), sin( a ) ) * rr * texel, dofT ); }
    col = mix( col, sm / 7.0, smoothstep( 2.0, 5.0, c ) );
  }
  // in focus: a light unsharp mask (the bite of a macro lens)
  if ( c < 0.6 && uSharpen > 0.0 ) {
    vec3 n = texture2D( tSharp, vUv + vec2( texel.x, 0.0 ) ).rgb + texture2D( tSharp, vUv - vec2( texel.x, 0.0 ) ).rgb
           + texture2D( tSharp, vUv + vec2( 0.0, texel.y ) ).rgb + texture2D( tSharp, vUv - vec2( 0.0, texel.y ) ).rgb;
    col += clamp( ( col - n * 0.25 ) * uSharpen, -0.25, 0.25 ) * ( 1.0 - c / 0.6 );
  }
  float depth = rawDepth( vUv );
  bool isSky = uSky > 0.5 && depth >= 0.99999;   // the paper sky and far range (a backdrop pass): display colours, left as drawn
  vec3 rawCol = col;
  vec3 wp = worldAt( vUv, depth );
  // contact occlusion in the world's shadow tint (faded out inside the blur, where a sharp AO edge would give it away)
  if ( uAo.x > 0.0 ) col *= mix( uAoTint, vec3( 1.0 ), mix( contactAO( vUv, texel ), 1.0, smoothstep( 2.0, 8.0, c ) ) );
  // light falloff across the frame (world space, so every material gets it): brighter / warmer toward the key side
  float t = clamp( dot( wp - uFocusW, uRight ) / uFallR, -1.0, 1.0 );
  col *= ( 1.0 - uFall.x * t ) * vec3( 1.0 - uFall.y * 0.5 * t, 1.0, 1.0 + uFall.y * t );
  // silhouette depth line: this pixel is in front of something much further away nearby -> slightly darker
  if ( uFall.z > 0.0 ) {
    float z = viewDepth( vUv ), r = uFall.w;
    float zf = max( max( viewDepth( vUv + vec2( r, 0.0 ) * texel ), viewDepth( vUv - vec2( r, 0.0 ) * texel ) ),
                    max( viewDepth( vUv + vec2( 0.0, r ) * texel ), viewDepth( vUv - vec2( 0.0, r ) * texel ) ) );
    float zs = 0.0035 * z;
    float line = smoothstep( zs, zs * 2.6, zf - z ) * uFall.z * ( 1.0 - smoothstep( 1.5, 4.0, c ) );
    col = mix( col, col * uEdgeCol, clamp( line, 0.0, 1.0 ) );
  }
  // grade: exposure x white balance -> ACES -> saturation -> sRGB -> contrast about 0.42
  col = aces( col * uGrade.x * uTint );
  float l = luma( col );
  col = max( mix( vec3( l ), col, uGrade.z ), 0.0 );
  col = toSRGB( col );
  col = ( col - 0.42 ) * uGrade.y + 0.42;
  // tame saturated yellow-green toward a muted paper green (hue-masked); under a warm key grey teals fall in the mask
  // too: greenDesat <= 0.1 for teal-led worlds, lower it when the brief's greens are fresh (look.md sections 7, 9)
  float gm = smoothstep( 0.1, 0.3, col.g - col.b ) * smoothstep( -0.2, -0.05, col.g - col.r ) * uGreen;
  col = mix( col, mix( vec3( luma( col ) ), col, 0.45 ) * vec3( 0.97, 1.0, 1.03 ), clamp( gm, 0.0, 1.0 ) );
  // lift the deepest tones toward shadowTint (the world's shadow hue: umber on a warm ground, navy at night), never black
  col += uShadowTint * uGrade.w * ( 1.0 - smoothstep( 0.0, 0.45, l ) );
  if ( isSky ) col = toSRGB( rawCol );
  // haze toward an exact display colour with ground distance from the focus point, counted only away from the camera
  // and sideways (the near foreground of a wide shot must never pale)
  vec2 rel = wp.xz - uFocusW.xz; vec2 rg = normalize( uRight.xz ); vec2 fg = vec2( -rg.y, rg.x );
  float hd = length( vec2( dot( rel, rg ) * 0.75, max( 0.0, -dot( rel, fg ) ) ) );
  float h = depth >= 0.99999 ? ( uSky > 0.5 ? 0.0 : 1.0 ) : smoothstep( uHazeP.x, uHazeP.y, hd );
  col = mix( col, uHaze, h * uHazeP.z );
  // mild warm vignette
  float vg = smoothstep( 0.2, 0.85, length( d * vec2( 1.0, 0.85 ) ) * 1.15 );
  col = mix( col, uVignetteColor, vg * uLens.x );
  // print grain: small, luma-shaped, deterministic per frame (fibre on the surfaces carries the paper, not this)
  vec2 gp = floor( gl_FragCoord.xy / uLens.z );
  float nz = hash12( gp + floor( uTime * 60.0 ) * 17.0 ) - 0.5;
  col += nz * uLens.y * ( 0.35 + 1.3 * sqrt( max( l, 0.0 ) ) * ( 1.0 - 0.6 * l ) ) * ( 1.0 - smoothstep( 1.0, 4.0, c ) ); // none inside the blur: the shipped frames' blur is silky (grain there reads as a screen filter)
  gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}
`;

function displayColor(hex) { const c = new THREE.Color(hex); c.convertLinearToSRGB(); return new THREE.Vector3(c.r, c.g, c.b); }
function linearColor(hex) { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); }

/**
 * Post chain for the macro-photo look. Usage: const post = new PaperPost(renderer, scene, camera, opts);
 * every frame: post.focus.copy(worldPointThatMustBeSharp); post.render(time). Call post.setSize(w, h) on resize.
 * Blur, lines and grain scale with the frame's short side; post.bandScale (default 1) scales band and ramp for a frame
 * taller than 16:9 (the 3D harness sets it: tan(fov / 2) of the 16:9 frame over the frame's own), post.magnify
 * (default 1) the blur and lines of a frame cropped closer than that.
 * Haze, vignette and shadow tint are art-directed in DISPLAY space, so the hex you choose is the colour you see.
 * Set post.view = 1 to see the circle of confusion (red = far blur, green = near blur) while tuning.
 */
export class PaperPost {
  constructor(renderer, scene, camera, opts = {}) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.o = { ...LENS_DEFAULTS, ...opts };
    this.focus = new THREE.Vector3();
    renderer.toneMapping = THREE.NoToneMapping;
    const rtOpts = { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace };
    this.rtScene = new THREE.WebGLRenderTarget(2, 2, { ...rtOpts, samples: 4 });
    this.rtScene.depthTexture = new THREE.DepthTexture(2, 2);
    this.rtDof = new THREE.WebGLRenderTarget(2, 2, rtOpts);
    const shared = {
      tDepth: { value: this.rtScene.depthTexture }, uRes: { value: new THREE.Vector2(2, 2) },
      uNear: { value: camera.near }, uFar: { value: camera.far },
      uDof: { value: new THREE.Vector4() }, uDof2: { value: new THREE.Vector4() }, uKD: { value: 1 },
    };
    this.dof = new THREE.ShaderMaterial({
      defines: { TAPS: this.o.taps }, vertexShader: VERT, fragmentShader: DOF_FRAG, depthTest: false, depthWrite: false,
      uniforms: { ...shared, tColor: { value: this.rtScene.texture }, uBoost: { value: this.o.highlightBoost } },
    });
    this.dofScale = this.o.dofScale ?? 1; // game addition: the blur pass is drawn at this share of the frame's size (see GRADE_FRAG)
    this.grade = new THREE.ShaderMaterial({
      defines: this.dofScale < 1 ? { DOF_HALF: 1 } : {},
      vertexShader: VERT, fragmentShader: GRADE_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        ...shared, tColor: { value: this.rtDof.texture }, tSharp: { value: this.rtScene.texture },
        uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uFocusW: { value: this.focus },
        uRight: { value: new THREE.Vector3(1, 0, 0) }, uFallR: { value: 30 },
        uGrade: { value: new THREE.Vector4() }, uTint: { value: new THREE.Vector3() }, uShadowTint: { value: new THREE.Vector3() }, uGreen: { value: 0 },
        uFall: { value: new THREE.Vector4() }, uEdgeCol: { value: new THREE.Vector3() },
        uAo: { value: new THREE.Vector4() }, uAoTint: { value: new THREE.Vector3() }, uProjXY: { value: new THREE.Vector2(1, 1) },
        uHaze: { value: new THREE.Vector3() }, uHazeP: { value: new THREE.Vector3() }, uLens: { value: new THREE.Vector4() },
        uVignetteColor: { value: new THREE.Vector3() }, uTime: { value: 0 }, uSharpen: { value: 0 }, uSky: { value: 0 },
      },
    });
    this.debug = new THREE.ShaderMaterial({
      vertexShader: VERT, depthTest: false, depthWrite: false, uniforms: { ...shared, tColor: { value: this.rtScene.texture } },
      fragmentShader: COMMON + 'void main(){ float c = coc( vUv ) / max( uDof2.x, 1.0 ); float s = mix( vUv.y - uDof.x, ( viewDepth( vUv ) - uDof.y ) / uDof.y * uKD, uDof2.w ); gl_FragColor = vec4( s > 0.0 ? c : 0.0, s < 0.0 ? c : 0.0, 0.0, 1.0 ) + vec4( texture2D( tColor, vUv ).rgb * 0.25, 0.0 ); }',
    });
    this.view = 0;
    this.backdrop = null;   // optional { active, render(renderer, camera) }: a pass drawn before the scene (the sky and far range)
    this.overlay = null;    // optional { active, render(renderer, camera, depthTexture) }: drawn over the graded frame (the peak tags)
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.dof);
    this.quad.frustumCulled = false;
    this._p = new THREE.Vector3(); this._v = new THREE.Vector3(); this._fwd = new THREE.Vector3(); this._sz = new THREE.Vector2();
    this.apply();
    // Auto-size to the renderer's current canvas so forgetting setSize() never renders a smeared 2x2 quadrant.
    renderer.getSize(this._sz);
    if (this._sz.x > 0 && this._sz.y > 0) this.setSize(this._sz.x, this._sz.y);
  }
  /** Release all GPU targets, shaders and quad geometry. */
  dispose() {
    this.rtScene.depthTexture?.dispose(); this.rtScene.dispose(); this.rtDof.dispose();
    this.dof.dispose(); this.grade.dispose(); this.debug.dispose(); this.quad.geometry.dispose();
  }
  /** Re-read this.o (call after changing options at runtime). */
  apply() {
    const o = this.o, u = this.grade.uniforms;
    u.uGrade.value.set(o.exposure, o.contrast, o.saturation, o.shadowLift);
    u.uTint.value.set(...o.tint);
    u.uShadowTint.value.copy(displayColor(o.shadowTint));
    u.uGreen.value = o.greenDesat;
    u.uEdgeCol.value.copy(linearColor(o.edgeLineColor));
    u.uAo.value.set(o.ao, o.aoRadius, o.aoBias, 0);
    u.uAoTint.value.copy(linearColor(o.aoTint));
    u.uHaze.value.copy(displayColor(o.haze));
    u.uHazeP.value.set(o.hazeStart, o.hazeEnd, o.hazeAmount);
    u.uVignetteColor.value.copy(displayColor(o.vignetteColor));
    u.uSharpen.value = o.sharpen;
    this.dof.uniforms.uBoost.value = o.highlightBoost;
  }
  setSize(w, h) {
    const pr = this.renderer.getPixelRatio(), W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr));
    this.rtScene.setSize(W, H); this.rtDof.setSize(Math.max(2, Math.round(W * this.dofScale)), Math.max(2, Math.round(H * this.dofScale)));
    this.dof.uniforms.uRes.value.set(W, H);
    this.H = H; this.S = Math.min(W, H);   // the short side: a 9:16 frame blurs like a 16:9 one of the same width
    // a big frame blurs over more pixels: more taps keep the blur smooth (recompiles once per size class)
    const taps = Math.round(this.o.taps * Math.min(2.5, Math.max(1, this.S / 1080)));
    if (this.dof.defines.TAPS !== taps) { this.dof.defines.TAPS = taps; this.dof.needsUpdate = true; }
  }
  render(time = 0) {
    const { renderer, scene, camera, o } = this;
    const u = this.dof.uniforms, g = this.grade.uniforms, k = (this.S || 1080) / 1080 * (this.magnify ?? 1), bs = this.bandScale ?? 1;
    camera.updateMatrixWorld();
    const p = this._p.copy(this.focus).project(camera);
    const fz = Math.max(0.01, -this._v.copy(this.focus).applyMatrix4(camera.matrixWorldInverse).z);
    const fovY = THREE.MathUtils.degToRad(camera.fov);
    camera.getWorldDirection(this._fwd);
    const pitch = Math.max(0.05, Math.asin(Math.min(0.999, -this._fwd.y)));
    u.uKD.value = Math.min(3.5, 1 / (fovY * (Math.cos(pitch) / Math.sin(pitch))));
    u.uNear.value = camera.near; u.uFar.value = camera.far;
    u.uDof.value.set(THREE.MathUtils.clamp(p.y * 0.5 + 0.5, 0.1, 0.9), fz, o.focusBand * bs, Math.max(0.02, o.ramp * bs));
    u.uDof2.value.set(o.maxBlur * k, o.nearGain, o.farGain, o.depthWeight);
    g.uInvProj.value.copy(camera.projectionMatrixInverse);
    g.uProjXY.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    g.uCamWorld.value.copy(camera.matrixWorld);
    g.uRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    g.uFallR.value = fz * Math.tan(fovY / 2) * camera.aspect * 1.25; // just beyond the frame's half width at the focus
    g.uFall.value.set(o.falloff, o.falloffTint, o.edgeLine, o.edgeLinePx * k);
    g.uLens.value.set(o.vignette, o.grain, o.grainSize * Math.max(1, k), o.chroma * k);
    g.uTime.value = time;
    renderer.setRenderTarget(this.rtScene);
    // an optional backdrop (the paper sky and far range) is drawn first with its own camera planes; the scene then draws over it on a cleared depth
    const bd = this.backdrop && this.backdrop.active ? this.backdrop : null, ac = renderer.autoClear, bg = scene.background;
    g.uSky.value = bd ? 1 : 0;
    if (bd) { bd.render(renderer, camera); renderer.autoClear = false; scene.background = null; }
    renderer.render(scene, camera);
    renderer.autoClear = ac; scene.background = bg;
    if (this.view === 1) { this.quad.material = this.debug; renderer.setRenderTarget(null); renderer.render(this.quad, this.quadCam); return; }
    this.quad.material = this.dof;
    renderer.setRenderTarget(this.rtDof);
    renderer.render(this.quad, this.quadCam);
    this.quad.material = this.grade;
    renderer.setRenderTarget(null);
    renderer.render(this.quad, this.quadCam);
    // an optional overlay drawn over the finished frame, tested against the scene's depth (the peak tags)
    if (this.overlay && this.overlay.active) { const ac2 = renderer.autoClear; renderer.autoClear = false; this.overlay.render(renderer, camera, this.rtScene.depthTexture); renderer.autoClear = ac2; }
  }
}

export { rng };

// The parts that only later chunks draw with are in their own file, so that the first frame does not carry them.
export * from './paperkit-cards.js';
