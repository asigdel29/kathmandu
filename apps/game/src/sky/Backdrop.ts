/**
 * The paper sky and the far range, drawn in their own pass before the world with their own near and far planes (the
 * world's camera reaches only as far as its view needs; the range reaches 120 km). One full-screen draw for the printed
 * sky (gradient on cardstock with a quiet fibre, the paper sun, the moon and its pinhole stars, the haze band), one for
 * the cut-paper clouds, one for the range (a smooth surface cut into stepped card layers in its shader): three draw calls (the peak tags are the fourth,
 * `Peaks.ts`).
 *
 * Both go through `PaperPost` as depth-less pixels (the world is drawn over them after the depth is cleared), and the
 * grade leaves them alone apart from the vignette: the colours here are display colours, so the hex in `skyMoods.ts`
 * is the hex on the screen and the sky meets the paper haze of the world exactly.
 */
import * as THREE from 'three';
import { buildClouds } from './clouds.ts';
import { ZONES, type Contour } from './contour.ts';
import { hexRgb, LAYER_STOPS, linear, mixRgb, RANGE_EXAGGERATION, resolveSky, SNOW_TOP, type ResolvedSky, type RGB } from './skyMoods.ts';
import type { MoodName } from '../paper/moods.ts';

const SKY_VERT = /* glsl */`
varying vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4( position.xy, 1.0, 1.0 ); }
`;

const NOISE = /* glsl */`
float hash21( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float vnoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;

const SKY_FRAG = /* glsl */`
precision highp float;
varying vec2 vNdc;
uniform vec3 uFwd; uniform vec3 uRight; uniform vec3 uUp; uniform vec2 uTan;
uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uHaze; uniform float uBand;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uHalo; uniform float uSunAmt;
uniform vec3 uMoonDir; uniform vec3 uMoonCol; uniform float uMoonAmt; uniform vec3 uEdge;
uniform float uNight; uniform float uWet; uniform vec3 uWetCol; uniform float uOvercast; uniform vec3 uOvercastCol;
uniform float uPxAng;
${NOISE}
/** A paper disc of angular radius r about c: its face, a thin cut edge, and nothing outside. */
vec4 paperDisc( vec3 dir, vec3 c, float r, vec3 face, vec3 edge, float amt ) {
  float a = acos( clamp( dot( dir, c ), -1.0, 1.0 ) );
  float w = max( uPxAng * 1.4, 0.0022 );
  float inside = 1.0 - smoothstep( r - uPxAng, r + uPxAng, a );
  float ring = 1.0 - smoothstep( 0.0, w, abs( a - r ) );
  return vec4( mix( face, edge, ring * 0.55 ), max( inside, ring ) * amt );
}
void main() {
  vec3 dir = normalize( uFwd + vNdc.x * uTan.x * uRight + vNdc.y * uTan.y * uUp );
  float e = dir.y;
  // the printed gradient: horizon cream, mid sky, zenith; the haze band joins it to the range
  vec3 col = mix( uHorizon, uMid, smoothstep( 0.0, 0.26, e ) );
  col = mix( col, uZenith, smoothstep( 0.2, 0.95, e ) );
  col = mix( col, uOvercastCol, uOvercast * 0.65 * ( 0.4 + 0.6 * smoothstep( 0.0, 0.5, e ) ) );
  col = mix( uHaze, col, smoothstep( 0.0, uBand, e ) );
  col = mix( col, uWetCol, uWet * 0.45 );
  // cardstock: a quiet fibre carried by the card (fixed to the dome, so it turns with the view)
  vec2 az = vec2( atan( dir.x, dir.z ), asin( clamp( e, -1.0, 1.0 ) ) );
  float fibre = vnoise( az * 380.0 ) * 0.5 + vnoise( az * 1300.0 ) * 0.5;
  col *= 1.0 + ( fibre - 0.5 ) * 0.035;
  col *= 1.0 + ( vnoise( az * 9.0 + 7.0 ) - 0.5 ) * 0.02;
  // pinhole stars
  if ( uNight > 0.01 && e > 0.02 ) {
    float cell = 0.021;
    vec2 g = az / cell; vec2 id = floor( g ); vec2 f = fract( g ) - 0.5;
    float h = hash21( id + 3.1 );
    if ( h > 0.93 ) {
      vec2 jit = vec2( hash21( id + 9.7 ), hash21( id + 4.3 ) ) - 0.5;
      vec2 d = ( f - jit * 0.6 ) * cell; d.x *= cos( az.y );
      float rr = mix( 0.0010, 0.0019, hash21( id + 1.9 ) );
      float s = 1.0 - smoothstep( rr * 0.55, rr, length( d ) );
      col = mix( col, vec3( 0.93, 0.90, 0.78 ), s * uNight * smoothstep( 0.03, 0.22, e ) * 0.9 );
    }
  }
  // the paper sun: a pale halo card behind, a face with a thin cut edge
  if ( uSunAmt > 0.003 ) {
    vec4 hl = paperDisc( dir, uSunDir, 0.105, mix( col, uHalo, 0.65 ), uEdge, uSunAmt * 0.8 );
    col = mix( col, hl.rgb, hl.a );
    vec4 s = paperDisc( dir, uSunDir, 0.052, uSunCol, uEdge, uSunAmt );
    col = mix( col, s.rgb, s.a );
  }
  // the paper moon: a pale card with punched craters
  if ( uMoonAmt > 0.003 ) {
    float r = 0.056;
    vec4 hl = paperDisc( dir, uMoonDir, r * 1.5, mix( col, uMoonCol, 0.22 ), uEdge, uMoonAmt * 0.6 );
    col = mix( col, hl.rgb, hl.a * 0.55 );
    vec3 t1 = normalize( cross( vec3( 0.0, 1.0, 0.0 ), uMoonDir ) ), t2 = cross( uMoonDir, t1 );
    vec2 lp = vec2( dot( dir, t1 ), dot( dir, t2 ) ) / r;
    vec3 face = uMoonCol;
    face = mix( face, face * 0.90, 1.0 - smoothstep( 0.20, 0.23, length( lp - vec2( -0.34, 0.22 ) ) ) );
    face = mix( face, face * 0.92, 1.0 - smoothstep( 0.15, 0.18, length( lp - vec2( 0.30, -0.18 ) ) ) );
    face = mix( face, face * 0.93, 1.0 - smoothstep( 0.10, 0.13, length( lp - vec2( 0.06, 0.46 ) ) ) );
    vec4 m = paperDisc( dir, uMoonDir, r, face, uEdge, uMoonAmt );
    col = mix( col, m.rgb, m.a );
  }
  gl_FragColor = vec4( col, 1.0 );
}
`;

/** `float stepAt( float d )`: the layer step by distance from the valley (the zones of contour.ts). */
const stepGlsl = (): string => {
  const zs = ZONES.map((z) => (Number.isFinite(z.to) ? `d < ${z.to.toFixed(1)} ? ${z.step.toFixed(1)} : ` : `${z.step.toFixed(1)}`)).join('');
  return `float stepAt( float d ) { return ${zs}; }`;
};
const v3 = (c: readonly number[]): string => `vec3( ${c.map((x) => x.toFixed(5)).join(', ')} )`;
/** `vec3 layerDisplay( float e )`: the display colour of a card at elevation e, the same stops as `layerColor`. */
const layerGlsl = (): string => {
  const S = LAYER_STOPS;
  let body = `vec3 c = ${v3(S[S.length - 1]![1])};\n`;
  for (let i = 0; i + 1 < S.length; i++) {
    const [e0, c0] = S[i]!, [e1, c1] = S[i + 1]!;
    body += `  ${i ? 'else ' : ''}if ( e < ${e1.toFixed(1)} ) c = mix( ${v3(c0)}, ${v3(c1)}, clamp( ( e - ${e0.toFixed(1)} ) / ${(e1 - e0).toFixed(1)}, 0.0, 1.0 ) );\n`;
  }
  return `vec3 layerDisplay( float e ) {\n  ${body}  return c;\n}`;
};

const RANGE_VERT = /* glsl */`
attribute vec3 aInfo; uniform float uExag;
varying vec3 vWorld; varying vec3 vInfo; varying float vDist; varying float vEx;
void main() {
  vInfo = aInfo;
  // the far ranges stand a little taller than true (see rangeExaggeration)
  vec3 P = position;
  float tt = clamp( ( length( P.xz ) - 25000.0 ) / 65000.0, 0.0, 1.0 );
  vEx = 1.0 + uExag * tt * tt * ( 3.0 - 2.0 * tt );
  P.y *= vEx;
  vWorld = P;
  vDist = distance( P, cameraPosition );
  gl_Position = projectionMatrix * viewMatrix * vec4( P, 1.0 );
}
`;

// The range is one smooth surface; the cards are cut here, per pixel. The height is quantised to the layer's step (a flat
// card per level), the cut edge falls where the surface crosses a level, and the colour is the card's: so a layer has a
// smooth outline and a crisp edge at any distance. Lines and card tones fade where a layer is only a few pixels thick.
const RANGE_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld; varying vec3 vInfo; varying float vDist; varying float vEx;
uniform vec3 uSun; uniform vec3 uAmb; uniform vec3 uKey; uniform vec3 uHaze; uniform vec3 uCool; uniform vec3 uEdge; uniform vec3 uSnow;
uniform vec3 uHazeP; uniform vec2 uFocus; uniform vec2 uRight; uniform float uAerial; uniform float uWet; uniform vec3 uWetCol;
${NOISE}
${stepGlsl()}
${layerGlsl()}
vec3 toLinear( vec3 c ) { return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( vec3( 0.04045 ), c ) ); }
void main() {
  float h = vInfo.x; vec2 g = vInfo.yz;
  float s = stepAt( length( vWorld.xz ) );
  float k = floor( h / s ), f = h / s - k, lvl = k * s;
  float gl = length( g );
  // the share of the slope that faces north (-z), -1..1: the snow lies lower there, the card is a little cooler
  float north = gl > 1e-6 ? min( 1.0, gl / 0.15 ) * ( g.y / gl ) : 0.0;
  bool snow = lvl >= 5100.0 - 300.0 * north;
  vec3 disp = layerDisplay( lvl );
  disp = mix( disp, vec3( 0.5608, 0.6039, 0.6902 ), max( 0.0, north ) * 0.08 );
  disp = min( vec3( 1.0 ), disp * ( 1.007 + 0.12 * clamp( ( lvl - 1300.0 ) / 4500.0, 0.0, 1.0 ) ) );
  vec3 base = snow ? uSnow : toLinear( disp );
  // layers on the screen: pixels per step, and where this pixel lies between the contours
  float hpx = max( fwidth( h ), 0.002 );
  float bandPx = s / hpx;
  float up = f * s / hpx;
  float fade = smoothstep( 1.8, 5.0, bandPx );
  float lineFade = smoothstep( 3.0, 7.5, bandPx );
  // What the eye sees of a stack of cards is a flat top and the riser (the cut face) in front of the next card. Each
  // step of the smooth surface is drawn as the two, in the proportion a stepped model would show from here: the riser
  // is the share r / ( r + t ), r the height of the riser on the screen, t the depth of the top.
  vec3 V = cameraPosition - vWorld;
  float vh = max( length( V.xz ), 1.0 );
  float cosE = vh / length( V ), sinE = V.y / length( V );
  vec2 down = normalize( -g + vec2( 1e-7 ) );
  float c = dot( down, V.xz / vh );
  float tanPhi = max( gl * vEx, 0.012 );
  float r = s * cosE * smoothstep( 0.0, 0.3, c );
  float t = ( s / tanPhi ) * abs( c ) * max( sinE, 0.0 );
  float rho = clamp( r / ( r + t + 1e-4 ), 0.0, 0.92 );
  float aa = 1.0 / max( bandPx, 1.0 );
  float onRiser = smoothstep( 1.0 - rho - aa, 1.0 - rho + aa, f ) * fade;
  // light: the top faces up (with a little of the slope under it), the riser faces downhill
  vec3 nS = normalize( vec3( -g.x * vEx, 1.0, -g.y * vEx ) );
  vec3 nT = normalize( mix( vec3( 0.0, 1.0, 0.0 ), nS, 0.25 ) );
  vec3 nR = normalize( vec3( down.x, 0.12, down.y ) );
  float litT = clamp( ( dot( nT, uSun ) + 0.3 ) / 1.3, 0.0, 1.0 );
  float litR = clamp( ( dot( nR, uSun ) + 0.3 ) / 1.3, 0.0, 1.0 );
  vec3 top = base * ( uAmb + uKey * litT );
  vec3 riser = base * ( uAmb + uKey * litR ) * 0.8;
  vec3 col = mix( top, riser, onRiser );
  // the cut edge: a thin dark line along the top of each riser, a pale lip on the card just behind it where it looks at the light, a soft shadow where the riser meets the card below
  float w = 1.3;
  float line = ( 1.0 - smoothstep( w * 0.5, w, up ) ) * lineFade;
  float lipFace = clamp( dot( down, normalize( uSun.xz + vec2( 1e-6 ) ) ) * 1.6, 0.0, 1.0 ) * smoothstep( 0.0, 0.02, gl );
  float lip = smoothstep( w, w + 0.5, up ) * ( 1.0 - smoothstep( w + 0.9, w + 2.2, up ) ) * lineFade * lipFace;
  float footPx = ( ( 1.0 - rho ) - f ) * bandPx;     // pixels above the foot of the riser (on the card below)
  float foot = ( 1.0 - smoothstep( 0.0, 2.6, footPx ) ) * step( 0.0, footPx ) * fade * step( 0.05, rho );
  col *= 1.0 - 0.18 * foot;
  col = mix( col, col * 1.2 + 0.02, lip * 0.6 );
  col = mix( col, uEdge, line * 0.8 );
  // alternate cards a touch apart, but only while a layer is big enough on the screen to read as a card (a thin one would stripe)
  col *= 1.0 + ( mod( k, 2.0 ) > 0.5 ? 0.06 : -0.045 ) * smoothstep( 1.5, 4.5, bandPx );
  // the quietest fibre
  col *= 1.0 + ( hash21( floor( gl_FragCoord.xy ) ) - 0.5 ) * 0.02;
  // aerial perspective as value steps: each band of distance a step paler and cooler, joined to the world's own haze
  vec2 rel = vWorld.xz - uFocus; vec2 fg = vec2( -uRight.y, uRight.x );
  float hd = length( vec2( dot( rel, uRight ) * 0.75, max( 0.0, -dot( rel, fg ) ) ) );
  float main = smoothstep( uHazeP.x, uHazeP.y, hd ) * uHazeP.z;
  float far = smoothstep( 4000.0, 140000.0, vDist ) * 0.52 * uAerial;
  float amt = max( main * ( 1.0 - smoothstep( 30000.0, 90000.0, vDist ) ), far );
  amt = floor( amt * 10.0 + 0.5 ) / 10.0;
  vec3 veil = mix( uHaze, uCool, 0.4 * smoothstep( 0.1, 0.8, amt ) );
  col = mix( col, veil, amt );
  col = mix( col, uWetCol, uWet * 0.18 );
  gl_FragColor = vec4( col, 1.0 );
}
`;


const CLOUD_VERT = /* glsl */`
attribute vec2 aLocal; attribute vec3 aPlace; attribute float aLayer;
uniform float uDrift; uniform float uCover; uniform float uR;
varying float vLayer;
void main() {
  vLayer = aLayer;
  float az = aPlace.x + uDrift, el = aPlace.y;
  vec3 dir = vec3( sin( az ) * cos( el ), sin( el ), -cos( az ) * cos( el ) );
  vec3 right = normalize( cross( dir, vec3( 0.0, 1.0, 0.0 ) ) );
  vec3 up = cross( right, dir );
  vec3 d = normalize( dir + right * aLocal.x + up * aLocal.y );
  gl_Position = aPlace.z < uCover ? projectionMatrix * viewMatrix * vec4( cameraPosition + d * uR, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}
`;
const CLOUD_FRAG = /* glsl */`
precision highp float;
varying float vLayer;
uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uEdge;
void main() {
  vec3 c = vLayer < 0.5 ? uEdge : vLayer < 1.5 ? uShade : uLit;
  gl_FragColor = vec4( c, 1.0 );
}
`;
const col3 = (c: RGB) => new THREE.Vector3(...linear(c));

export interface BackdropWeather {
  /** 0 clear .. 1 overcast: cut-paper clouds and a greyer card */
  cloud: number;
  /** 0 clean .. 1 thick (pm2.5): a taller, denser haze band and veiled far bands */
  haze: number;
  /** 0 dry .. 1 rain or mist: a cool wet tint */
  wet: number;
}

export interface BackdropLight {
  /** unit vector toward the world key (the sun by day, the moon at night) */
  key: THREE.Vector3;
  /** unit vector toward the sun and how much of it shows (0 below the horizon) */
  sun: THREE.Vector3; sunAmt: number;
  moon: THREE.Vector3; moonAmt: number;
  /** 0 day .. 1 night: the stars */
  night: number;
}

/** The main lens' haze, so the range's bands pick up where the world's haze leaves off. */
export interface MainHaze { start: number; end: number; amount: number; focusX: number; focusZ: number; rightX: number; rightZ: number }

export class Backdrop {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 150, 400_000);
  /** Drawn at all (the view needs it and the sky is ready). */
  active = false;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly rangeMat: THREE.ShaderMaterial;
  private readonly cloudMat: THREE.ShaderMaterial;
  private range?: THREE.Mesh;
  private readonly clouds: THREE.Mesh;
  private weather: BackdropWeather = { cloud: 0, haze: 0, wet: 0 };
  private resolved!: ResolvedSky;
  private mood: [MoodName, MoodName, number] = ['day', 'day', 0];
  private readonly size = new THREE.Vector2();

  constructor() {
    const u = THREE.UniformsUtils;
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: u.clone({
        uFwd: { value: new THREE.Vector3(0, 0, -1) }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uTan: { value: new THREE.Vector2(1, 1) },
        uZenith: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uHorizon: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Vector3() }, uBand: { value: 0.035 },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3() }, uHalo: { value: new THREE.Vector3() }, uSunAmt: { value: 0 },
        uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonCol: { value: new THREE.Vector3() }, uMoonAmt: { value: 0 }, uEdge: { value: new THREE.Vector3() },
        uNight: { value: 0 }, uWet: { value: 0 }, uWetCol: { value: new THREE.Vector3() }, uOvercast: { value: 0 }, uOvercastCol: { value: new THREE.Vector3() }, uPxAng: { value: 0.0007 },
      }),
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.skyMat);
    quad.frustumCulled = false; quad.renderOrder = -10; quad.name = 'paper-sky';
    this.scene.add(quad);
    this.rangeMat = new THREE.ShaderMaterial({
      vertexShader: RANGE_VERT, fragmentShader: RANGE_FRAG, side: THREE.DoubleSide, toneMapped: false,
      uniforms: u.clone({
        uSun: { value: new THREE.Vector3(0.5, 0.8, 0.3) }, uAmb: { value: new THREE.Vector3() }, uKey: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Vector3() },
        uCool: { value: new THREE.Vector3() }, uEdge: { value: new THREE.Vector3() }, uHazeP: { value: new THREE.Vector3(1, 2, 0.5) }, uFocus: { value: new THREE.Vector2() },
        uRight: { value: new THREE.Vector2(1, 0) }, uSnow: { value: new THREE.Vector3(...linear(hexRgb(SNOW_TOP))) }, uAerial: { value: 1 }, uExag: { value: RANGE_EXAGGERATION }, uWet: { value: 0 }, uWetCol: { value: new THREE.Vector3() },
      }),
    });
    // cut-paper clouds: one draw, the cover decides how many show
    const deck = buildClouds();
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(deck.vertices * 3), 3));
    cg.setAttribute('aLocal', new THREE.BufferAttribute(deck.local, 2)); cg.setAttribute('aPlace', new THREE.BufferAttribute(deck.place, 3)); cg.setAttribute('aLayer', new THREE.BufferAttribute(deck.layer, 1));
    this.cloudMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { uDrift: { value: 0 }, uCover: { value: 0.22 }, uR: { value: 150_000 }, uLit: { value: new THREE.Vector3() }, uShade: { value: new THREE.Vector3() }, uEdge: { value: new THREE.Vector3() } },
    });
    this.clouds = new THREE.Mesh(cg, this.cloudMat);
    this.clouds.frustumCulled = false; this.clouds.renderOrder = -5; this.clouds.name = 'paper-clouds';
    this.scene.add(this.clouds);
    this.setMood('day');
  }

  get hasRange(): boolean { return this.range !== undefined; }
  /** Triangles of the range, 0 before it has loaded. */
  get rangeTriangles(): number { return this.range ? ((this.range.geometry.getIndex()?.count ?? 0) / 3) : 0; }
  /** Draw calls the backdrop makes (the sky, and the range once it is in). */
  get drawCalls(): number { return 2 + (this.range ? 1 : 0); }

  /** Put the range's smooth surface in. Frees the CPU copy of every attribute once the GPU has it. */
  setRange(c: Contour): void {
    this.range?.geometry.dispose(); if (this.range) this.scene.remove(this.range);
    const g = new THREE.BufferGeometry();
    const free = function (this: THREE.BufferAttribute) { (this as unknown as { array: unknown }).array = null; };
    const pos = new THREE.BufferAttribute(c.positions, 3), info = new THREE.BufferAttribute(c.info, 3), idx = new THREE.BufferAttribute(c.indices, 1);
    pos.onUpload(free); info.onUpload(free); idx.onUpload(free);
    g.setAttribute('position', pos); g.setAttribute('aInfo', info); g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 400_000);
    const m = new THREE.Mesh(g, this.rangeMat);
    m.frustumCulled = false; m.renderOrder = 0; m.name = 'far-range';
    this.range = m; this.scene.add(m);
  }

  /** The palette for a mood blend (the same blend the world's light uses). */
  setMood(a: MoodName, b: MoodName = a, k = 0): void {
    this.mood = [a, b, k];
    const r = (this.resolved = resolveSky(a, b, k));
    const s = this.skyMat.uniforms, m = this.rangeMat.uniforms;
    s.uZenith!.value.copy(col3(r.zenith)); s.uMid!.value.copy(col3(r.mid)); s.uHorizon!.value.copy(col3(r.horizon)); s.uHaze!.value.copy(col3(r.haze));
    s.uSunCol!.value.copy(col3(r.sun)); s.uHalo!.value.copy(col3(r.sunHalo)); s.uMoonCol!.value.copy(col3(r.moon)); s.uEdge!.value.copy(col3(r.edge));
    s.uOvercastCol!.value.copy(col3(mixRgb(r.mid, r.cloud, 0.55))); s.uWetCol!.value.copy(col3(mixRgb(r.haze, hexRgb('#9AA6AE'), 0.5)));
    m.uAmb!.value.set(...r.amb); m.uKey!.value.set(...r.key);
    m.uHaze!.value.copy(col3(r.haze)); m.uCool!.value.copy(col3(r.cool)); m.uEdge!.value.copy(col3(r.edge));
    m.uWetCol!.value.copy(col3(mixRgb(r.haze, hexRgb('#9AA6AE'), 0.5)));
    const c = this.cloudMat.uniforms;
    c.uLit!.value.copy(col3(r.cloud)); c.uShade!.value.copy(col3(r.cloudShade)); c.uEdge!.value.copy(col3(mixRgb(r.cloudShade, r.edge, 0.45)));
  }

  setLight(l: BackdropLight): void {
    const s = this.skyMat.uniforms, m = this.rangeMat.uniforms;
    m.uSun!.value.copy(l.key);
    s.uSunDir!.value.copy(l.sun); s.uSunAmt!.value = l.sunAmt;
    s.uMoonDir!.value.copy(l.moon); s.uMoonAmt!.value = l.moonAmt; s.uNight!.value = l.night;
  }

  /** The weather's hooks: cloud cover, haze density (pm2.5) and a rain or mist tint. */
  setWeather(w: BackdropWeather): void {
    this.weather = w;
    const s = this.skyMat.uniforms, m = this.rangeMat.uniforms;
    this.cloudMat.uniforms.uCover!.value = Math.min(1, 0.22 + 0.78 * w.cloud);
    s.uOvercast!.value = w.cloud; s.uWet!.value = w.wet; s.uBand!.value = 0.035 + 0.25 * w.haze;
    m.uWet!.value = w.wet; m.uAerial!.value = 1 + 0.5 * w.haze;
  }

  /** The clouds drift very slowly round the dome with the simulated clock (seconds). */
  setTime(seconds: number): void { this.cloudMat.uniforms.uDrift!.value = seconds * 0.0012; }

  setMainHaze(h: MainHaze): void {
    const m = this.rangeMat.uniforms;
    m.uHazeP!.value.set(h.start, h.end, h.amount); m.uFocus!.value.set(h.focusX, h.focusZ); m.uRight!.value.set(h.rightX, h.rightZ);
  }

  /** Draw the sky and the range into the bound target through the world camera's view, then clear the depth for the world. */
  render(r: THREE.WebGLRenderer, main: THREE.PerspectiveCamera): void {
    const c = this.camera;
    c.position.copy(main.position); c.quaternion.copy(main.quaternion);
    c.fov = main.fov; c.aspect = main.aspect;
    c.near = 150; c.far = 400_000;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    const s = this.skyMat.uniforms, t = Math.tan(THREE.MathUtils.degToRad(main.fov) / 2);
    s.uFwd!.value.set(0, 0, -1).applyQuaternion(c.quaternion); s.uRight!.value.set(1, 0, 0).applyQuaternion(c.quaternion); s.uUp!.value.set(0, 1, 0).applyQuaternion(c.quaternion);
    s.uTan!.value.set(t * main.aspect, t);
    // a pixel's angle is the bound target's (the post chain's scene target, smaller than the canvas at a lower render scale)
    const rt = r.getRenderTarget();
    const px = (2 * t) / Math.max(1, rt ? rt.height : r.getDrawingBufferSize(this.size).y);
    s.uPxAng!.value = px;
    r.render(this.scene, c);
    r.clearDepth();
  }

  dispose(): void {
    this.range?.geometry.dispose(); this.clouds.geometry.dispose(); this.skyMat.dispose(); this.rangeMat.dispose(); this.cloudMat.dispose();
  }

  get currentMood(): readonly [MoodName, MoodName, number] { return this.mood; }
  /** The palette of the current blend. */
  get palette(): ResolvedSky { return this.resolved; }
  get currentWeather(): BackdropWeather { return this.weather; }
}
