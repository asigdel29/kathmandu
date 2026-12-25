/**
 * The drawing quality: what the picture costs the graphics chip. `full` is the look of the paper spec (a desktop, a
 * capture, a test). `lite` is for a phone or a tablet, whose chip fills far fewer pixels a second: the same scene and
 * the same paper, with a smaller shadow map, fewer shadow samples, less antialiasing, a lower floor for the
 * dynamic resolution and a thinner crowd and traffic. Pure: the caller reads the page and passes what it found.
 */
/** The name of a drawing quality. */
export type Quality = 'full' | 'lite';

/** What one drawing quality sets in the renderer and in the street. */
export interface QualitySettings {
  /** The most device pixels drawn for each CSS pixel. */
  pixelRatioCap: number;
  /** The shares of the base pixel ratio the dynamic resolution steps between, best first. */
  dynLevels: readonly number[];
  /** The key light's shadow map, pixels on a side. */
  shadowMap: number;
  /** Samples of the soft shadow for each pixel: the search for what blocks the light, then the filter. */
  blockerSamples: number;
  filterSamples: number;
  /** Multisampling of the scene's target. */
  msaa: number;
  /** The most vehicles in the traffic and the most people on the street: each is simulated and drawn on the one thread a phone has to spare. */
  maxTraffic: number;
  maxPeople: number;
  /** The share of its side a print of the far and small things takes on the GPU (paper/phonePrints.ts). */
  printShare: number;
}

/** The settings of each quality. `full` is the reference: the look gate and the tests draw it. */
export const QUALITY: Readonly<Record<Quality, QualitySettings>> = {
  full: { pixelRatioCap: 1.5, dynLevels: [1, 0.75, 0.5], shadowMap: 4096, blockerSamples: 16, filterSamples: 24, msaa: 4, maxTraffic: 60, maxPeople: 120, printShare: 1 },
  lite: { pixelRatioCap: 1.5, dynLevels: [1, 0.8, 0.66, 0.5, 0.4], shadowMap: 2048, blockerSamples: 8, filterSamples: 12, msaa: 2, maxTraffic: 36, maxPeople: 72, printShare: 0.5 },
};

/** What the page tells about the device and the run. */
export interface QualityEnv {
  /** The page's query string: `?quality=full` or `?quality=lite` decides. */
  search: string;
  /** The first pointer is a finger (`(pointer: coarse)`): a phone or a tablet. */
  coarsePointer: boolean;
  /** A capture or a test run: always the full look. */
  capture: boolean;
}

/** The quality for a page: the query decides first, then a capture (full), then the pointer (a finger draws lite). */
export function pickQuality(env: QualityEnv): Quality {
  const asked = new URLSearchParams(env.search).get('quality');
  if (asked === 'full' || asked === 'lite') return asked;
  if (env.capture) return 'full';
  return env.coarsePointer ? 'lite' : 'full';
}
