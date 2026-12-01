/**
 * Cut-paper icons for the HUD: inline SVG in a 24 x 24 box, each a coloured sheet with its cut edge (a pale lip on the
 * upper-left edges, a thin dark line at the silhouette) and a short warm shadow. No text, no glow, no outline stroke
 * beyond the cut edge. Ids for the clip paths are unique per icon.
 */
import { scheduleHour } from '../paper/moods.ts';

const CUT = '#3B2A1F';
const LIP = '#F8F0DE';
const INK = '#2E2520';
export const ICON_COLORS = { marigold: '#E8902B', gilt: '#C9A24A', brick: '#B0533A', brickDeep: '#8E3F2D', flag: '#3F7DB3', night: '#3A4466', plaster: '#EFE3C9' } as const;

let nextId = 0;

/** One cut piece: shadow, pale sheet, the coloured sheet shifted off it so the lip shows upper-left, the cut line. */
function piece(d: string, fill: string, opts: { lit?: number; line?: number; shadow?: boolean } = {}): string {
  const { lit = 0.55, line = 0.7, shadow = true } = opts;
  const id = `ic${nextId++}`;
  return (shadow ? `<path d="${d}" fill="rgb(59 42 31)" opacity=".28" transform="translate(.5 .8)"/>` : '')
    + `<clipPath id="${id}"><path d="${d}"/></clipPath>`
    + `<path d="${d}" fill="${LIP}"/>`
    + `<g clip-path="url(#${id})"><path d="${d}" fill="${fill}" transform="translate(${lit} ${lit})"/></g>`
    + `<path d="${d}" fill="none" stroke="${CUT}" stroke-width="${line}" stroke-linejoin="round"/>`;
}

const svg = (inner: string, label: string) => `<svg viewBox="0 0 24 24" width="24" height="24" role="img" aria-label="${label}" focusable="false">${inner}</svg>`;

function star(cx: number, cy: number, n: number, rOut: number, rIn: number): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? rOut : rIn;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}
const disc = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

export type SkyPhase = 'day' | 'golden' | 'night';

/** Clock phase from the game hour: golden hour around dawn and dusk, night between. */
export function skyPhase(hour: number, sun?: { sunrise: number; sunset: number }): SkyPhase {
  const h = scheduleHour(hour, sun);
  if (h >= 6.5 && h < 16.5) return 'day';
  if ((h >= 5 && h < 6.5) || (h >= 16.5 && h < 18.5)) return 'golden';
  return 'night';
}

/** Sun (day), low brick sun (golden hour) or a cream crescent on a night-blue disc. */
export function skyIcon(phase: SkyPhase): string {
  if (phase === 'night') {
    const moon = 'M15.2 6.2A6.4 6.4 0 1 0 17.8 16.4A5.2 5.2 0 0 1 15.2 6.2Z';
    return svg(piece(disc(12, 12, 10), ICON_COLORS.night) + piece(moon, ICON_COLORS.plaster, { shadow: false, line: 0.5, lit: 0.4 }), 'night');
  }
  const ray = phase === 'day' ? ICON_COLORS.marigold : ICON_COLORS.brick;
  const core = phase === 'day' ? ICON_COLORS.gilt : ICON_COLORS.marigold;
  return svg(piece(star(12, 12, 8, 11, 7.6), ray) + piece(disc(12, 12, 4.8), core, { shadow: false, lit: 0.4, line: 0.5 }), phase === 'day' ? 'day' : 'golden hour');
}

/** A speaker; muted draws a cross over it in brick. */
export function soundIcon(muted: boolean): string {
  const body = 'M3.5 9.2H7.2L12 5.2V18.8L7.2 14.8H3.5Z';
  const waves = `<path d="M15 9.2a4.2 4.2 0 0 1 0 5.6M17.6 6.6a8 8 0 0 1 0 10.8" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`;
  const cross = `<path d="M15.2 9.4L21 15.2M21 9.4L15.2 15.2" fill="none" stroke="${ICON_COLORS.brickDeep}" stroke-width="2" stroke-linecap="round"/>`;
  return svg(piece(body, ICON_COLORS.flag) + (muted ? cross : waves), muted ? 'sound off' : 'sound on');
}

/** Pause: two bars; play: a triangle. */
export function pauseIcon(paused: boolean): string {
  return svg(paused ? piece('M8 4.8L19.6 12L8 19.2Z', ICON_COLORS.brickDeep) : piece('M6.2 5H10V19H6.2Z', ICON_COLORS.brickDeep) + piece('M14 5H17.8V19H14Z', ICON_COLORS.brickDeep), paused ? 'resume' : 'pause');
}

/** The waypoint arrow: a chevron pointing up, turned by CSS. */
export function arrowIcon(): string {
  return svg(piece('M12 2.8L20 20L12 15.6L4 20Z', ICON_COLORS.brick), 'waypoint direction');
}

/** The map pin used for the player on the maps is drawn on canvas; this is the DOM twin for the legend. */
export function markerIcon(): string {
  return svg(piece(disc(12, 12, 8), ICON_COLORS.marigold) + `<circle cx="12" cy="12" r="2.6" fill="${INK}" opacity=".8"/>`, 'mission marker');
}

/** The sky card's button: a cream cloud over a flag-blue rain drop (the weather and the clock live behind it). */
export function cloudIcon(): string {
  const cloud = 'M7 17.2A4.1 4.1 0 0 1 6.6 9A5.6 5.6 0 0 1 17.2 7.6A4.8 4.8 0 0 1 17.4 17.2Z';
  const drop = 'M12 12.2C13.6 14.2 14.4 15.4 14.4 16.5A2.4 2.4 0 0 1 9.6 16.5C9.6 15.4 10.4 14.2 12 12.2Z';
  return svg(piece(cloud, ICON_COLORS.plaster) + piece(drop, ICON_COLORS.flag, { shadow: false, lit: 0.3, line: 0.5 }), 'sky and weather');
}

/** The search button: a lens (cream, with the glass picked out in pale card) on a timber handle. */
export function searchIcon(): string {
  return svg(`<path d="M15.2 15.2L20.6 20.6" fill="none" stroke="${CUT}" stroke-width="4.2" stroke-linecap="round"/><path d="M15.2 15.2L20.6 20.6" fill="none" stroke="#5A3A28" stroke-width="2.6" stroke-linecap="round"/>`
    + piece(disc(10.2, 10.2, 6.6), ICON_COLORS.plaster) + `<circle cx="10.2" cy="10.2" r="3.8" fill="${ICON_COLORS.flag}" opacity=".35"/>`, 'search places');
}

/** The Photo button: a camera body in brick with a cream lens. */
export function cameraIcon(): string {
  return svg(piece('M3.4 8.4H7.4L8.8 6H15.2L16.6 8.4H20.6V19.2H3.4Z', ICON_COLORS.brick) + piece(disc(12, 13.6, 4), ICON_COLORS.plaster, { shadow: false }) + `<circle cx="12" cy="13.6" r="1.7" fill="${INK}" opacity=".85"/>`, 'photo mode');
}

/** A landmark flag: a timber pole and a marigold pennant. */
export function flagIcon(): string {
  return svg(piece('M5.8 3.2H7.6V21H5.8Z', '#5A3A28', { lit: 0.3 }) + piece('M7.6 4.4L19.4 8.6L7.6 12.8Z', ICON_COLORS.marigold), 'landmark');
}

/** A visited landmark's stamp: a gilt disc with a tick. */
export function stampIcon(): string {
  return svg(piece(disc(12, 12, 9), ICON_COLORS.gilt) + `<path d="M7.6 12.4L10.8 15.6L16.6 8.8" fill="none" stroke="${ICON_COLORS.brickDeep}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`, 'visited');
}

/** Tour: previous and next landmark (a bar and a triangle), end (a square). */
export function prevIcon(): string { return svg(piece('M17.4 5.4V18.6L8.4 12Z', ICON_COLORS.brickDeep) + piece('M5.6 5.4H8V18.6H5.6Z', ICON_COLORS.brickDeep), 'previous landmark'); }
export function nextIcon(): string { return svg(piece('M6.6 5.4V18.6L15.6 12Z', ICON_COLORS.brickDeep) + piece('M16 5.4H18.4V18.6H16Z', ICON_COLORS.brickDeep), 'next landmark'); }
export function stopIcon(): string { return svg(piece('M6.6 6.6H17.4V17.4H6.6Z', ICON_COLORS.brickDeep), 'end the tour'); }
