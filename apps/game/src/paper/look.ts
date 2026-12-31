/**
 * The game's one look: paper. A WebGLRenderer with the kit's paper light rig (warm key from the side with soft,
 * contact-hardening shadows tinted by the world, a frontal fill, a hemisphere), the kit's PaperPost macro lens
 * (tilt-shift band on the player, contact occlusion, silhouette edge line, grade, far haze; no grain, no colour
 * fringes) and the four light moods of docs/paper-spec.md blended as the game clock turns.
 */
import * as THREE from 'three';
import { enableSoftShadows, fitShadow, PAPER_LIGHT, PaperPost, paperLights, paperTextures, type LensOptions, type PaperLightRig, type PaperTextures } from './lib/paperkit-3d.js';
import { keyAzimuth, keyDirection, LENS_DAY, MOODS, moodAt, MOON_AZIMUTH_DEG, sunAzimuth, sunDirection, type Mood, type MoodName, type SunHours } from './moods.ts';
import type { SkyLight } from '../sky/SkySystem.ts';
import { MOON_DISC_ELEV_DEG } from '../sky/skyMoods.ts';
import { adjustHaze, type WeatherLook } from '../weather/mapping.ts';
import { PAGE_LIGHT } from './page/pageMaterial.ts';
import { FAR_ROOF, FAR_ROOF_M, PANE_GLOW, PaperMaterials } from './materials.ts';
import { BuildingPaper } from './buildings/index.ts';
import { PALETTE } from './palette.ts';
import { stockTextures, UNIT } from './stock.ts';
import { honoured, withLowLatency } from '../render/lowLatency.ts';
import { QUALITY, type QualitySettings } from '../render/quality.ts';

/** The only look mode: the realistic path (node materials, TSL post) is gone. */
export type LookMode = 'paper';
export const LOOK_MODE: LookMode = 'paper';

export { UNIT };
/** Half-size of the key's shadow box (m) and its distance from the look-at point: covers the diorama frame. */
export const SHADOW_EXTENT_M = 42;
export const SHADOW_DISTANCE_M = 150;
export const SHADOW_MAP = QUALITY.full.shadowMap;
/** The free camera widens the shadow box with its distance, so a close street view is covered; beyond this the box stops growing. */
export const SHADOW_EXTENT_MAX_M = 320;
/** Haze of a sharp (Explore) frame: where it starts and ends in distances, and how much of the haze colour the far ground takes. */
const EXPLORE_HAZE = { start: 1.0, end: 3.6, amount: 0.7 };

const _a = new THREE.Color(), _b = new THREE.Color(), _c = new THREE.Color();
const mixCol = (out: THREE.Color, a: string, b: string, k: number) => out.copy(_a.set(a)).lerp(_b.set(b), k);

/**
 * The kit's soft shadows bake the box's width into their penumbra constants. Making the penumbra scale with the light's
 * `shadow.radius` (1 = as baked, 42 / extent for a wider box) keeps shadow edges the same width in metres at any box size.
 */
export function scaleSoftShadowByRadius(): boolean {
  let c = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (c.includes('orK')) return true;
  const head = 'float papercraftPCSS( sampler2D sm, vec2 uv, float zr ) {';
  const at = c.indexOf(head);
  const call = 'papercraftPCSS( shadowMap, shadowCoord.xy, shadowCoord.z )';
  if (at < 0 || !c.includes(call)) return false;
  const end = c.indexOf('\n}\n', at);
  let body = c.slice(at, end);
  body = body.replace(head, 'float papercraftPCSS( sampler2D sm, vec2 uv, float zr, float orK ) {')
    .replace(/OR_SEARCH_UV/g, '(OR_SEARCH_UV * orK)').replace(/OR_PENUMBRA/g, '(OR_PENUMBRA * orK)').replace(/OR_MIN_UV/g, '(OR_MIN_UV * orK)');
  c = c.slice(0, at) + body + c.slice(end);
  THREE.ShaderChunk.shadowmap_pars_fragment = c.replace(call, 'papercraftPCSS( shadowMap, shadowCoord.xy, shadowCoord.z, shadowRadius )');
  return true;
}

/** The lens settings a mood sets and the free camera adjusts with its distance. */
interface MoodLens { maxBlur: number; hazeStart: number; hazeEnd: number; hazeAmount: number; ao: number; edgeLine: number }

export class PaperLook {
  readonly mode: LookMode = LOOK_MODE;
  readonly renderer: THREE.WebGLRenderer;
  /** True when the browser presents the canvas without waiting for the compositor (the `desynchronized` hint was honoured). */
  readonly lowLatency: boolean;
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
  /** The key sits where the game clock puts it, whatever the camera does (the game). The test card and landmark pages turn it with their camera instead. */
  worldKey = true;
  /** The game hour the key's azimuth follows. */
  hours = 16.5;
  /** The blended key elevation of the current mood (degrees). */
  private elev = 50;
  /** The night's share of the current mood blend: the key is the moon's, not the sun's, by this much. */
  private night = 0;
  private sun = new THREE.Vector3();
  private moodLens!: MoodLens;
  private lensSig = '';
  private dofPass: THREE.ShaderMaterial;
  private copyPass: THREE.ShaderMaterial;
  private shadowExtent = SHADOW_EXTENT_M;

  constructor(readonly scene: THREE.Scene, readonly camera: THREE.PerspectiveCamera, readonly opts: { diagKey?: boolean; size?: [number, number]; exposureScale?: number; lowLatency?: boolean; /** What the picture may cost the graphics chip (default: the full look). */ quality?: QualitySettings } = {}) {
    const q = opts.quality ?? QUALITY.full;
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block'; // what the renderer sets on a canvas of its own
    const r = new THREE.WebGLRenderer({ canvas: withLowLatency(canvas, opts.lowLatency === true), antialias: false, powerPreference: 'high-performance' });
    this.lowLatency = honoured(r.getContext());
    this.basePixelRatio = Math.min(devicePixelRatio, q.pixelRatioCap);
    r.setPixelRatio(this.basePixelRatio);
    const [w, h] = opts.size ?? [innerWidth, innerHeight];
    r.setSize(w, h);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.BasicShadowMap; // the soft-shadow patch replaces the basic path
    this.renderer = r;
    scene.background = new THREE.Color(PALETTE.hazeDay);
    scene.fog = null;
    this.paper = stockTextures(r);
    this.materials = new PaperMaterials(this.paper);
    this.buildings = new BuildingPaper(this.paper, r);
    const d = MOODS.day;
    this.lights = paperLights(scene, {
      key: d.key, keyIntensity: d.ki, keyDir: keyDirection(d.az, d.elev), fill: d.fill, fillIntensity: d.fi, fillDir: [0.45, 0.5, 1.0],
      sky: d.sky, ground: d.skyG, skyIntensity: d.si, shadowExtent: SHADOW_EXTENT_M, distance: SHADOW_DISTANCE_M, mapSize: q.shadowMap,
    });
    this.lights.key.shadow.bias = -0.0003;
    this.lights.key.shadow.normalBias = 0.03 * (QUALITY.full.shadowMap / q.shadowMap); // a coarser map has wider texels: the offset that keeps a lit face clear of its own shadow grows with them
    PAPER_LIGHT.leak.value.set(d.leak);
    enableSoftShadows(this.lights.key, { softness: 0.26, maxPenumbra: 1.4 * UNIT, sheet: 0.3 * UNIT, blockerSamples: q.blockerSamples, filterSamples: q.filterSamples });
    scaleSoftShadowByRadius();
    this.post = new PaperPost(r, scene, camera, { ...LENS_DAY, dofScale: 0.5 }); // the Walk lens's blur is drawn at half size (see the grade pass)
    this.post.rtScene.samples = q.msaa; // set before the target is first drawn into
    this.post0 = { ...this.post.o, tint: [...this.post.o.tint] as [number, number, number] };
    this.dirCam.set(...keyDirection(d.az, d.elev));
    this.elev = d.elev;
    this.dofPass = this.post.dof as THREE.ShaderMaterial;
    // A sharp frame skips the depth blur: the same pass with a plain copy in place of the blur
    this.copyPass = new THREE.ShaderMaterial({
      uniforms: this.dofPass.uniforms, vertexShader: this.dofPass.vertexShader, depthTest: false, depthWrite: false,
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tColor; void main() { gl_FragColor = texture2D( tColor, vUv ); }',
    });
    this.snapshotLens();
  }

  private snapshotLens(): void {
    const o = this.post.o;
    this.moodLens = { maxBlur: o.maxBlur, hazeStart: o.hazeStart, hazeEnd: o.hazeEnd, hazeAmount: o.hazeAmount, ao: o.ao, edgeLine: o.edgeLine };
  }

  /**
   * The lens for a camera: `sharp` 1 is the free camera's frame (no depth blur pass at all, the haze scaled to the
   * camera's distance `dist`, contact occlusion and the silhouette line faded where depth gets coarse), 0 the macro
   * lens of Walk with its tilt-shift band. In between (a hand-off) the blur eases out and the haze eases in.
   */
  setLens(sharp: number, dist: number): void {
    const m = this.moodLens, k = THREE.MathUtils.clamp(sharp, 0, 1), o = this.post.o;
    const fade = THREE.MathUtils.clamp(1 - dist / 900, 0, 1);
    const L = THREE.MathUtils.lerp;
    const maxBlur = m.maxBlur * (1 - k), hazeStart = L(m.hazeStart, dist * EXPLORE_HAZE.start, k), hazeEnd = L(m.hazeEnd, dist * EXPLORE_HAZE.end, k);
    const hazeAmount = L(m.hazeAmount, Math.max(m.hazeAmount, EXPLORE_HAZE.amount), k), ao = m.ao * L(1, fade, k), edgeLine = m.edgeLine * L(1, 0.15 + 0.85 * fade, k);
    const sig = `${maxBlur.toFixed(2)}|${hazeStart.toFixed(1)}|${hazeEnd.toFixed(1)}|${hazeAmount.toFixed(3)}|${ao.toFixed(3)}|${edgeLine.toFixed(3)}`;
    const skip = k >= 0.999;
    if (this.post.dof !== (skip ? this.copyPass : this.dofPass)) this.post.dof = skip ? this.copyPass : this.dofPass;
    if (sig === this.lensSig) return;
    this.lensSig = sig;
    Object.assign(o, { maxBlur, hazeStart, hazeEnd, hazeAmount, ao, edgeLine });
    this.post.apply();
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
    // the camera-dependent lens keys go back to the mood's own values first (setLens adjusts them again)
    for (const key of ['maxBlur', 'hazeStart', 'hazeEnd', 'hazeAmount', 'ao', 'edgeLine']) o[key] = base[key];
    const keys = new Set([...Object.keys(A.post), ...Object.keys(B.post), ...Object.keys(MOODS.night.post), ...Object.keys(MOODS.dusk.post), ...Object.keys(MOODS.golden.post)]);
    for (const key of keys) {
      const va = (A.post as Record<string, unknown>)[key] ?? base[key], vb = (B.post as Record<string, unknown>)[key] ?? base[key];
      o[key] = typeof va === 'number' ? lerp(va, vb as number, k)
        : Array.isArray(va) ? va.map((v: number, i: number) => lerp(v, (vb as number[])[i]!, k))
          : k <= 0 || va === vb ? va : k >= 1 ? vb : `#${mixCol(_c, va as string, vb as string, k).getHexString()}`;
    }
    this.elev = lerp(A.elev, B.elev, k);
    this.night = (a === 'night' ? 1 - k : 0) + (b === 'night' ? k : 0);
    this.applyWeather();
    if (this.opts.exposureScale) this.post.o.exposure *= this.opts.exposureScale; // test flag (?exposure=), see tools/look
    this.snapshotLens(); this.lensSig = '';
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


  /**
   * The light as the paper sky and the far range take it: the mood blend, the world-fixed key (the range is lit from
   * where the shadows fall from), the sun and the moon where the sky draws them, and the lens' own haze so the range's
   * bands pick up where the world's haze leaves off. The moon is drawn lower than its light so it shows at a low tilt.
   */
  skyState(camera: THREE.PerspectiveCamera): SkyLight {
    const night = this.night, o = this.post.o;
    const key = new THREE.Vector3(...sunDirection(keyAzimuth(this.hours, night), this.elev));
    const sun = new THREE.Vector3(...sunDirection(sunAzimuth(this.hours), Math.max(this.elev, 6)));
    const moon = new THREE.Vector3(...sunDirection(MOON_AZIMUTH_DEG, MOON_DISC_ELEV_DEG));
    const right = this.right.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    return {
      a: this.current.a, b: this.current.b, k: this.current.k,
      light: { key, sun, sunAmt: 1 - night, moon, moonAmt: night, night },
      haze: { start: o.hazeStart, end: o.hazeEnd, amount: o.hazeAmount, focusX: this.post.focus.x, focusZ: this.post.focus.z, rightX: right.x, rightZ: right.z },
    };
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
    this.hours = hours;
    const m = held ? { a: held, b: held, k: 0 } : moodAt(hours, sun);
    const c = this.current;
    if (this.applied && c.a === m.a && c.b === m.b && Math.abs(c.k - m.k) < 1e-4) return;
    this.applied = true;
    this.mixMood(m.a, m.b, m.k);
  }

  /**
   * Place the key and the fill and centre the shadow box on what the camera looks at, snapped to whole shadow texels so
   * the soft edges do not crawl. In the game the key is world-fixed (the sun's place for the game hour: shadows do not
   * swing while the camera orbits) and only the fill, which keeps camera-facing cards from going grey, turns with the
   * camera. `viewDist` (the free camera's distance to its target, 0 for the chase camera) widens the shadow box and
   * turns the flat roofs to their far colour; the soft edges keep their width in metres. The test card sets `worldKey = false` and gets the old camera-relative key.
   */
  follow(cameraYaw: number, lookAt: THREE.Vector3, viewDist = 0): void {
    this.back.set(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    this.right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    const k = this.lights.key, f = this.lights.fill, d = this.dirCam;
    const world = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(0, y, 0).addScaledVector(this.right, x).addScaledVector(this.back, z).normalize();
    FAR_ROOF.value = THREE.MathUtils.smoothstep(viewDist, ...FAR_ROOF_M);
    const extent = THREE.MathUtils.clamp(viewDist * 0.8, SHADOW_EXTENT_M, SHADOW_EXTENT_MAX_M);
    if (extent !== this.shadowExtent) {
      this.shadowExtent = extent;
      const c = k.shadow.camera;
      c.left = -extent; c.right = extent; c.top = extent; c.bottom = -extent;
      c.updateProjectionMatrix();
      k.shadow.radius = SHADOW_EXTENT_M / extent;
    }
    if (this.worldKey) k.position.set(...sunDirection(keyAzimuth(this.hours, this.night), this.elev)).multiplyScalar(SHADOW_DISTANCE_M).add(k.target.position);
    else world(d.x, d.y, d.z, k.position).multiplyScalar(SHADOW_DISTANCE_M).add(k.target.position);
    world(0.45, 0.5, 1.0, f.position).multiplyScalar(SHADOW_DISTANCE_M).add(f.target.position);
    fitShadow(this.lights, lookAt);
    // the page prints its paper layers' shadows and lips towards the same light
    PAGE_LIGHT.value.set(k.position.x - k.target.position.x, k.position.z - k.target.position.z).normalize();
  }

  setSize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.sizePost(w, h);
  }

  /**
   * Sizes the post chain. The blur's tap count follows the frame's size, and it is the blur's own material that must take it: the post
   * chain sets it on whichever pass is in use, so a resize in the free camera (the plain copy in use) used to leave the blur's count
   * stale and relink the copy for nothing. A new count is a new program, which `blurChanged` hears of so that it is linked ahead of its use.
   */
  private sizePost(w: number, h: number): void {
    const in_use = this.post.dof, taps = this.dofPass.defines?.TAPS;
    this.post.dof = this.dofPass;
    this.post.setSize(w, h);
    this.post.dof = in_use;
    if (this.dofPass.defines?.TAPS !== taps) this.blurChanged?.();
  }
  /** Called when the blur pass's program changes (a new tap count): the game links the new one in the background. */
  blurChanged?: () => void;

  /** The blur pass on a stand-in quad, with the target it is drawn into: what the game compiles to link its program before the lens first uses it. */
  blurStandIn(): { object: THREE.Object3D; target: THREE.WebGLRenderTarget } {
    this.blurQuad ??= new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.dofPass);
    return { object: this.blurQuad, target: this.post.rtDof };
  }
  private blurQuad?: THREE.Mesh;

  /** The pixel ratio the screen asks for, capped at 1.5 (a larger frame costs more than it shows). */
  private readonly basePixelRatio: number;
  private scale = 1;
  /** The share of the base pixel ratio the frame is drawn at now (dynamic resolution; 1 = full). */
  get renderScale(): number { return this.scale; }

  /** Draw at `scale` of the base pixel ratio: the canvas and the post chain's targets are resized, nothing else changes. */
  setRenderScale(scale: number): void {
    if (scale === this.scale) return;
    this.scale = scale;
    const size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(this.basePixelRatio * scale);
    this.sizePost(size.x, size.y);
  }

  /** Render one frame through the lens, focused on `focus` (the player's chest). */
  render(time: number, focus: THREE.Vector3): void {
    this.post.focus.copy(focus);
    this.post.render(time);
  }
}
