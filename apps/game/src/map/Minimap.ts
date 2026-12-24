import type { NavGraph } from '../traffic/NavGraph.ts';
import { arrowPath, cardSheet, cutPiece, diamondPath, fibreFringe, markerPath, palette, pathOf, type MapPalette, type Tone } from '../ui/mapPaper.ts';
import { tornRing } from '../ui/paperEdge.ts';
import { edgeStyle, outerWidth, type EdgeStyle } from './edgeStyle.ts';
import { NearEdges } from './nearEdges.ts';

/** The solid line, one array for every draw. */
const NO_DASH: number[] = [];
import { MINIMAP_CSS_PX, MINIMAP_PX, MINIMAP_RADIUS_M, minimapView, worldToMap, type MapView, type XZ } from './projection.ts';

export interface MinimapState {
  x: number; z: number;
  /** Player facing, compass degrees (0 = north). */
  headingDeg: number;
  graph: NavGraph;
  traffic: Iterable<XZ>;
  markers: Iterable<XZ>;
  waypoint?: XZ;
  /** The route still ahead to the target, world metres (`RouteTracker.ahead`); without one, only the marks are drawn. */
  route?: readonly XZ[];
  /** The light the card is in (the HUD's tone); day when omitted. */
  tone?: Tone;
}

export const MARIGOLD = '#E8902B';
export const SAFFRON = '#B0533A';
const R = MINIMAP_PX / 2;
/** The cut card, and the torn print edge inside it (backing px). */
const CARD_R = R - 3;
const PRINT_R = R - 26;
/** Edges with both ends further than this from the player (per axis) are skipped. */
const CULL_M = MINIMAP_RADIUS_M * 1.5;

const pathBuf = { player: undefined as Path2D | undefined, marker: undefined as Path2D | undefined, diamond: undefined as Path2D | undefined };
const arrow = () => (pathBuf.player ??= arrowPath());
const dot = () => (pathBuf.marker ??= markerPath());
const diamond = () => (pathBuf.diamond ??= diamondPath());

/** The player's arrow (pointing up when headingDeg is 0), cut from brick card with its cut edge and a short shadow. */
export function drawPlayer(ctx: CanvasRenderingContext2D, px: number, py: number, headingDeg: number, size: number, pal: MapPalette = palette('day')): void {
  cutPiece(ctx, arrow(), px, py, (headingDeg * Math.PI) / 180, size, pal.brick, { pal, lit: Math.max(1, size * 0.1), line: Math.max(1.4, size * 0.12), shadow: Math.max(1.5, size * 0.14) });
}

export function drawDiamond(ctx: CanvasRenderingContext2D, px: number, py: number, size: number, pal: MapPalette = palette('day')): void {
  cutPiece(ctx, diamond(), px, py, 0, size, pal.brickDeep, { pal, lit: Math.max(1, size * 0.1), line: Math.max(1.4, size * 0.14), shadow: Math.max(1.5, size * 0.16) });
}

/** A mission marker: a marigold disc with a dark punched centre. */
export function drawMarker(ctx: CanvasRenderingContext2D, px: number, py: number, radius: number, pal: MapPalette = palette('day')): void {
  cutPiece(ctx, dot(), px, py, 0, radius, pal.marigold, { pal, lit: Math.max(1, radius * 0.14), line: Math.max(1.4, radius * 0.16), shadow: Math.max(1.5, radius * 0.2) });
  ctx.beginPath(); ctx.arc(px, py, radius * 0.3, 0, Math.PI * 2); ctx.fillStyle = `${pal.ink}cc`; ctx.fill();
}

/**
 * The route as a marigold ribbon along the roads, on a thin dark casing so it reads over any road colour. `width` is the
 * ribbon's width in canvas px; the casing adds a third of it.
 */
export function drawRoute(ctx: CanvasRenderingContext2D, v: MapView, pts: readonly XZ[], width: number, pal: MapPalette = palette('day')): void {
  if (pts.length < 2) return;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) { const p = worldToMap(v, pts[i]!.x, pts[i]!.z); if (i === 0) ctx.moveTo(p.px, p.py); else ctx.lineTo(p.px, p.py); }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.strokeStyle = `${pal.cut}b3`; ctx.lineWidth = width * 1.6; ctx.stroke();
  ctx.strokeStyle = pal.marigold; ctx.lineWidth = width; ctx.stroke();
  ctx.restore();
}

interface Layers { bg: HTMLCanvasElement; fg: HTMLCanvasElement }

/**
 * Round, north-up minimap centred on the player: a cut card with the map printed on it inside a torn edge (a pale
 * fibrous fringe where the print ends), the player as a cut-paper arrow, mission markers as marigold discs, the
 * waypoint as a brick diamond, the route to the target as a marigold ribbon and a small tab for north. Drawn on a 2D canvas fixed to the bottom-left corner.
 */
export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private batches = new Map<EdgeStyle, number[]>();
  private layers = new Map<Tone, Layers>();
  private printPath: Path2D | undefined;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'minimap';
    this.canvas.dataset.tapKey = 'KeyM';
    this.canvas.width = MINIMAP_PX; this.canvas.height = MINIMAP_PX;
    this.canvas.style.width = `${MINIMAP_CSS_PX}px`; this.canvas.style.height = `${MINIMAP_CSS_PX}px`;
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** The static paper: the card with its torn print (bg, under the map) and its cut edge and north tab (fg, over it). */
  private layersFor(tone: Tone): Layers {
    let l = this.layers.get(tone);
    if (l) return l;
    const pal = palette(tone);
    const mk = () => { const c = document.createElement('canvas'); c.width = MINIMAP_PX; c.height = MINIMAP_PX; return c; };
    const bg = mk(); const fg = mk();
    const cardPts = tornRing(11, R, R, CARD_R, { amp: 0.006, fibre: 0.002, step: 4 });
    const printPts = tornRing(23, R, R, PRINT_R, { amp: 0.022, fibre: 0.02, step: 2.5 });
    const card = pathOf(cardPts);
    this.printPath = pathOf(printPts);

    const g = bg.getContext('2d')!;
    g.save(); g.clip(card);
    g.drawImage(cardSheet(pal.card, 3), 0, 0, MINIMAP_PX, MINIMAP_PX);
    g.restore();
    fibreFringe(g, printPts, [R, R], pal, 7, 5);
    g.save(); g.clip(this.printPath);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = pal.print; g.fillRect(0, 0, MINIMAP_PX, MINIMAP_PX);
    g.restore();

    const f = fg.getContext('2d')!;
    // the print's own edge: a faint ink bleed just inside the tear
    f.save(); f.clip(this.printPath); f.lineJoin = 'round'; f.strokeStyle = `${pal.timber}40`; f.lineWidth = 3; f.stroke(this.printPath); f.restore();
    // the cut edge: a pale lip on the upper-left only, a thin dark line all round
    const lip = mk(); const lg = lip.getContext('2d')!;
    lg.save(); lg.clip(card); lg.strokeStyle = pal.lip; lg.lineWidth = 7; lg.lineJoin = 'round'; lg.stroke(card); lg.restore();
    lg.globalCompositeOperation = 'destination-in';
    const grad = lg.createLinearGradient(0, 0, MINIMAP_PX, MINIMAP_PX);
    grad.addColorStop(0, 'rgba(0,0,0,.95)'); grad.addColorStop(0.45, 'rgba(0,0,0,.6)'); grad.addColorStop(0.62, 'rgba(0,0,0,0)');
    lg.fillStyle = grad; lg.fillRect(0, 0, MINIMAP_PX, MINIMAP_PX);
    f.drawImage(lip, 0, 0);
    f.lineJoin = 'round'; f.strokeStyle = `${pal.cut}d9`; f.lineWidth = 2.6; f.stroke(card);
    // the north tab: a small brick tab glued to the card's top edge
    const tab = new Path2D(); tab.roundRect(-17, -11, 34, 22, 4);
    cutPiece(f, tab, R, 17, 0, 1, pal.brickDeep, { pal, lit: 1.4, line: 1.8, shadow: 2.2 });
    f.font = '700 18px Georgia, "Times New Roman", serif'; f.textAlign = 'center'; f.textBaseline = 'middle';
    f.fillStyle = pal.lip; f.fillText('N', R, 18);

    l = { bg, fg };
    this.layers.set(tone, l);
    return l;
  }

  draw(s: MinimapState): void {
    const ctx = this.ctx;
    const tone = s.tone ?? 'day';
    const pal = palette(tone);
    const { bg, fg } = this.layersFor(tone);
    const v = minimapView(s.x, s.z);
    ctx.clearRect(0, 0, MINIMAP_PX, MINIMAP_PX);
    ctx.drawImage(bg, 0, 0);
    ctx.save();
    ctx.clip(this.printPath!);

    this.drawEdges(v, s);
    if (s.route) drawRoute(ctx, v, s.route, 7, pal);

    // Traffic: small flag-blue paper dots with a cream rim.
    ctx.fillStyle = pal.flag; ctx.strokeStyle = `${pal.lip}cc`; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const c of s.traffic) {
      const p = worldToMap(v, c.x, c.z);
      if ((p.px - R) ** 2 + (p.py - R) ** 2 > PRINT_R * PRINT_R) continue;
      ctx.moveTo(p.px + 4.5, p.py); ctx.arc(p.px, p.py, 4.5, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.stroke();

    for (const m of s.markers) { const p = this.clampToRim(v, m.x, m.z, 14); drawMarker(ctx, p.px, p.py, 10, pal); }
    if (s.waypoint) { const p = this.clampToRim(v, s.waypoint.x, s.waypoint.z, 16); drawDiamond(ctx, p.px, p.py, 13, pal); }
    drawPlayer(ctx, R, R, s.headingDeg, 25, pal);
    ctx.restore();
    ctx.drawImage(fg, 0, 0);
  }

  private readonly near = new NearEdges();
  /** The styles in the order they are drawn (paths first). */
  private order: EdgeStyle[] = [];

  private drawEdges(v: MapView, s: MinimapState): void {
    const ctx = this.ctx;
    for (const b of this.batches.values()) b.length = 0;
    // the streets round the player, kept between draws (the list is made again when he has moved or the world has changed)
    for (const seg of this.near.around(s.graph, s.x, s.z, CULL_M)) {
      const st = edgeStyle(seg.edge.cls);
      let batch = this.batches.get(st);
      if (!batch) { batch = []; this.batches.set(st, batch); }
      // worldToMap, written out: no point object for each end of each street, each draw
      const hx = v.width / 2, hy = v.height / 2, k = v.pxPerM;
      batch.push(hx + (seg.ax - v.cx) * k, hy + (seg.az - v.cz) * k, hx + (seg.bx - v.cx) * k, hy + (seg.bz - v.cz) * k);
    }
    ctx.lineCap = 'round';
    // Paths first so roads draw over them. The order is worked out again only when a new style has come in.
    if (this.order.length !== this.batches.size) this.order = [...this.batches.keys()].sort((p, q) => (p.kind === q.kind ? outerWidth(p) - outerWidth(q) : p.kind === 'path' ? -1 : 1));
    for (const st of this.order) {
      const b = this.batches.get(st)!;
      if (b.length === 0) continue;
      ctx.beginPath();
      for (let i = 0; i < b.length; i += 4) { ctx.moveTo(b[i]!, b[i + 1]!); ctx.lineTo(b[i + 2]!, b[i + 3]!); }
      ctx.setLineDash(st.dash);
      ctx.globalAlpha = st.kind === 'path' ? 0.85 : 0.92;
      if (st.casing) { ctx.strokeStyle = st.casing.color; ctx.lineWidth = st.casing.width; ctx.stroke(); }
      ctx.strokeStyle = st.color; ctx.lineWidth = st.width;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash(NO_DASH);
  }

  /** Map position of a world point, pulled in to the print edge (inset px) when it lies outside the round map. */
  private clampToRim(v: MapView, x: number, z: number, inset: number): { px: number; py: number } {
    const p = worldToMap(v, x, z);
    const dx = p.px - R; const dy = p.py - R; const d = Math.hypot(dx, dy); const max = PRINT_R - inset;
    return d <= max ? p : { px: R + (dx / d) * max, py: R + (dy / d) * max };
  }
}
