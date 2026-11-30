/**
 * The game's one look: paper. A WebGLRenderer with the kit's paper light rig (warm key from the side with soft,
 * contact-hardening shadows tinted by the world, a frontal fill, a hemisphere), the kit's PaperPost macro lens
 * (tilt-shift band on the player, contact occlusion, silhouette edge line, grade, far haze; no grain, no colour
 * fringes) and the four light moods of docs/paper-spec.md blended as the game clock turns.
 */
import * as THREE from 'three';
import { enableSoftShadows, fitShadow, PAPER_LIGHT, PaperPost, paperLights, paperTextures, type LensOptions, type PaperLightRig, type PaperTextures } from './lib/paperkit-3d.js';
import { keyDirection, LENS_DAY, MOODS, moodAt, type Mood, type MoodName, type SunHours } from './moods.ts';
import { adjustHaze, type WeatherLook } from '../weather/mapping.ts';
import { PAGE_LIGHT } from './page/pageMaterial.ts';
import { PANE_GLOW, PaperMaterials } from './materials.ts';
import { BuildingPaper } from './buildings/index.ts';
import { PALETTE, STOCK } from './palette.ts';

/** The only look mode: the realistic path (node materials, TSL post) is gone. */
export type LookMode = 'paper';
export const LOOK_MODE: LookMode = 'paper';

/** Kit values are authored for a 3.6-unit hero; the game's hero is 1.7 m. */
export const UNIT = 1.7 / 3.6;
/** Half-size of the key's shadow box (m) and its distance from the look-at point: covers the diorama frame. */
export const SHADOW_EXTENT_M = 42;
export const SHADOW_DISTANCE_M = 150;
export const SHADOW_MAP = 4096;

const _a = new THREE.Color(), _b = new THREE.Color(), _c = new THREE.Color();
const mixCol = (out: THREE.Color, a: string, b: string, k: number) => out.copy(_a.set(a)).lerp(_b.set(b), k);

export class PaperLook {
  readonly mode: LookMode = LOOK_MODE;
  readonly renderer: THREE.WebGLRenderer;
  readonly paper: PaperTextures;
  readonly materials: PaperMaterials;
  /** The printed buildings: prints, materials and the rise clock. */
  readonly buildings: BuildingPaper;
  readonly lights: PaperLightRig;
  readonly post: PaperPost;
  /** The lamp-pool multiplier of the current mood blend (StreetLights reads it), 0 by day. */
  lamp = 0;
  /** The current blend, for the HUD and captures. */
  current: { a: MoodName; b: MoodName; k: number } = { a: 'day', b: 'day', k: 0 };
  private post0: LensOptions;
  private applied = false;
  private weather?: WeatherLook;
  private dirCam = new THREE.Vector3();
  private right = new THREE.Vector3();
  private back = new THREE.Vector3();

  constructor(readonly scene: THREE.Scene, readonly camera: THREE.PerspectiveCamera, readonly opts: { diagKey?: boolean; size?: [number, number]; exposureScale?: number } = {}) {
    const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    const [w, h] = opts.size ?? [innerWidth, innerHeight];
    r.setSize(w, h);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.BasicShadowMap; // the soft-shadow patch replaces the basic path
    this.renderer = r;
    scene.background = new THREE.Color(PALETTE.hazeDay);
    scene.fog = null;
    this.paper = paperTextures(r, { color: STOCK, unitsPerTile: 6 * UNIT });
    this.materials = new PaperMaterials(this.paper);
    this.buildings = new BuildingPaper(this.paper, r);
    const d = MOODS.day;
    this.lights = paperLights(scene, {
      key: d.key, keyIntensity: d.ki, keyDir: keyDirection(d.az, d.elev), fill: d.fill, fillIntensity: d.fi, fillDir: [0.45, 0.5, 1.0],
      sky: d.sky, ground: d.skyG, skyIntensity: d.si, shadowExtent: SHADOW_EXTENT_M, distance: SHADOW_DISTANCE_M, mapSize: SHADOW_MAP,
    });
    this.lights.key.shadow.bias = -0.0003;
    this.lights.key.shadow.normalBias = 0.03;
    PAPER_LIGHT.leak.value.set(d.leak);
    enableSoftShadows(this.lights.key, { softness: 0.26, maxPenumbra: 1.4 * UNIT, sheet: 0.3 * UNIT });
    this.post = new PaperPost(r, scene, camera, LENS_DAY);
    this.post0 = { ...this.post.o, tint: [...this.post.o.tint] as [number, number, number] };
    this.dirCam.set(...keyDirection(d.az, d.elev));
  }

  /** Apply mood a blended k (0..1) of the way to mood b: key, fill, sky, shadow tint, panes, lamps and lens together. */
  mixMood(a: MoodName, b: MoodName = a, k = 0): void {
    this.current = { a, b, k };
    const A: Mood = MOODS[a], B: Mood = MOODS[b], L = this.lights, lerp = THREE.MathUtils.lerp;
    mixCol(L.key.color, A.key, B.key, k); L.key.intensity = lerp(A.ki, B.ki, k);
    mixCol(L.fill.color, A.fill, B.fill, k); L.fill.intensity = lerp(A.fi, B.fi, k);
    mixCol(L.sky.color, A.sky, B.sky, k); mixCol(L.sky.groundColor, A.skyG, B.skyG, k); L.sky.intensity = lerp(A.si, B.si, k);
    const da = keyDirection(A.az, A.elev), db = keyDirection(B.az, B.elev);
    this.dirCam.set(lerp(da[0], db[0], k), lerp(da[1], db[1], k), lerp(da[2], db[2], k)).normalize();
    mixCol(PAPER_LIGHT.leak.value, A.leak, B.leak, k);
    PAPER_LIGHT.wrap.value = lerp(A.wrap, B.wrap, k);
    const glow = lerp(A.glow, B.glow, k);
    PANE_GLOW.value = THREE.MathUtils.clamp((glow - 0.35) / 1.15, 0, 1) * 1.6;
    this.lamp = lerp(A.lamp, B.lamp, k);
    const o = this.post.o as unknown as Record<string, unknown>, base = this.post0 as unknown as Record<string, unknown>;
    const keys = new Set([...Object.keys(A.post), ...Object.keys(B.post), ...Object.keys(MOODS.night.post), ...Object.keys(MOODS.dusk.post), ...Object.keys(MOODS.golden.post)]);
    for (const key of keys) {
      const va = (A.post as Record<string, unknown>)[key] ?? base[key], vb = (B.post as Record<string, unknown>)[key] ?? base[key];
      o[key] = typeof va === 'number' ? lerp(va, vb as number, k)
        : Array.isArray(va) ? va.map((v: number, i: number) => lerp(v, (vb as number[])[i]!, k))
          : k <= 0 || va === vb ? va : k >= 1 ? vb : `#${mixCol(_c, va as string, vb as string, k).getHexString()}`;
    }
    this.applyWeather();
    if (this.opts.exposureScale) this.post.o.exposure *= this.opts.exposureScale; // test flag (?exposure=), see tools/look
    this.post.apply();
    (this.scene.background as THREE.Color).set(this.post.o.haze);
    if (this.opts.diagKey) { L.fill.intensity = 0; L.sky.intensity = 0; PAPER_LIGHT.leak.value.set('#000000'); PANE_GLOW.value = 0; this.lamp = 0; }
  }

  /** Move the blended mood by the weather: cloud softens the key and lifts the fill, a wet page is a step darker, the far haze follows the air. All by day; the night keeps its own light. */
  private applyWeather(): void {
    const w = this.weather;
    if (!w) return;
    const lerp = THREE.MathUtils.lerp, day = 1 - THREE.MathUtils.clamp(this.lamp, 0, 1);
    this.lights.key.intensity *= lerp(1, w.keyScale, day);
    this.lights.fill.intensity *= lerp(1, w.fillBoost, day);
    const o = this.post.o;
    o.exposure *= lerp(1, w.exposureScale, day);
    const h = adjustHaze({ amount: o.hazeAmount, start: o.hazeStart, end: o.hazeEnd }, w, day);
    o.hazeAmount = h.amount; o.hazeStart = h.start; o.hazeEnd = h.end;
    if (h.tintMix > 0) o.haze = `#${mixCol(_c, o.haze, w.hazeTint, h.tintMix).getHexString()}`;
  }

  /** The weather's look (cloud, rain, air); re-applies the current light when it changes. */
  setWeather(w: WeatherLook): void {
    const prev = this.weather;
    if (prev && prev.keyScale === w.keyScale && prev.fillBoost === w.fillBoost && prev.exposureScale === w.exposureScale && prev.hazeScale === w.hazeScale
      && prev.hazeRangeScale === w.hazeRangeScale && prev.hazeTint === w.hazeTint && prev.hazeTintMix === w.hazeTintMix) { this.weather = w; return; }
    this.weather = w;
    this.applied = false;
  }

  /** The light for a time of day (hours), or a held mood. `sun` shifts the dawn and dusk windows to the day's sunrise and sunset. */
  setTime(hours: number, held?: MoodName, sun?: SunHours): void {
    const m = held ? { a: held, b: held, k: 0 } : moodAt(hours, sun);
    const c = this.current;
    if (this.applied && c.a === m.a && c.b === m.b && Math.abs(c.k - m.k) < 1e-4) return;
    this.applied = true;
    this.mixMood(m.a, m.b, m.k);
  }

  /**
   * Turn the light rig with the camera (the key stays 55 deg off its axis, to its left) and centre the shadow box on
   * what the camera looks at, snapped to whole shadow texels so the soft edges do not crawl.
   */
  follow(cameraYaw: number, lookAt: THREE.Vector3): void {
    this.back.set(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    this.right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    const k = this.lights.key, f = this.lights.fill, d = this.dirCam;
    const world = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(0, y, 0).addScaledVector(this.right, x).addScaledVector(this.back, z).normalize();
    world(d.x, d.y, d.z, k.position).multiplyScalar(SHADOW_DISTANCE_M).add(k.target.position);
    world(0.45, 0.5, 1.0, f.position).multiplyScalar(SHADOW_DISTANCE_M).add(f.target.position);
    fitShadow(this.lights, lookAt);
    // the page prints its paper layers' shadows and lips towards the same light
    PAGE_LIGHT.value.set(k.position.x - k.target.position.x, k.position.z - k.target.position.z).normalize();
  }

  setSize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.post.setSize(w, h);
  }

  /** Render one frame through the lens, focused on `focus` (the player's chest). */
  render(time: number, focus: THREE.Vector3): void {
    this.post.focus.copy(focus);
    this.post.render(time);
  }
}
