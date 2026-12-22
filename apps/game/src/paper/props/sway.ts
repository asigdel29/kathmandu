/**
 * Wind on instanced (or batched) paper: a vertex-shader bend about the foot (or the hanging line) of a card, driven by one shared
 * clock, phased by where each instance stands. Sway only on flags, laundry, awnings and garlands; tree crowns barely.
 * `amp` is the lean in radians at one metre above (or below) the pivot line, kept to half of what feels right.
 */
import * as THREE from 'three';

/** The shared clock of every swaying material (seconds; the game's fixed clock). */
export const PROP_TIME = { value: 0 };

export interface SwaySpec {
  /** Radians of lean per metre from the pivot line. */
  amp: number;
  /** Cycles per second. */
  hz: number;
  /** Height of the pivot line, metres above the prop's foot. */
  y0: number;
  /** 'base': the card leans out above the line (a tree, an awning); 'top': it hangs from the line (a flag, a garland). */
  from: 'base' | 'top';
  /** Phase change along x (a flag string ripples). */
  ripple?: number;
  /** Only cards nearer the prop's centre than this move (the poles of a flag string stand still). */
  xMax?: number;
  /** The lean saturates this many metres from the line (a hanging flag's own height). */
  wMax?: number;
}

export function applySway(m: THREE.Material, s: SwaySpec): void {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  const f = (n: number) => n.toFixed(5);
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.uniforms.uPropTime = PROP_TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPropTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#if defined( USE_BATCHING )
float swPh = batchingMatrix[3].x * 0.37 + batchingMatrix[3].z * 0.61;
#elif defined( USE_INSTANCING )
float swPh = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.61;
#else
float swPh = 0.0;
#endif
float swW = ${s.from === 'base' ? `max( 0.0, transformed.y - ${f(s.y0)} )` : `max( 0.0, ${f(s.y0)} - transformed.y )`};
${s.wMax !== undefined ? `swW = min( swW, ${f(s.wMax)} );` : ''}
${s.xMax !== undefined ? `swW *= 1.0 - smoothstep( ${f(s.xMax - 0.1)}, ${f(s.xMax + 0.1)}, abs( transformed.x ) );` : ''}
float swK = uPropTime * ${f(s.hz * Math.PI * 2)} + swPh + transformed.x * ${f(s.ripple ?? 0)};
transformed.z += swW * ${f(s.amp)} * ( sin( swK ) + 0.35 * sin( swK * 2.3 + 1.7 ) );`);
  };
  m.customProgramCacheKey = () => `${prevKey?.() ?? 'paper'}|sway${s.from}${f(s.amp)}${f(s.hz)}${f(s.y0)}${f(s.ripple ?? 0)}${f(s.xMax ?? 0)}${f(s.wMax ?? 0)}`;
  m.needsUpdate = true;
}

/**
 * The rise of one prop, as a pure function of time: p goes 0 -> 1 with a ~12 % overshoot and a quiver, settled by ~1 s
 * (docs/paper-spec.md MOTION). Negative time is the wait before this prop's turn (flat on the page).
 */
export function riseCurve(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1.4) return 1;
  return 1 - Math.exp(-6.2 * t) * Math.cos(2 * Math.PI * 1.5 * t);
}

/** Seconds a prop waits before it rises: nearest first, `perMetre` per metre of distance from the focus, capped. */
export function riseDelay(dist: number, jitter: number, perMetre = 0.012, cap = 0.9): number {
  return Math.min(cap, dist * perMetre) + jitter * 0.06;
}

/**
 * A low card that always shows its face to the camera: in the vertex shader its instance is turned about its own
 * vertical axis (vertex and normal) so the printed face looks at the lens from any side. For tufts and other small
 * things seen from every direction, where a fixed card would meet the camera edge-on.
 */
export function applyBillboard(m: THREE.Material, limit = 0): void {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  const lim = limit.toFixed(4);
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
#if defined( USE_INSTANCING ) || defined( USE_BATCHING )
#ifdef USE_BATCHING
mat4 bbM = batchingMatrix;
#else
mat4 bbM = instanceMatrix;
#endif
float bbYaw = atan( -bbM[0].z, bbM[0].x );
vec3 bbTo = cameraPosition - bbM[3].xyz;
float bbRel = atan( bbTo.x, bbTo.z ) - bbYaw;
bbRel -= 3.14159265 * floor( bbRel / 3.14159265 + 0.5 );
bbRel -= clamp( bbRel, -${lim}, ${lim} );
float bbC = cos( bbRel ), bbS = sin( bbRel );
objectNormal = vec3( bbC * objectNormal.x + bbS * objectNormal.z, objectNormal.y, -bbS * objectNormal.x + bbC * objectNormal.z );
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#if defined( USE_INSTANCING ) || defined( USE_BATCHING )
transformed = vec3( bbC * transformed.x + bbS * transformed.z, transformed.y, -bbS * transformed.x + bbC * transformed.z );
#endif`);
  };
  m.customProgramCacheKey = () => `${prevKey?.() ?? 'paper'}|billboard${lim}`;
  m.needsUpdate = true;
}

/**
 * How far a slotted cross (two printed planes at 90 deg: a tree, a pole) is turned about its vertical axis so that
 * neither plane is ever edge-on. `rel` is the camera's azimuth minus the prop's heading; the cross ends up at
 * `45 deg + spread * sin(4 rel)` to the line of sight, so each plane shows at least cos(45 deg + spread) of its width
 * (0.47 at spread 0.3) from any camera heading. The result is a smooth function of the heading (no pop while the
 * camera orbits) and unbounded: the cross follows the lens like a cylinder, which is what a round trunk or post does.
 * Done on the CPU, on the instance matrix, so the rise and the cast shadow turn with the card.
 */
export function crossTurn(rel: number, spread = 0.3): number {
  return rel - (Math.PI / 4 + spread * Math.sin(4 * rel));
}
