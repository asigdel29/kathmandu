import { t } from '../ui/strings.late.ts';
import { lonLatToLocal, TILE_SIZE_M, tileBounds, tileOrigin, type TileId } from '@ktm/geo';
import type { Manifest } from '@ktm/schema';
import type { NavGraph } from '../traffic/NavGraph.ts';
import { cardSheet, cutPiece, fibreFringe, palette, pathOf, type Tone } from '../ui/mapPaper.ts';
import { tornRect } from '../ui/paperEdge.ts';
import { landmarkName } from '../ui/places.ts';
import { Card, h } from '../ui/Cards.ts';
import { edgeStyle, outerWidth, type EdgeStyle } from './edgeStyle.ts';
import { drawDiamond, drawMarker, drawPlayer, drawRoute } from './Minimap.ts';
import { mapToWorld, panView, worldToMap, zoomViewAt, type MapView, type XZ } from './projection.ts';

export interface HeroInfo { slug: string; name: string; lat: number; lon: number }
export interface MapScreenState { x: number; z: number; headingDeg: number; graph: NavGraph; markers: Iterable<XZ>; waypoint?: XZ; /** The route still ahead, world metres. */ route?: readonly XZ[]; tone?: Tone }
interface Landmark { name: string; x: number; z: number }
/** What the map prints beside a landmark: Latin name and, where known, the Devanagari. */
interface Label { latin: string; dev?: string; x: number; z: number }

/** Default and limit scales, CSS pixels per metre. */
export const MAP_DEFAULT_PX_PER_M = 0.12;
export const MAP_MIN_PX_PER_M = 0.01;
export const MAP_MAX_PX_PER_M = 4;
/** A press that moves less than this (CSS px) is a click, not a drag. */
const CLICK_SLOP_PX = 4;
/** Clicking this close (CSS px) to the waypoint removes it. */
const WAYPOINT_HIT_PX = 12;
/** The card margin around the printed area, CSS px. */
const MARGIN_PX = 36;

/** Landmarks listed in the manifest, placed at their catalog lon/lat, else at the centre of their tile. */
export function resolveLandmarks(manifest: Manifest, heroes: readonly HeroInfo[]): Landmark[] {
  const bySlug = new Map(heroes.map((h) => [h.slug, h]));
  return Object.entries(manifest.heroes).map(([slug, m]) => {
    const h = bySlug.get(slug);
    if (h) { const p = lonLatToLocal(h.lon, h.lat); return { name: h.name, x: p.x, z: p.z }; }
    const o = tileOrigin(m.tile);
    return { name: slug, x: o.x + TILE_SIZE_M / 2, z: o.z + TILE_SIZE_M / 2 };
  });
}

/** The same landmarks as printed labels: the short two-script name where the table has one, else the catalog name. */
export function resolveLabels(manifest: Manifest, heroes: readonly HeroInfo[]): Label[] {
  const places = resolveLandmarks(manifest, heroes);
  return Object.keys(manifest.heroes).map((slug, i) => {
    const p = places[i]!;
    const n = landmarkName(slug);
    return { latin: n?.latin ?? p.name, dev: n?.dev, x: p.x, z: p.z };
  });
}

/**
 * The full map: a sheet of card laid over the scene, with the map printed on it inside a torn edge: the manifest grid
 * (city tiles a little lighter than the hills), loaded nav edges in ink, landmarks in two scripts, mission markers, the
 * waypoint and the player as cut-paper marks, an atlas neatline with tick marks in the margin and a tab for north.
 * Opening and closing are instant (the map key is a repeated action).
 */
export class MapScreen {
  readonly el: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private labels: Label[];
  private tiles: { id: TileId; content: boolean }[];
  private view: MapView = { cx: 0, cz: 0, pxPerM: MAP_DEFAULT_PX_PER_M, width: 1, height: 1 };
  private dpr = 1;
  private open_ = false;
  private drag?: { id: number; x: number; y: number; moved: number };
  private waypoint?: XZ;
  private batches = new Map<EdgeStyle, number[]>();
  private under?: { canvas: HTMLCanvasElement; tone: Tone; print: Path2D; w: number; h: number };

  private pop?: Card;
  /** The map point the "Drive here" card was opened for (the waypoint itself is cleared when it is reached). */
  private popAt?: XZ;

  /**
   * `onDriveHere` is called with the map point when "Drive here" is pressed in the little card that opens beside a waypoint
   * just set (it scales from the clicked point, 0.95 to 1); the map closes first and the Drive picker starts from there.
   */
  constructor(parent: HTMLElement, manifest: Manifest, heroes: readonly HeroInfo[], private onWaypoint: (p: XZ | undefined) => void, private onDriveHere?: (p: XZ) => void) {
    this.labels = resolveLabels(manifest, heroes);
    this.tiles = Object.entries(manifest.tiles).map(([id, t]) => ({ id: id as TileId, content: t.kind === 'content' }));
    this.el = document.createElement('div');
    this.el.id = 'map-screen';
    this.canvas = document.createElement('canvas');
    const help = document.createElement('div');
    help.className = 'map-help tag';
    help.textContent = matchMedia('(pointer: coarse)').matches ? 'drag to pan · pinch to zoom · tap to set waypoint' : 'drag to pan · wheel to zoom · click to set waypoint · M to close';
    const close = h('button', { class: 'btn map-close touch-only', type: 'button', 'data-tap-key': 'KeyM' }, h('span', { text: t('set.close') }));
    this.el.append(this.canvas, help, close);
    if (onDriveHere) {
      const go = h('button', { class: 'btn primary', type: 'button' }, h('span', { text: 'Drive here' }));
      go.addEventListener('click', () => { const w = this.popAt; if (w) { this.hidePop(); this.close(); this.onDriveHere?.(w); } });
      const hinge = h('div', { class: 'tag' }, go);
      this.pop = new Card(h('div', { class: 'map-pop' }, hinge), hinge, 'top');
      this.el.append(this.pop.outer);
    }
    parent.appendChild(this.el);
    this.ctx = this.canvas.getContext('2d')!;

    const c = this.canvas;
    // two fingers zoom about the point between them; the finger left after a pinch neither pans nor sets a waypoint
    const fingers = new Map<number, { x: number; y: number }>();
    const spread = (): number => { const [a, b] = [...fingers.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
    const lift = (e: PointerEvent): void => { fingers.delete(e.pointerId); };
    c.addEventListener('pointerdown', (e) => {
      fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      c.setPointerCapture(e.pointerId);
      this.drag = fingers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 } : undefined;
    });
    c.addEventListener('pointermove', (e) => {
      if (fingers.size === 2 && fingers.has(e.pointerId)) {
        const before = spread();
        fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
        const [a, b] = [...fingers.values()];
        if (before > 0) this.view = zoomViewAt(this.view, (a!.x + b!.x) / 2 * this.dpr, (a!.y + b!.y) / 2 * this.dpr, spread() / before, MAP_MIN_PX_PER_M * this.dpr, MAP_MAX_PX_PER_M * this.dpr);
        return;
      }
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x; const dy = e.clientY - d.y;
      d.x = e.clientX; d.y = e.clientY; d.moved += Math.hypot(dx, dy);
      if (d.moved >= CLICK_SLOP_PX) this.view = panView(this.view, dx * this.dpr, dy * this.dpr);
    });
    c.addEventListener('pointerup', (e) => {
      lift(e);
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = undefined;
      if (d.moved < CLICK_SLOP_PX) this.click(e.offsetX * this.dpr, e.offsetY * this.dpr, e.clientX, e.clientY);
    });
    c.addEventListener('pointercancel', (e) => { lift(e); this.drag = undefined; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.view = zoomViewAt(this.view, e.offsetX * this.dpr, e.offsetY * this.dpr, Math.pow(1.0015, -e.deltaY), MAP_MIN_PX_PER_M * this.dpr, MAP_MAX_PX_PER_M * this.dpr);
    }, { passive: false });
    window.addEventListener('resize', () => { if (this.open_) this.resize(); });
  }

  get isOpen(): boolean { return this.open_; }

  /** Show the map centred on (x, z) at the default scale. */
  open(x: number, z: number): void {
    this.open_ = true;
    this.el.style.display = 'block';
    this.resize();
    this.view = { ...this.view, cx: x, cz: z, pxPerM: MAP_DEFAULT_PX_PER_M * this.dpr };
  }

  close(): void { this.open_ = false; this.el.style.display = 'none'; this.drag = undefined; this.hidePop(); }

  /** Returns true when the map is now open. */
  toggle(x: number, z: number): boolean { if (this.open_) this.close(); else this.open(x, z); return this.open_; }

  private resize(): void {
    this.dpr = Math.max(1, window.devicePixelRatio || 1);
    // the sheet is the canvas element (CSS: 90vw x 90vh); its backing store follows its laid-out size
    const w = Math.max(1, Math.round((this.canvas.clientWidth || window.innerWidth) * this.dpr)); const h = Math.max(1, Math.round((this.canvas.clientHeight || window.innerHeight) * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; this.under = undefined; }
    this.view = { ...this.view, width: w, height: h };
  }

  private click(px: number, py: number, clientX = 0, clientY = 0): void {
    const m = MARGIN_PX * this.dpr;
    if (px < m || py < m || px > this.view.width - m || py > this.view.height - m) return; // the card's margin is not map
    if (this.waypoint) {
      const p = worldToMap(this.view, this.waypoint.x, this.waypoint.z);
      if (Math.hypot(p.px - px, p.py - py) <= WAYPOINT_HIT_PX * this.dpr) { this.waypoint = undefined; this.onWaypoint(undefined); this.hidePop(); return; }
    }
    const w = mapToWorld(this.view, px, py);
    this.waypoint = w;
    this.onWaypoint(w);
    this.popAt = w;
    this.showPop(clientX, clientY);
  }

  /** The "Drive here" card opens beside the clicked point and scales from it (not from its centre). */
  private showPop(x: number, y: number): void {
    const pop = this.pop;
    if (!pop) return;
    const left = Math.min(Math.max(8, x + 12), window.innerWidth - 150), top = Math.min(Math.max(8, y + 12), window.innerHeight - 70);
    const o = pop.outer;
    o.style.left = `${left}px`; o.style.top = `${top}px`;
    o.style.transformOrigin = `${x - left}px ${y - top}px`;
    pop.set(true, 'pointer');
  }

  private hidePop(): void { this.pop?.set(false, 'pointer'); }

  /** The card and the torn edge of the print, rebuilt when the sheet is resized or the light changes. */
  private paper(tone: Tone) {
    const v = this.view;
    if (this.under && this.under.tone === tone && this.under.w === v.width && this.under.h === v.height) return this.under;
    const k = this.dpr; const pal = palette(tone);
    const canvas = document.createElement('canvas'); canvas.width = v.width; canvas.height = v.height;
    const g = canvas.getContext('2d')!;
    g.fillStyle = g.createPattern(cardSheet(pal.card, 3), 'repeat')!;
    g.fillRect(0, 0, v.width, v.height);
    const m = MARGIN_PX * k;
    const pts = tornRect(17, m, m, v.width - m, v.height - m, { amp: 0.006, fibre: 0.004, step: 3 * k });
    fibreFringe(g, pts, [v.width / 2, v.height / 2], pal, 6 * k, 9);
    this.under = { canvas, tone, print: pathOf(pts), w: v.width, h: v.height };
    return this.under;
  }

  draw(s: MapScreenState): void {
    if (!this.open_) return;
    this.waypoint = s.waypoint;
    const tone = s.tone ?? 'day'; const pal = palette(tone);
    const ctx = this.ctx; const v = this.view; const k = this.dpr;
    const under = this.paper(tone);
    ctx.drawImage(under.canvas, 0, 0);
    ctx.save();
    ctx.clip(under.print);
    // The printed ground: a tint multiplied over the card, so the fibre shows through the ink.
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = pal.print; ctx.fillRect(0, 0, v.width, v.height);
    ctx.globalCompositeOperation = 'source-over';

    // Manifest grid: hills (terrain tiles) a step darker, city tiles left light, faint cell outlines.
    const side = TILE_SIZE_M * v.pxPerM;
    for (const content of [false, true]) {
      ctx.beginPath();
      for (const t of this.tiles) {
        if (t.content !== content) continue;
        const b = tileBounds(t.id);
        const p = worldToMap(v, b.minX, b.minZ);
        if (p.px > v.width || p.py > v.height || p.px + side < 0 || p.py + side < 0) continue;
        ctx.rect(p.px, p.py, side, side);
      }
      if (!content) { ctx.globalAlpha = 0.65; ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = pal.ground; ctx.fill(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; } else { ctx.fillStyle = 'rgba(251,246,234,.32)'; ctx.fill(); }
      if (side > 12) { ctx.strokeStyle = `${pal.timber}1a`; ctx.lineWidth = Math.max(1, k * 0.8); ctx.stroke(); }
    }

    // Loaded nav edges, in ink, at the minimap's CSS widths for its scale (1/3 CSS px per metre), growing and shrinking with the zoom.
    const scale = (k / 2) * Math.min(3, Math.max(0.5, (v.pxPerM / k) * 3));
    for (const b of this.batches.values()) b.length = 0;
    for (const e of s.graph.edges()) {
      if (e.removed) continue;
      const a = s.graph.node(e.from); const b = s.graph.node(e.to);
      if (!a || !b) continue;
      const pa = worldToMap(v, a.x, a.z); const pb = worldToMap(v, b.x, b.z);
      if ((pa.px < 0 && pb.px < 0) || (pa.py < 0 && pb.py < 0) || (pa.px > v.width && pb.px > v.width) || (pa.py > v.height && pb.py > v.height)) continue;
      const st = edgeStyle(e.cls);
      let batch = this.batches.get(st);
      if (!batch) { batch = []; this.batches.set(st, batch); }
      batch.push(pa.px, pa.py, pb.px, pb.py);
    }
    ctx.lineCap = 'round';
    // Paths first so roads draw over them.
    const order = [...this.batches.keys()].sort((p, q) => (p.kind === q.kind ? outerWidth(p) - outerWidth(q) : p.kind === 'path' ? -1 : 1));
    for (const st of order) {
      const b = this.batches.get(st)!;
      if (b.length === 0) continue;
      ctx.beginPath();
      for (let i = 0; i < b.length; i += 4) { ctx.moveTo(b[i]!, b[i + 1]!); ctx.lineTo(b[i + 2]!, b[i + 3]!); }
      ctx.setLineDash(st.dash.map((d) => d * k));
      ctx.globalAlpha = st.kind === 'path' ? 0.85 : 0.92;
      if (st.casing) { ctx.strokeStyle = st.casing.color; ctx.lineWidth = Math.max(2 * k, st.casing.width * scale); ctx.stroke(); }
      ctx.strokeStyle = st.color; ctx.lineWidth = Math.max(k, st.width * scale);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);

    // Landmarks: a marigold cut disc with an inked name (and the Devanagari when zoomed in).
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const showDev = v.pxPerM / k > 0.25;
    for (const l of this.labels) {
      const p = worldToMap(v, l.x, l.z);
      if (p.px < -240 * k || p.py < -30 * k || p.px > v.width + 20 * k || p.py > v.height + 30 * k) continue;
      drawMarker(ctx, p.px, p.py, 5.5 * k, pal);
      ctx.font = `italic 600 ${13 * k}px Georgia, 'Times New Roman', serif`;
      ctx.lineWidth = 3.5 * k; ctx.strokeStyle = `${pal.lip}c0`; ctx.strokeText(l.latin, p.px + 10 * k, p.py);
      ctx.fillStyle = pal.ink; ctx.fillText(l.latin, p.px + 10 * k, p.py);
      if (showDev && l.dev) {
        ctx.font = `600 ${12 * k}px 'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Devanagari Sangam MN', 'Nirmala UI', sans-serif`;
        ctx.strokeText(l.dev, p.px + 10 * k, p.py + 15 * k); ctx.fillText(l.dev, p.px + 10 * k, p.py + 15 * k);
      }
    }

    // The route over the roads and under the marks, a little wider than a main road at this zoom.
    if (s.route) drawRoute(ctx, v, s.route, Math.max(3 * k, 5 * scale), pal);
    for (const m of s.markers) { const p = worldToMap(v, m.x, m.z); drawMarker(ctx, p.px, p.py, 6 * k, pal); }
    if (s.waypoint) { const p = worldToMap(v, s.waypoint.x, s.waypoint.z); drawDiamond(ctx, p.px, p.py, 8 * k, pal); }
    const me = worldToMap(v, s.x, s.z);
    drawPlayer(ctx, me.px, me.py, s.headingDeg, 11 * k, pal);
    ctx.restore();

    // The torn edge's own ink bleed, then the atlas neatline with tick marks and the north tab in the margin.
    ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = `${pal.timber}40`; ctx.lineWidth = 2.5 * k; ctx.stroke(under.print); ctx.restore();
    const n0 = 12 * k; const n1 = 18 * k;
    ctx.save();
    ctx.strokeStyle = `${pal.ink}cc`; ctx.lineWidth = 1.6 * k; ctx.strokeRect(n0, n0, v.width - 2 * n0, v.height - 2 * n0);
    ctx.strokeStyle = `${pal.ink}8c`; ctx.lineWidth = 0.8 * k; ctx.strokeRect(n1, n1, v.width - 2 * n1, v.height - 2 * n1);
    ctx.strokeStyle = `${pal.ink}80`; ctx.lineWidth = 1 * k; ctx.beginPath();
    for (let i = 1; i < 12; i++) {
      const x = n0 + ((v.width - 2 * n0) * i) / 12; const y = n0 + ((v.height - 2 * n0) * i) / 12;
      ctx.moveTo(x, n0); ctx.lineTo(x, n1); ctx.moveTo(x, v.height - n0); ctx.lineTo(x, v.height - n1);
      ctx.moveTo(n0, y); ctx.lineTo(n1, y); ctx.moveTo(v.width - n0, y); ctx.lineTo(v.width - n1, y);
    }
    ctx.stroke();
    // the plate's title, set small in the top margin, and the north tab
    ctx.fillStyle = `${pal.ink}d9`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `600 ${10.5 * k}px Georgia, 'Times New Roman', serif`;
    if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${1.6 * k}px`;
    ctx.fillText('KATHMANDU VALLEY', 30 * k, 27 * k);
    if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
    ctx.restore();
    const tab = new Path2D(); tab.roundRect(-18, -11, 36, 22, 4);
    cutPiece(ctx, tab, v.width / 2, 27 * k, 0, k, pal.brickDeep, { pal, lit: 1.4, line: 1.8, shadow: 2.2 });
    ctx.save(); ctx.font = `700 ${18 * k}px Georgia, 'Times New Roman', serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = pal.lip; ctx.fillText('N', v.width / 2, 28 * k); ctx.restore();
  }
}
