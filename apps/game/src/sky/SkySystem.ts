/**
 * The paper sky and the far range as one system: when the view needs them (a low tilt, or a height over the valley),
 * what to load (after the first frame, never before), how to build it without holding a frame up, and what the
 * backdrop and the peak tags are told each frame (the world's light, haze and weather).
 */
import * as THREE from 'three';
import { decodeRange, RANGE_KEYS, type RangeRing } from '@ktm/geo';
import { Backdrop, type BackdropLight, type BackdropWeather, type MainHaze } from './Backdrop.ts';
import { ContourBuilder, surfaceAt } from './contour.ts';
import { PeakTags, tagsVisible, type PeaksFile } from './Peaks.ts';
import { needsBackdrop, topRayDeg } from './skyMoods.ts';
import type { MoodName } from '../paper/moods.ts';
import type { WeatherLook } from '../weather/mapping.ts';
import { tileFile } from '../world/tileFetch.ts';

/** Each peak's stick stands on the smooth surface the range draws: the highest point within a kilometre of the named summit (the surface is a sample, so the summit may sit a cell away). */
export function standOnSurface(file: PeaksFile, rings: readonly RangeRing[]): void {
  for (const p of file.peaks) {
    let top = -Infinity;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) top = Math.max(top, surfaceAt(rings, p.x + dx * 300, p.z + dz * 300) ?? -Infinity);
    if (Number.isFinite(top)) p.surface = top;
  }
}

export type SkyLoad = 'idle' | 'loading' | 'building' | 'ready' | 'failed' | 'off';

/** Frames the game draws before the sky asks for anything: the first frame is never held up by it. */
export const FIRST_FRAMES = 45;
/** The most a frame spends building the range's cut card (ms). */
export const BUILD_SLICE_MS = 3;
/** Where the world's own pages end, by what the camera sees (m): the backdrop is drawn only when the top of the frame reaches past that. */
export const PAGE_REACH = { walk: 1200, exploreNear: 4000, exploreFar: 14000 } as const;

/** The light as the backdrop is told it each frame (PaperLook.skyState). */
export interface SkyLight {
  a: MoodName; b: MoodName; k: number;
  light: BackdropLight;
  haze: MainHaze;
}

/** The weather's three hooks for the backdrop, from the live (or chosen) weather's look. */
export function backdropWeather(w: WeatherLook): BackdropWeather {
  const c = (x: number) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
  return {
    cloud: c((1 - w.keyScale) / 0.45),
    haze: c((w.hazeScale - 0.35) / (2.2 - 0.35)),
    wet: c(Math.max(w.rain, w.mist * 0.8)),
  };
}

export interface SkyView {
  mode: 'explore' | 'walk';
  /** degrees below the horizon the camera looks */
  tilt: number;
  /** the ground height under the view (world Y) */
  groundY: number;
  /** the Explore camera's distance to the point it looks at (0 in Walk) */
  dist: number;
  /** the simulated clock, seconds: the clouds drift with it */
  time?: number;
  camera: THREE.PerspectiveCamera;
  viewportW: number; viewportH: number;
}

/** Does the top of the frame reach past the world's own pages? (Then the sky and the range show there.) */
export function reachesBeyondPages(v: { mode: 'explore' | 'walk'; tilt: number; fov: number; height: number; dist: number }): boolean {
  const top = topRayDeg(v.tilt, v.fov);
  if (top <= 0.5) return true;
  const hit = v.height / Math.tan((top * Math.PI) / 180);
  const reach = v.mode === 'walk' ? PAGE_REACH.walk : v.dist < 1500 ? PAGE_REACH.exploreNear : PAGE_REACH.exploreFar;
  return hit > reach;
}

export class SkySystem {
  readonly backdrop = new Backdrop();
  readonly tags: PeakTags;
  state: SkyLoad;
  private frames = 0;
  private builder?: ContourBuilder;
  private moodKey = '';
  private bytes = 0;

  constructor(private readonly base: string, enabled = true) {
    this.tags = new PeakTags();
    this.state = enabled ? 'idle' : 'off';
  }

  get enabled(): boolean { return this.state !== 'off'; }
  /** Gzipped bytes fetched for the range and the peaks. */
  get fetchedBytes(): number { return this.bytes; }

  /** Once per frame, after the lens and the light are set for the frame. */
  update(v: SkyView, light: SkyLight, weather?: WeatherLook): void {
    if (this.state === 'off') { this.backdrop.active = false; this.tags.update(v.camera, v.viewportW, v.viewportH, false); return; }
    this.frames++;
    const cam = v.camera, height = Math.max(1, cam.position.y - v.groundY);
    const altitude = v.mode === 'explore' ? Math.max(0, cam.position.y - v.groundY) : 0;
    const dist = v.mode === 'explore' ? v.dist : 0;
    if (this.state === 'idle' && this.frames > FIRST_FRAMES && needsBackdrop(v.tilt, altitude)) void this.load();
    if (this.state === 'building' && this.builder) this.stepBuild(BUILD_SLICE_MS);
    const active = reachesBeyondPages({ mode: v.mode, tilt: v.tilt, fov: cam.fov, height, dist });
    this.backdrop.active = active;
    if (active) {
      const key = `${light.a}|${light.b}|${light.k.toFixed(3)}`;
      if (key !== this.moodKey) { this.moodKey = key; this.backdrop.setMood(light.a, light.b, light.k); this.tags.setLight(this.backdrop.palette.amb, this.backdrop.palette.key); }
      this.backdrop.setLight(light.light);
      this.backdrop.setMainHaze(light.haze);
      if (v.time !== undefined) this.backdrop.setTime(v.time);
      if (weather) this.backdrop.setWeather(backdropWeather(weather));
    }
    this.tags.update(cam, v.viewportW, v.viewportH, active && tagsVisible(v.mode, v.tilt));
  }

  /** A slice of the range's cut card: true once it is built and the backdrop has it. */
  private stepBuild(ms: number): boolean {
    if (!this.builder) return this.state === 'ready';
    if (this.builder.step(ms)) { this.backdrop.setRange(this.builder.result()); this.builder = undefined; this.state = 'ready'; return true; }
    return false;
  }

  /**
   * Fetch the range and the peaks and build the cut card now, whatever the view needs (the loading screen waits for it: a player who tilts up
   * in the first seconds finds the rim and the Himalaya there). `slice` is the time one task of the build may take, ms.
   */
  async preload(slice = 6): Promise<void> {
    if (this.state === 'off' || this.state === 'failed') return;
    await this.load();
    while (this.state === 'building' && !this.stepBuild(slice)) await new Promise<void>((r) => setTimeout(r, 0));
  }

  private loadP?: Promise<void>;
  private load(): Promise<void> { return (this.loadP ??= this.fetchRange()); }

  private async fetchRange(): Promise<void> {
    this.state = 'loading';
    try {
      const [heights, peaks] = await Promise.all([this.fetchHeights(), this.fetchPeaks()]);
      standOnSurface(peaks, heights);
      this.tags.setPeaks(peaks);
      this.tags.setLight(this.backdrop.palette.amb, this.backdrop.palette.key);
      this.builder = new ContourBuilder(heights);
      this.state = 'building';
    } catch (e) {
      this.state = 'failed';
      console.warn('far range:', e instanceof Error ? e.message : e);
    }
  }

  private async fetchHeights() {
    if (typeof DecompressionStream === 'undefined') throw new Error('no DecompressionStream');
    // unpacked after the request: a malformed file is not asked for again
    const packed = await tileFile(`${this.base}${RANGE_KEYS.heights}`, (res) => res.arrayBuffer());
    if (!packed) throw new Error('range.bin.gz: 404');
    this.bytes += packed.byteLength;
    const raw = await new Response(new Response(packed).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return decodeRange(new Uint8Array(raw));
  }

  private async fetchPeaks(): Promise<PeaksFile> {
    let bytes = 0;
    const text = await tileFile(`${this.base}${RANGE_KEYS.peaks}`, (res) => { bytes = Number(res.headers.get('content-length') ?? 0); return res.text(); });
    if (text === undefined) throw new Error('peaks.json: 404');
    this.bytes += bytes;
    return JSON.parse(text) as PeaksFile;
  }


  dispose(): void { this.backdrop.dispose(); this.tags.dispose(); }
}
