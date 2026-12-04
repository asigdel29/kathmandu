/**
 * Pointer gestures for the free camera, read from one canvas: left-drag and one finger pan, right-drag turns, the wheel
 * and a pinch zoom toward the pointer, two fingers rotate and tilt, a double click or double tap flies to a point.
 * The class only gathers what happened since the last frame (`drain()`); the camera director turns it into motion.
 */

import { latency } from '../perf/latency.ts';

export interface Ndc { x: number; y: number }
export interface ZoomEvent { factor: number; at: Ndc }

export interface Gestures {
  /** A one-pointer pan began at this point. */
  dragStart?: Ndc;
  /** The pan pointer is at this point now (while dragging). */
  dragAt?: Ndc;
  /** The pan ended (the pointer was lifted, not cancelled by a second finger). */
  dragEnd?: boolean;
  /** Heading change, degrees clockwise (right-drag, a two-finger twist). */
  turnDeg: number;
  /** Tilt change, degrees more downward (a two-finger vertical drag). */
  tiltDeg: number;
  zoom: ZoomEvent[];
  /** A double click or double tap here. */
  dbl?: Ndc;
}

const TURN_DEG_PER_PX = 0.25;
const TILT_DEG_PER_PX = 0.2;
const WHEEL_ZOOM_PER_PX = 0.0015;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 28;
const TAP_MOVE_PX = 10;

const empty = (): Gestures => ({ turnDeg: 0, tiltDeg: 0, zoom: [] });

export class ExploreInput {
  private g: Gestures = empty();
  private pointers = new Map<number, { x: number; y: number }>();
  private mode: 'none' | 'pan' | 'turn' | 'pinch' = 'none';
  private turnLast = 0;
  private pinch = { dist: 0, angle: 0, midY: 0 };
  private lastTap = { t: 0, x: 0, y: 0 };
  private down = { x: 0, y: 0, t: 0, moved: false };
  /** While false the gestures are ignored (a menu is open, or Walk has the mouse). */
  enabled = true;

  /** The canvas box, read when it changes and never inside a handler (a layout read there waits for the page's layout). */
  private box = { left: 0, top: 0, width: 1, height: 1 };
  /** The browser reports the pointer as it moves (before the frame's own pointermove): a drag lands that much sooner. */
  private readonly raw = typeof window !== 'undefined' && 'onpointerrawupdate' in window;

  constructor(private canvas: HTMLElement) {
    canvas.style.touchAction = 'none';
    this.measureBox();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.measureBox()).observe(canvas);
    if (typeof addEventListener !== 'undefined') addEventListener('resize', () => this.measureBox());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e, false));
    if (this.raw) canvas.addEventListener('pointerrawupdate', (e) => this.onMove(e as PointerEvent, true));
    canvas.addEventListener('pointerup', (e) => this.onUp(e, true));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e, false));
    // not passive: a pinch on a trackpad arrives as a ctrl+wheel, which would zoom the page as well; the handler only writes state
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('dblclick', (e) => { if (this.enabled) this.g.dbl = this.ndc(e.clientX, e.clientY); });
  }

  private measureBox(): void {
    const r = this.canvas.getBoundingClientRect();
    this.box.left = r.left; this.box.top = r.top; this.box.width = r.width || 1; this.box.height = r.height || 1;
  }

  ndc(clientX: number, clientY: number): Ndc {
    const r = this.box;
    return { x: ((clientX - r.left) / r.width) * 2 - 1, y: -(((clientY - r.top) / r.height) * 2 - 1) };
  }

  /** What happened since the last call. */
  drain(): Gestures {
    const out = this.g;
    this.g = empty();
    return out;
  }

  /** Abandon a drag in progress (the mode changed, a menu opened). */
  cancel(): void { this.pointers.clear(); if (this.mode === 'pan') this.g.dragEnd = true; this.mode = 'none'; }

  private onDown(e: PointerEvent): void {
    if (!this.enabled) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'mouse') {
      if (e.button === 0) { this.mode = 'pan'; this.g.dragStart = this.g.dragAt = this.ndc(e.clientX, e.clientY); }
      else if (e.button === 2) { this.mode = 'turn'; this.turnLast = e.clientX; }
      return;
    }
    if (this.pointers.size === 1) {
      this.mode = 'pan'; this.down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      this.g.dragStart = this.g.dragAt = this.ndc(e.clientX, e.clientY);
    } else if (this.pointers.size === 2) {
      if (this.mode === 'pan') this.g.dragEnd = true;
      this.mode = 'pinch';
      this.pinch = this.measure();
    }
  }

  private measure(): { dist: number; angle: number; midY: number } {
    const [a, b] = [...this.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { dist: Math.hypot(b.x - a.x, b.y - a.y) || 1, angle: Math.atan2(b.y - a.y, b.x - a.x), midY: (a.y + b.y) / 2 };
  }

  /** `raw`: from pointerrawupdate. A pan or a turn needs only where the pointer is now, so it takes it from either event (the first to arrive); a pinch sums its steps, so it takes pointermove only. */
  private onMove(e: PointerEvent, raw: boolean): void {
    const p = this.pointers.get(e.pointerId);
    if (!p || !this.enabled) return;
    const t0 = performance.now();
    if (this.raw && (raw ? this.mode === 'pinch' : this.mode !== 'pinch')) return;
    p.x = e.clientX; p.y = e.clientY;
    this.move(e);
    latency.input('drag', e.timeStamp, t0);
  }

  private move(e: PointerEvent): void {
    if (this.mode === 'pan') {
      if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > TAP_MOVE_PX) this.down.moved = true;
      this.g.dragAt = this.ndc(e.clientX, e.clientY);
    } else if (this.mode === 'turn') {
      this.g.turnDeg += (e.clientX - this.turnLast) * TURN_DEG_PER_PX;
      this.turnLast = e.clientX;
    } else if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const m = this.measure();
      const [a, b] = [...this.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      this.g.zoom.push({ factor: this.pinch.dist / m.dist, at: this.ndc((a.x + b.x) / 2, (a.y + b.y) / 2) });
      // a clockwise twist of the fingers turns the map clockwise, so the camera's heading goes the other way
      let da = m.angle - this.pinch.angle;
      if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
      this.g.turnDeg -= (da * 180) / Math.PI;
      this.g.tiltDeg += (m.midY - this.pinch.midY) * TILT_DEG_PER_PX;
      this.pinch = m;
    }
  }

  private onUp(e: PointerEvent, ended: boolean): void {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.mode === 'pan') {
      this.g.dragEnd = true;
      if (e.pointerType !== 'mouse' && ended && !this.down.moved) {
        const now = performance.now();
        if (now - this.lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < DOUBLE_TAP_PX) {
          this.g.dbl = this.ndc(e.clientX, e.clientY); this.lastTap.t = 0;
        } else this.lastTap = { t: now, x: e.clientX, y: e.clientY };
      }
      this.mode = 'none';
    } else if (this.mode === 'pinch') {
      this.mode = 'none'; // the finger left behind does not start a pan
      this.pointers.clear();
    } else this.mode = 'none';
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (!this.enabled) return;
    const t0 = performance.now();
    const px = Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode === 1 ? 16 : 1)));
    this.g.zoom.push({ factor: Math.exp(px * WHEEL_ZOOM_PER_PX), at: this.ndc(e.clientX, e.clientY) });
    latency.input('wheel', e.timeStamp, t0);
  }
}
