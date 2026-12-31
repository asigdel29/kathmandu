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
  // the ground colours of the tiles' own print (PAGE_COLORS of the game), so a tile that arrives does not change the colour of the land
  const GREEN: Record<string, string> = { park: '#BDB88E', forest: '#8E9668', farmland: '#ADA868', grass: '#C4BE94', scrub: '#BBB08C' };
  // tile, then slab and tin: around the colour that the game gives a flat roof from far out (`roofFar` in its palette), so a tile that arrives does not change the town
  const TILE = ['#A8553C', '#9A4B35', '#B5634A'], FLAT = ['#A08B70', '#978267', '#A99479'];
  const big = document.createElement('canvas');
  big.width = px.w * scale; big.height = px.h * scale;
  const g = big.getContext('2d', { willReadFrequently: true })!;
  const k = big.width / s.widthM;
  g.fillStyle = '#D6C8AB';
  g.fillRect(0, 0, big.width, big.height);
  const trace = (q: ArrayLike<number>, from: number, dx = 0, dz = 0) => {
    for (let n = from; n + 1 < q.length; n += 2) { const x = (q[n]! + dx) * k, y = (q[n + 1]! + dz) * k; if (n === from) g.moveTo(x, y); else g.lineTo(x, y); }
  };
  for (const a of s.greens) { g.fillStyle = GREEN[a[0]] ?? '#BCB986'; g.beginPath(); trace(a as unknown as number[], 1); g.fill(); }

  // the relief: each side a little lit from the north-west (the game lights the terrain itself as well), with the printed steps of the contour cards
  const img = g.getImageData(0, 0, big.width, big.height), d = img.data, cell = s.widthM / (s.hCols - 1);
  for (let y = 0; y < big.height; y++) for (let x = 0; x < big.width; x++) {
    const fx = Math.min((x + 0.5) / k / cell, s.hCols - 1.001), fz = Math.min((y + 0.5) / k / cell, s.hRows - 1.001);
    const c = Math.floor(fx), r = Math.floor(fz), u = fx - c, v = fz - r, o = r * s.hCols + c;
    const a = s.h[o]!, b = s.h[o + 1]!, e = s.h[o + s.hCols]!, f = s.h[o + s.hCols + 1]!;
    const h = (a * (1 - u) + b * u) * (1 - v) + (e * (1 - u) + f * u) * v;
    const gx = ((b - a) * (1 - v) + (f - e) * v) / cell, gz = ((e - a) * (1 - u) + (f - b) * u) / cell, slope = Math.hypot(gx, gz);
    const light = Math.max(0.86, Math.min(1.08, 1 + (gx + gz) * 0.18)), n = (y * big.width + x) * 4;
    // a thin darker line each 20 m of height, no wider than a pixel or two, where the ground is steep enough to print steps
    const near = slope > 0.05 ? Math.abs(h / 20 - Math.round(h / 20)) * 20 / slope : 99, ink = near < 1.6 / k ? 0.8 : 1;
    d[n]! *= light * ink; d[n + 1]! *= light * ink; d[n + 2]! *= light * ink;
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
  for (const a of s.buildings) { const t = a[0] ? FLAT : TILE; g.fillStyle = t[Math.floor(a[1]! * t.length) % t.length]!; g.beginPath(); trace(a, 2); g.fill(); }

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
