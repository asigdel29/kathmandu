/**
 * Road names on the HUD: the names of trunk, primary and secondary roads set in type along the road where it runs
 * across the screen, never printed on the page. Text on the page would be seen edge-on or tiny; on the HUD it stays
 * upright and the size of the interface's own type. At most a handful at a time, the longest runs first, none stacked.
 * Each tile brings its road pieces in `labels.json`; the screen path of every road near the lens is worked out each
 * frame (a few hundred projections) and a pooled handful of elements is moved with `transform` only.
 */
import * as THREE from 'three';
import { BASE_ELEVATION_M, heightAt, tileOrigin, type TileId } from '@ktm/geo';
import type { RoadLabel } from '@ktm/schema';
import { placeAlong, type Along, type ScreenPt, type View } from '../paper/signage/behaviour.ts';

export interface RoadNameTile { id: TileId; height: Float32Array; labels?: { roads: RoadLabel[] } }

interface Road { id: string; cls: RoadLabel['cls']; text: string; /** Measured when the road is first in reach (a tile arrives with all its names, few are in reach). */ textPx?: number; world: THREE.Vector3[]; cx: number; cz: number; radius: number }
interface Slot { el: HTMLDivElement; x: number; y: number; a: number; shown: boolean; text: string }

/** At most this many names at once; roads whose centre is further than this (m) from the focus plus their own half length are skipped. */
export const MAX_NAMES = 7;
const REACH_M = 260;
/** Two names closer than this on the screen (px) are one too many. */
const MIN_APART_PX = 120;
const FONT_PX = 13;

export function roadText(r: Pick<RoadLabel, 'name' | 'nameNe'>, both: boolean): string {
  if (both && r.name && r.nameNe) return `${r.nameNe} \u00B7 ${r.name}`;
  return r.name ?? r.nameNe ?? '';
}

export class RoadNames {
  private el: HTMLDivElement;
  private slots: Slot[] = [];
  private roads = new Map<TileId, Road[]>();
  private measure: CanvasRenderingContext2D;
  private vp = new THREE.Matrix4();
  private v4 = new THREE.Vector4();
  private lastKey = '';
  /** CPU milliseconds the last few updates took (the capture hook reads it). */
  msAvg = 0;
  visible = true;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div'); this.el.id = 'road-names'; this.el.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.el);
    this.measure = document.createElement('canvas').getContext('2d')!;
    this.measure.font = `700 ${FONT_PX}px Georgia, 'Times New Roman', serif`;
  }

  addTile(tile: RoadNameTile): void {
    const list = tile.labels?.roads; if (!list?.length || this.roads.has(tile.id)) return;
    const o = tileOrigin(tile.id), out: Road[] = [];
    for (const r of list) {
      const text = roadText(r, true);
      const world = r.pts.map(([x, z]) => new THREE.Vector3(o.x + x, heightAt(tile.height, x, z) - BASE_ELEVATION_M + 0.3, o.z + z));
      let cx = 0, cz = 0; for (const p of world) { cx += p.x / world.length; cz += p.z / world.length; }
      let radius = 0; for (const p of world) radius = Math.max(radius, Math.hypot(p.x - cx, p.z - cz));
      out.push({ id: r.id, cls: r.cls, text, world, cx, cz, radius });
    }
    this.roads.set(tile.id, out);
    this.lastKey = '';
  }

  removeTile(id: TileId): void { this.roads.delete(id); this.lastKey = ''; }

  private width(text: string): number { return this.measure.measureText(text).width + 22; }

  private slot(i: number): Slot {
    let s = this.slots[i];
    if (!s) {
      const el = document.createElement('div'); el.className = 'road-name'; el.hidden = true;
      this.el.appendChild(el);
      s = { el, x: NaN, y: NaN, a: NaN, shown: false, text: '' };
      this.slots[i] = s;
    }
    return s;
  }

  /** Re-place the names for this frame's camera. `focus` is what the lens looks at. */
  update(camera: THREE.PerspectiveCamera, focus: THREE.Vector3, w: number, h: number): void {
    const t0 = performance.now();
    const e = camera.matrixWorld.elements;
    const key = `${w}|${h}|${e[12]!.toFixed(2)}|${e[13]!.toFixed(2)}|${e[14]!.toFixed(2)}|${e[0]!.toFixed(3)}|${e[2]!.toFixed(3)}|${e[6]!.toFixed(3)}|${this.visible}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    if (!this.visible) { for (const s of this.slots) this.hide(s); return; }
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const view: View = { w, h, margin: 28 };
    const found: { road: Road; at: Along }[] = [];
    for (const list of this.roads.values()) for (const r of list) {
      if (Math.hypot(r.cx - focus.x, r.cz - focus.z) > REACH_M + r.radius) continue;
      const pts: ScreenPt[] = r.world.map((p) => {
        this.v4.set(p.x, p.y, p.z, 1).applyMatrix4(this.vp);
        if (this.v4.w <= 0.1) return { x: 0, y: 0, ok: false };
        return { x: (this.v4.x / this.v4.w * 0.5 + 0.5) * w, y: (1 - (this.v4.y / this.v4.w * 0.5 + 0.5)) * h, ok: true };
      });
      const at = placeAlong(pts, r.textPx ??= this.width(r.text), view);
      if (at) found.push({ road: r, at });
    }
    found.sort((a, b) => b.at.run - a.at.run);
    const chosen: { road: Road; at: Along }[] = [];
    for (const f of found) {
      if (chosen.length >= MAX_NAMES) break;
      if (chosen.some((c) => c.road.text === f.road.text || Math.hypot(c.at.x - f.at.x, c.at.y - f.at.y) < MIN_APART_PX)) continue;
      chosen.push(f);
    }
    for (let i = 0; i < Math.max(this.slots.length, chosen.length); i++) {
      const c = chosen[i];
      if (!c) { const s = this.slots[i]; if (s) this.hide(s); continue; }
      const s = this.slot(i);
      if (s.text !== c.road.text) { s.el.replaceChildren(...this.spans(c.road)); s.text = c.road.text; }
      const x = Math.round(c.at.x * 2) / 2, y = Math.round(c.at.y * 2) / 2, a = Math.round(c.at.angle * 10) / 10;
      if (x !== s.x || y !== s.y || a !== s.a) { s.el.style.transform = `translate(${x}px, ${y}px) rotate(${a}deg) translate(-50%, -50%)`; s.x = x; s.y = y; s.a = a; }
      if (!s.shown) { s.el.hidden = false; s.shown = true; }
    }
    this.msAvg += (performance.now() - t0 - this.msAvg) * 0.1;
  }

  private spans(r: Road): HTMLElement[] {
    const [dev, lat] = r.text.split(' \u00B7 ');
    const mk = (cls: string, t: string): HTMLSpanElement => { const s = document.createElement('span'); s.className = cls; s.textContent = t; return s; };
    return lat === undefined ? [mk(/[\u0900-\u097F]/.test(r.text) ? 'rn-dev' : 'rn-lat', r.text)] : [mk('rn-dev', dev!), mk('rn-lat', lat)];
  }

  private hide(s: Slot): void { if (s.shown) { s.el.hidden = true; s.shown = false; } }

  /** What is on screen now (the capture hook and the tests read it). */
  shown(): { text: string; x: number; y: number; angle: number }[] { return this.slots.filter((s) => s.shown).map((s) => ({ text: s.text, x: s.x, y: s.y, angle: s.a })); }
  get roadCount(): number { let n = 0; for (const l of this.roads.values()) n += l.length; return n; }
}
