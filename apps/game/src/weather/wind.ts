/**
 * Wind on the paper cloth: prayer flags and banners sway with the weather's wind, still subtle. One pair of uniforms
 * is shared by every swaying material; the game sets `WIND.scale` from the weather and `WIND.time` from the
 * simulated clock (so a fixed-clock capture repeats).
 */
import * as THREE from 'three';

export const WIND = { scale: { value: 1 }, time: { value: 0 } };

/** Largest sideways reach of a flag's free end at wind scale 1, metres (flags are ~1 m: a few degrees of swing). */
export const SWAY_REACH_M = 0.09;

/**
 * Let a paper material's geometry sway: vertices hang freer the further they are below the top of the model (the
 * rail or the pole holds it), moving sideways by a slow wave that differs from instance to instance. Works on
 * instanced meshes; the paper lighting of the base material is kept.
 */
export function withSway(m: THREE.Material, geometry: THREE.BufferGeometry): THREE.Material {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox!;
  const top = bb.max.y, height = Math.max(0.05, bb.max.y - bb.min.y);
  const base = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uWindScale = WIND.scale;
    shader.uniforms.uWindTime = WIND.time;
    shader.uniforms.uSwayTop = { value: top };
    shader.uniforms.uSwayH = { value: height };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindScale;\nuniform float uWindTime;\nuniform float uSwayTop;\nuniform float uSwayH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float swayW = clamp((uSwayTop - position.y) / uSwayH, 0.0, 1.0);
        #ifdef USE_INSTANCING
          vec3 swayAt = vec3(instanceMatrix[3]);
        #else
          vec3 swayAt = vec3(0.0);
        #endif
        float swayPh = uWindTime * 1.9 + swayAt.x * 0.37 + swayAt.z * 0.29 + position.x * 1.3;
        transformed.z += swayW * uWindScale * ${SWAY_REACH_M.toFixed(3)} * sin(swayPh);
        transformed.x += swayW * uWindScale * ${(SWAY_REACH_M * 0.45).toFixed(3)} * sin(swayPh * 1.7 + 1.3);`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}-sway`;
  return m;
}
