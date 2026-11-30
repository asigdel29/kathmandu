/**
 * The printed sheet for the airfield's turf, apron, taxiways and runway: matte paper with small marks gathered in
 * drifts (dust flecks in two values, from a slow world-space noise) and soft watercolour washes. The airfield's sheets
 * lie a few centimetres above the page the valley is printed on, so they carry their own print.
 */
import * as THREE from 'three';
import { paperMaterial, type PaperTextures } from '../paper/lib/paperkit-3d.js';

export function groundPaper(paper: PaperTextures, opts: { color: string; vertexColors?: boolean; key: string }): THREE.MeshLambertMaterial {
  const m = paperMaterial({ color: opts.color, vertexColors: opts.vertexColors ?? false, map: paper.map, normalMap: paper.normalMap, normalScale: 0.3 }); // the grain stays quiet under the macro lens
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => {
    base.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGP;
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
}`);
  };
  m.customProgramCacheKey = () => `paper-ground-${opts.key}`;
  m.userData.paper = true;
  return m;
}
