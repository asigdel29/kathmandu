/**
 * The air a flyer is in: the sun's direction by the hour (ridges facing it lift), a steady valley breeze, and the
 * terrain under it. `makeSky` builds the `Sky` the sims read from the game's ground height; thermals are added by the
 * glider session. Pure.
 */
import type { Sky } from './flight.ts';
import type { XZ } from './thermals.ts';

/** Unit horizontal direction toward the sun: east at 06:00, south (the sun of the northern hemisphere) at noon, west at 18:00. */
export function sunDirection(hour: number): XZ {
  const a = ((((hour - 6) % 24) + 24) % 24) / 12 * Math.PI;
  return { x: Math.cos(a), z: Math.sin(a) };
}

/** The valley breeze blows up the valley by day (north-west here) and weakly down it at night: unit direction and speed, m/s. */
export function valleyWind(hour: number): { wind: XZ; speed: number } {
  const day = hour >= 8 && hour < 17.5;
  const up = { x: -0.55, z: -0.835 };
  return day ? { wind: up, speed: 2.4 } : { wind: { x: -up.x, z: -up.z }, speed: 1 };
}

/** Terrain gradient by central differences over `h` metres. */
export function gradientOf(groundY: (x: number, z: number) => number, x: number, z: number, h = 4): XZ {
  return { x: (groundY(x + h, z) - groundY(x - h, z)) / (2 * h), z: (groundY(x, z + h) - groundY(x, z - h)) / (2 * h) };
}

export function makeSky(groundY: (x: number, z: number) => number, hour: number): Sky {
  const w = valleyWind(hour);
  return { groundY, gradient: (x, z) => gradientOf(groundY, x, z), thermals: [], wind: w.wind, windSpeed: w.speed, sunward: sunDirection(hour) };
}
