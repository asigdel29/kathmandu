/**
 * Named peaks as paper tags on thin sticks (docs/paper-spec.md, SKY and RANGE): a card with the English name, the
 * Devanagari name and the height, on a stick planted in the summit. They are one draw call in the world's own pass, but
 * sized and projected here: a tag keeps the same size on the screen whatever its distance, and one beyond the world
 * camera's far plane is drawn at the plane in the same direction, so it still shows over the sky and the range and is
 * still hidden by anything of the world in front of it (the depth is the world's).
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M } from '@ktm/geo';
import { rangeExaggeration } from './skyMoods.ts';

export interface Peak { id: string; en: string; ne: string; ele: number; x: number; z: number; kind: 'rim' | 'himal'; /** the height (m a.s.l.) of the range's smooth surface at the summit, once the range is loaded: the stick stands on it */ surface?: number }
export interface PeaksFile { version: 1; peaks: Peak[] }

/** Tags the screen holds at once. */
export const MAX_TAGS = 20;
/** The card and the stick, in pixels of a 1080-high frame. */
export const CARD_W = 168, CARD_H = 62, STICK_H = 44, STICK_W = 3;

/** The summit as the range draws it: the top of the smooth surface under the stick (the named elevation until the range is in), stood up like the rest of the far range, m above the datum. */
export function summitY(p: Peak): number {
  return ((p.surface ?? p.ele) - BASE_ELEVATION_M) * rangeExaggeration(Math.hypot(p.x, p.z));
}

export interface Candidate { id: string; /** screen centre of the card, px */ x: number; y: number; w: number; h: number; /** higher wins */ priority: number }

/** Which candidates to show: highest priority first, none that overlaps one already chosen, at most `max`. */
export function chooseTags(candidates: readonly Candidate[], max = MAX_TAGS, pad = 6): string[] {
  const chosen: Candidate[] = [];
  for (const c of [...candidates].sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1))) {
    if (chosen.length >= max) break;
    const clash = chosen.some((o) => Math.abs(o.x - c.x) < (o.w + c.w) / 2 + pad && Math.abs(o.y - c.y) < (o.h + c.h) / 2 + pad);
    if (!clash) chosen.push(c);
  }
  return chosen.map((c) => c.id);
}

/** Where the interface sits over the frame (CSS px): a tag under the place tag, the mode bar or the clock would only be hidden by them. */
export function reservedRects(viewportW: number): { x: number; y: number; w: number; h: number }[] {
  return [
    { x: 0, y: 0, w: 340, h: 140 },
    { x: viewportW - 390, y: 0, w: 390, h: 150 },
    { x: viewportW / 2 - 90, y: 0, w: 180, h: 56 },
  ];
}
const overlaps = (c: Candidate, r: { x: number; y: number; w: number; h: number }) => c.x + c.w / 2 > r.x && c.x - c.w / 2 < r.x + r.w && c.y + c.h / 2 > r.y && c.y - c.h / 2 < r.y + r.h;

/** When the tags show: Explore at a low tilt, Walk only when the camera looks at the skyline. */
export function tagsVisible(mode: 'explore' | 'walk', tiltDeg: number): boolean {
  return mode === 'explore' ? tiltDeg <= 40 : tiltDeg <= 16;
}

/** "7,227 m". */
export const heightLabel = (m: number) => `${Math.round(m).toLocaleString('en-US')} m`;

// ---- the tag atlas ---------------------------------------------------------------------------------------------

const CELL_W = 256, CELL_H = 96, COLS = 4;
const INK = '#2E2520', CUT = '#3B2A1F', PLASTER = '#EFE3C9', BRICK = '#8E3F2D', TIMBER = '#5A3A28';
const LATIN = "Georgia, 'Times New Roman', serif";
const DEVA = "'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Devanagari Sangam MN', 'Nirmala UI', 'Mukta', 'Lohit Devanagari', sans-serif";

/** Draw one tag card into a cell of a 2D context. */
export function paintTag(g: CanvasRenderingContext2D, ox: number, oy: number, p: Peak): void {
  const pad = 6, w = CELL_W - pad * 2, h = CELL_H - pad * 2;
  // the paper's own shadow, a card behind, then the face with its cut edge and a pale lip on the lit sides
  g.fillStyle = 'rgba(70,45,20,0.28)'; g.fillRect(ox + pad + 3, oy + pad + 4, w, h);
  g.fillStyle = CUT; g.fillRect(ox + pad - 1.5, oy + pad - 1.5, w + 3, h + 3);
  g.fillStyle = PLASTER; g.fillRect(ox + pad, oy + pad, w, h);
  g.fillStyle = 'rgba(255,250,235,0.9)'; g.fillRect(ox + pad, oy + pad, w, 2); g.fillRect(ox + pad, oy + pad, 2, h);
  g.fillStyle = BRICK; g.fillRect(ox + pad, oy + pad + h - 5, w, 5); // a printed band along the foot
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = INK; g.font = `bold 26px ${LATIN}`; g.fillText(p.en, ox + CELL_W / 2, oy + 36, w - 14);
  g.font = `22px ${DEVA}`; g.fillText(p.ne, ox + CELL_W / 2, oy + 61, w - 14);
  g.fillStyle = BRICK; g.font = `16px ${LATIN}`; g.fillText(heightLabel(p.ele), ox + CELL_W / 2, oy + 78 - 3, w - 14);
}

/** The atlas for a set of peaks, and the cell each one has. */
export function paintAtlas(peaks: readonly Peak[], make: (w: number, h: number) => HTMLCanvasElement | OffscreenCanvas): { canvas: HTMLCanvasElement | OffscreenCanvas; rows: number } {
  const rows = Math.max(1, Math.ceil((peaks.length + 1) / COLS));
  const canvas = make(CELL_W * COLS, CELL_H * rows);
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, canvas.width, canvas.height);
  peaks.forEach((p, i) => paintTag(g, (i % COLS) * CELL_W, Math.floor(i / COLS) * CELL_H, p));
  // the last cell is the stick: plain timber card
  const s = peaks.length;
  g.fillStyle = TIMBER; g.fillRect((s % COLS) * CELL_W, Math.floor(s / COLS) * CELL_H, CELL_W, CELL_H);
  return { canvas, rows };
}

const VERT = /* glsl */`
attribute vec3 aAnchor; attribute vec2 aCorner; attribute vec2 aUv; attribute float aShow;
uniform float uPxK; uniform float uScale; uniform float uFar;
varying vec2 vUv; varying float vDepth;
void main() {
  vec3 mv = ( viewMatrix * vec4( aAnchor, 1.0 ) ).xyz;
  float d = max( -mv.z, 1.0 );
  float s = d > uFar * 0.98 ? uFar * 0.98 / d : 1.0;   // past the far plane: the same direction, at the plane
  vec3 p = mv * s;
  p.xy += aCorner * uScale * uPxK * max( -p.z, 1.0 );
  vUv = aUv;
  vec4 clip = projectionMatrix * vec4( p, 1.0 );
  vDepth = ( clip.z / clip.w ) * 0.5 + 0.5;   // the depth this tag would have in the world's own buffer
  gl_Position = aShow < 0.5 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : clip;
}
`;
const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uAtlas; uniform sampler2D tDepth; uniform vec2 uRes; uniform vec3 uLight;
varying vec2 vUv; varying float vDepth;
void main() {
  vec4 t = texture2D( uAtlas, vUv );
  if ( t.a < 0.5 ) discard;
  // the world's depth: anything of the world nearer than the tag hides it (a roof over the skyline, a hill in front)
  float scene = texture2D( tDepth, gl_FragCoord.xy / uRes ).r;
  if ( scene < vDepth - 0.00002 ) discard;
  gl_FragColor = vec4( t.rgb * uLight, 1.0 );
}
`;

/**
 * The tag mesh: one draw call for every tag, drawn over the finished frame (after the grade, so the haze that veils the
 * far world never veils a tag) and tested against the world's depth per pixel.
 */
export class PeakTags {
  readonly scene = new THREE.Scene();
  readonly mesh: THREE.Mesh;
  private peaks: Peak[] = [];
  private show!: THREE.BufferAttribute;
  private readonly mat: THREE.ShaderMaterial;
  private shown = new Set<string>();
  private readonly v = new THREE.Vector3();
  private readonly size = new THREE.Vector2();

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { uAtlas: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uPxK: { value: 0.0007 }, uScale: { value: 1 }, uFar: { value: 1000 }, uLight: { value: new THREE.Vector3(1, 1, 1) } },
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'peak-tags';
    this.scene.add(this.mesh);
  }

  get count(): number { return this.peaks.length; }
  get shownIds(): ReadonlySet<string> { return this.shown; }
  /** Drawn this frame (the kit's overlay hook reads it). */
  get active(): boolean { return this.mesh.visible && this.shown.size > 0; }

  /** Over the graded frame, given the world's depth texture. */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, depth: THREE.DepthTexture): void {
    this.mat.uniforms.tDepth!.value = depth;
    this.mat.uniforms.uRes!.value.copy(renderer.getDrawingBufferSize(this.size));
    renderer.render(this.scene, camera);
  }

  /** Build the tags (needs a DOM for the atlas); the system fonts do the lettering, no font file ships. */
  setPeaks(file: PeaksFile, make: (w: number, h: number) => HTMLCanvasElement | OffscreenCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })): void {
    this.peaks = [...file.peaks].sort((a, b) => b.ele - a.ele);
    const { canvas, rows } = paintAtlas(this.peaks, make);
    const tex = new THREE.CanvasTexture(canvas as HTMLCanvasElement);
    tex.colorSpace = THREE.NoColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    this.mat.uniforms.uAtlas!.value = tex;
    const n = this.peaks.length, anchor = new Float32Array(n * 8 * 3), corner = new Float32Array(n * 8 * 2), uv = new Float32Array(n * 8 * 2), show = new Float32Array(n * 8);
    const idx: number[] = [];
    const stickCell = n; // the atlas' last cell
    const cell = (c: number) => ({ u0: ((c % COLS) * CELL_W) / (CELL_W * COLS), v1: 1 - (Math.floor(c / COLS) * CELL_H) / (CELL_H * rows), du: CELL_W / (CELL_W * COLS), dv: CELL_H / (CELL_H * rows) });
    this.peaks.forEach((p, i) => {
      const y = summitY(p);
      const quad = (q: number, x0: number, y0: number, x1: number, y1: number, c: number, inset: number) => {
        const k = i * 8 + q * 4, { u0, v1, du, dv } = cell(c), uI = du * inset, vI = dv * inset;
        const xs = [x0, x1, x1, x0], ys = [y0, y0, y1, y1], us = [u0 + uI, u0 + du - uI, u0 + du - uI, u0 + uI], vs = [v1 - dv + vI, v1 - dv + vI, v1 - vI, v1 - vI];
        for (let m = 0; m < 4; m++) {
          anchor.set([p.x, y, p.z], (k + m) * 3); corner.set([xs[m]!, ys[m]!], (k + m) * 2); uv.set([us[m]!, vs[m]!], (k + m) * 2); show[k + m] = 0;
        }
        idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      };
      quad(0, -STICK_W / 2, -10, STICK_W / 2, STICK_H, stickCell, 0.2); // the stick, planted a little into the summit
      quad(1, -CARD_W / 2, STICK_H, CARD_W / 2, STICK_H + CARD_H, i, 0);
    });
    const g = this.mesh.geometry;
    g.setAttribute('aAnchor', new THREE.BufferAttribute(anchor, 3)); g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    this.show = new THREE.BufferAttribute(show, 1); this.show.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aShow', this.show);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 8 * 3), 3));
    g.setIndex(idx);
  }

  /** The mood's light on the cards (1 by day). */
  setLight(amb: readonly number[], key: readonly number[]): void {
    this.mat.uniforms.uLight!.value.set(Math.min(1, amb[0]! + key[0]! * 0.7), Math.min(1, amb[1]! + key[1]! * 0.7), Math.min(1, amb[2]! + key[2]! * 0.7));
  }

  /** Once per frame: which tags show for this view (none when the view should not have them). */
  update(camera: THREE.PerspectiveCamera, viewportW: number, viewportH: number, on: boolean): void {
    this.mesh.visible = on && this.peaks.length > 0;
    if (!this.mesh.visible) { this.shown.clear(); return; }
    const scale = viewportH / 1080, u = this.mat.uniforms;
    u.uPxK!.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / viewportH * 1; u.uScale!.value = scale; u.uFar!.value = camera.far;
    camera.updateMatrixWorld();
    const cands: Candidate[] = [];
    for (const p of this.peaks) {
      // view space first: a peak past the far plane has an NDC depth above 1 but is in front of the camera all the same
      this.v.set(p.x, summitY(p), p.z).applyMatrix4(camera.matrixWorldInverse);
      if (this.v.z > -1) continue; // behind the camera
      const nx = (this.v.x * camera.projectionMatrix.elements[0]!) / -this.v.z, ny = (this.v.y * camera.projectionMatrix.elements[5]!) / -this.v.z;
      const sx = (nx * 0.5 + 0.5) * viewportW, sy = (1 - (ny * 0.5 + 0.5)) * viewportH;
      const cy = sy - (STICK_H + CARD_H / 2) * scale;
      if (sx < -CARD_W * scale || sx > viewportW + CARD_W * scale || cy < -CARD_H * scale || cy > viewportH + CARD_H * scale) continue;
      cands.push({ id: p.id, x: sx, y: cy, w: CARD_W * scale, h: CARD_H * scale, priority: p.kind === 'himal' ? 1000 + p.ele : p.ele });
    }
    const free = reservedRects(viewportW);
    const want = new Set(chooseTags(cands.filter((c) => !free.some((r) => overlaps(c, r)))));
    const a = this.show.array as Float32Array;
    this.peaks.forEach((p, i) => { const s = want.has(p.id) ? 1 : 0; for (let m = 0; m < 8; m++) a[i * 8 + m] = s; });
    this.show.needsUpdate = true;
    this.shown = want;
  }

  dispose(): void {
    this.mesh.geometry.dispose(); this.mat.dispose(); (this.mat.uniforms.uAtlas!.value as THREE.Texture | null)?.dispose();
  }
}
