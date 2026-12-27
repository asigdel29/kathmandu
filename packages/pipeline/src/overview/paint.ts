/**
 * The painter of one block of the valley picture (`bun run pipeline overview`). It runs inside a browser page, which has a
 * canvas and a WebP encoder: the function is sent there as text, so it may use nothing from outside its own body.
 */

/** What a block shows, in metres from its north-west corner; rings and lines are flat lists x, z, x, z... */
export interface BlockShapes {
  widthM: number; heightM: number;
  /** Roof kind (0 tile, 1 flat, 2 tin), a tone 0..1, then the ring. */
  buildings: number[][];
  /** Surface (0 asphalt, 1 unpaved, 2 path), width in metres, then the line. */
  roads: number[][];
  water: number[][][];
  /** Cover name, then the ring. */
  greens: [string, ...number[]][];
  /** Heights in metres, row by row from the north. */
  h: number[]; hCols: number; hRows: number;
}

export interface PaintJob { shapes: BlockShapes; px: { w: number; h: number }; scale: number; quality: number; base: { x: number; y: number; w: number; h: number } }

/** Paints the block, adds it to the page's `#base` canvas, and gives it back as a WebP data URL. */
export function paintOverviewBlock({ shapes: s, px, scale, quality, base }: PaintJob): string {
  const GREEN: Record<string, string> = { park: '#B3B27F', forest: '#7F8C5B', farmland: '#C2B37C', grass: '#BCB986', scrub: '#AEA77F' };
  const ROOFS = [['#A8553C', '#9A4B35', '#B5634A'], ['#D8CDB6', '#CBBFA6', '#E2D8C3'], ['#A9A294', '#B7AE9C', '#9C9688']];
  const big = document.createElement('canvas');
  big.width = px.w * scale; big.height = px.h * scale;
  const g = big.getContext('2d', { willReadFrequently: true })!;
  const k = big.width / s.widthM;
  g.fillStyle = '#D3C4A6';
  g.fillRect(0, 0, big.width, big.height);
  const trace = (q: ArrayLike<number>, from: number, dx = 0, dz = 0) => {
    for (let n = from; n + 1 < q.length; n += 2) { const x = (q[n]! + dx) * k, y = (q[n + 1]! + dz) * k; if (n === from) g.moveTo(x, y); else g.lineTo(x, y); }
  };
  for (const a of s.greens) { g.fillStyle = GREEN[a[0]] ?? '#BCB986'; g.beginPath(); trace(a as unknown as number[], 1); g.fill(); }

  // the relief: hills green with height, each side lit from the north-west, with the printed steps of the contour cards
  const img = g.getImageData(0, 0, big.width, big.height), d = img.data, cell = s.widthM / (s.hCols - 1);
  for (let y = 0; y < big.height; y++) for (let x = 0; x < big.width; x++) {
    const fx = Math.min((x + 0.5) / k / cell, s.hCols - 1.001), fz = Math.min((y + 0.5) / k / cell, s.hRows - 1.001);
    const c = Math.floor(fx), r = Math.floor(fz), u = fx - c, v = fz - r, o = r * s.hCols + c;
    const a = s.h[o]!, b = s.h[o + 1]!, e = s.h[o + s.hCols]!, f = s.h[o + s.hCols + 1]!;
    const h = (a * (1 - u) + b * u) * (1 - v) + (e * (1 - u) + f * u) * v;
    const gx = ((b - a) * (1 - v) + (f - e) * v) / cell, gz = ((e - a) * (1 - u) + (f - b) * u) / cell, slope = Math.hypot(gx, gz);
    const hill = Math.min(1, Math.max(0, (slope - 0.06) / 0.2)), high = Math.min(1, Math.max(0, (h - 1420) / 500));
    const light = Math.max(0.72, Math.min(1.16, 1 + (gx + gz) * 0.42));
    const m = Math.max(hill * 0.55, high * 0.75), n = (y * big.width + x) * 4;
    // a thin darker line each 20 m of height, no wider than a pixel or two, where the ground is steep enough to print steps
    const near = slope > 0.05 ? Math.abs(h / 20 - Math.round(h / 20)) * 20 / slope : 99, ink = near < 1.6 / k ? 0.86 : 1;
    d[n] = (d[n]! * (1 - m) + 132 * m) * light * ink; d[n + 1] = (d[n + 1]! * (1 - m) + 142 * m) * light * ink; d[n + 2] = (d[n + 2]! * (1 - m) + 98 * m) * light * ink;
  }
  g.putImageData(img, 0, 0);

  g.fillStyle = '#7E8468';
  for (const rings of s.water) { g.beginPath(); for (const q of rings) trace(q, 0); g.fill('evenodd'); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  const lines = (kind: number, colour: string, extra: number, min: number) => {
    g.strokeStyle = colour;
    for (const a of s.roads) if (a[0] === kind) { g.lineWidth = Math.max((a[1]! + extra) * k, min); g.beginPath(); trace(a, 2); g.stroke(); }
  };
  lines(2, '#BFAF8F', 0, 1);
  lines(1, '#B8A988', 0, 1.2);
  lines(0, '#8A7D6B', 1.6, 1.8);
  lines(0, '#A2937D', 0, 1.2);
  // every roof with a short shadow to the south-east, so a town reads as houses and not as a colour
  g.fillStyle = 'rgba(70,48,34,0.42)';
  for (const a of s.buildings) { g.beginPath(); trace(a, 2, 2.6, 2.6); g.fill(); }
  for (const a of s.buildings) { const t = ROOFS[a[0]!]!; g.fillStyle = t[Math.floor(a[1]! * t.length) % t.length]!; g.beginPath(); trace(a, 2); g.fill(); }

  const out = document.createElement('canvas');
  out.width = px.w; out.height = px.h;
  const q = out.getContext('2d')!;
  q.imageSmoothingQuality = 'high';
  q.drawImage(big, 0, 0, px.w, px.h);
  const b = (document.getElementById('base') as HTMLCanvasElement).getContext('2d')!;
  b.imageSmoothingQuality = 'high';
  b.drawImage(out, base.x, base.y, base.w, base.h);
  return out.toDataURL('image/webp', quality);
}
