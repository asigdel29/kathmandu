// Type declarations for the vendored paperkit-3d.js (the kit itself is plain ESM JavaScript, kept unchanged).
import type * as THREE from 'three';

export interface PaperTextures { sheet: HTMLCanvasElement; map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; unitsPerTile: number }
export function paperTextures(renderer: THREE.WebGLRenderer, opts?: { color?: string; seed?: number; size?: number; unitsPerTile?: number; normalStrength?: number; fibres?: number; mottle?: number }): PaperTextures;

export const PAPER_LIGHT: {
  wrap: { value: number };
  leak: { value: THREE.Color };
  trans: { value: number };
  transTint: { value: THREE.Color };
};

export function paperMaterial(opts?: {
  color?: THREE.ColorRepresentation; map?: THREE.Texture | null; normalMap?: THREE.Texture | null; normalScale?: number;
  side?: THREE.Side; emissive?: THREE.ColorRepresentation | null; emissiveIntensity?: number; vertexColors?: boolean; alphaTest?: number;
}): THREE.MeshLambertMaterial;
export function cloneMaterial<T extends THREE.Material>(m: T): T;
export function edgeColorFor(printColor: string, core?: string): string;
export function setPrintScale(k?: number): void;

export interface PrintApi { fill(color: string): void; [k: string]: unknown }
export function makeCard(pts: [number, number][], opts?: {
  paint?: ((P: any) => void) | null; paper: PaperTextures; thickness?: number; edgeWidth?: number; edgeColor?: string; ink?: string;
  contact?: { amount: number; height: number; color?: string } | null; pxPerUnit?: number; seed?: number; back?: string | false | ((P: any) => void);
  rimLight?: [number, number]; folds?: string[]; effects?: number; geomPts?: [number, number][] | null; materials?: THREE.Material[] | null; holes?: [number, number][][] | null;
}): THREE.Mesh;
export class FlapSpring { constructor(opts?: { p?: number; size?: number; jitter?: number }); p: number; reset(p?: number): this; set(target: number): void; step(dt: number): number }
export function hinge(child: THREE.Object3D, opts?: { at?: THREE.Vector3; yaw?: number; open?: number; size?: number; flat?: number; rest?: number; delay?: number; spring?: unknown }): any;
export function cardClips(root: THREE.Object3D, opts?: { tol?: number; grid?: number }): { a: string; b: string; kind: string; depth: number }[];

export function enableSoftShadows(light: THREE.DirectionalLight, opts?: { softness?: number; maxPenumbra?: number; minPenumbra?: number; sheet?: number; blockerSamples?: number; filterSamples?: number }): boolean;
export interface PaperLightRig { key: THREE.DirectionalLight; fill: THREE.DirectionalLight; sky: THREE.HemisphereLight }
export function paperLights(scene: THREE.Scene, opts?: {
  key?: string; keyIntensity?: number; keyDir?: [number, number, number]; fill?: string; fillIntensity?: number; fillDir?: [number, number, number];
  sky?: string; ground?: string; skyIntensity?: number; target?: THREE.Vector3; shadowExtent?: number; mapSize?: number; distance?: number;
}): PaperLightRig;
export function fitShadow(lights: PaperLightRig, center: THREE.Vector3): void;

export interface LensOptions {
  focusBand: number; ramp: number; maxBlur: number; nearGain: number; farGain: number; depthWeight: number; taps: number; highlightBoost: number;
  /** Game addition: the share of the frame's size the blur pass is drawn at (default 1). */
  dofScale?: number;
  falloff: number; falloffTint: number; edgeLine: number; edgeLineColor: string; edgeLinePx: number;
  ao: number; aoRadius: number; aoBias: number; aoTint: string;
  exposure: number; tint: [number, number, number]; saturation: number; contrast: number; greenDesat: number; shadowTint: string; shadowLift: number;
  haze: string; hazeStart: number; hazeEnd: number; hazeAmount: number;
  vignette: number; vignetteColor: string; grain: number; grainSize: number; chroma: number; sharpen: number;
}
export const LENS_DEFAULTS: LensOptions;
export class PaperPost {
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, opts?: Partial<LensOptions>);
  o: LensOptions;
  /** The depth-of-field pass: swapping it for a plain copy turns the blur off. */
  dof: THREE.ShaderMaterial;
  focus: THREE.Vector3;
  /** The target the scene is drawn into (linear colour, 4x multisampled). */
  readonly rtScene: THREE.WebGLRenderTarget;
  /** The target the depth-of-field pass is drawn into (the grade pass reads it). */
  readonly rtDof: THREE.WebGLRenderTarget;
  view: number;
  bandScale?: number;
  magnify?: number;
  /** An optional pass drawn before the scene (the paper sky and far range); the scene then draws over it on a cleared depth. */
  backdrop: { active: boolean; render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void } | null;
  /** An optional pass drawn over the finished frame, given the scene's depth texture (the peak tags). */
  overlay: { active: boolean; render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, depth: THREE.DepthTexture): void } | null;
  apply(): void;
  setSize(w: number, h: number): void;
  /** Draw at this share (1 = full) of the canvas' pixel ratio, into a smaller set of targets, the canvas keeping its size. */
  setRenderScale(scale: number): void;
  readonly renderScale: number;
  /** The blur's tap count at a render scale (a new count is a new program). */
  tapsFor(scale: number): number;
  /** The grade pass (the last full-screen pass: haze, edge line, contact occlusion, tone, grain). */
  readonly grade: THREE.ShaderMaterial;
  /** The graded frame of a lower render scale is drawn onto the canvas through this pass. */
  readonly blit: THREE.ShaderMaterial;
  render(time?: number): void;
  dispose(): void;
}

// Structure-type constructors used by the landmark kits (apps/game/src/paper/landmarks) and the street pieces (paper/props).
type Pt2 = [number, number];
type PaintFn = (P: any) => void;
export function crossCard(pts: Pt2[], opts?: Record<string, unknown>): THREE.Group;
export function boxFold(opts?: Record<string, unknown>): THREE.Group;
export function prismFold(footprint: Pt2[], opts?: {
  h?: number; roof?: 'flat' | 'pyramid' | 'none'; roofH?: number; paper?: PaperTextures; seed?: number; thickness?: number; edgeWidth?: number;
  paints?: { wall?: PaintFn | PaintFn[]; roof?: PaintFn | PaintFn[] }; holes?: Record<number, Pt2[][]>; rimLight?: [number, number];
  print?: { pxPerUnit?: number; effects?: number }; center?: boolean; /** The inner face of the walls: 'kraft' (default), 'mirror' (the print again, like a die-cut) or a paint function. */ back?: 'kraft' | 'mirror' | PaintFn | false;
}): THREE.Group;
export function layeredCard(layers: { pts: Pt2[]; paint?: PaintFn; z?: number }[], opts?: Record<string, unknown>): THREE.Group;
export function platform(opts?: Record<string, unknown>): THREE.Group;
export function extrudedLayerStack(shape2d: Pt2[] | THREE.Shape, opts?: Record<string, unknown>): THREE.Group;
export function fanCard(pts: Pt2[], opts?: Record<string, unknown>): THREE.Group;
