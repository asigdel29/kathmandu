import { describe, expect, it } from 'vitest';
import { clampView, EXPLORE_LIMITS, type View } from '../camera/view.ts';
import { creditText, drawCreditStrip, PHOTO_DIST_MAX_M, PHOTO_DIST_MIN_M, PHOTO_H, PHOTO_TILT_MAX_DEG, PHOTO_TILT_MIN_DEG, PHOTO_W, photoFileName, photoView, type StripContext } from './photo.ts';

const view = (o: Partial<View> = {}): View => ({ x: -6100, z: -450, dist: 300, tilt: 46, heading: 20, ...o });

describe('photoView', () => {
  it('is 1920x1080 with the lens range of 40 to 54 degrees', () => {
    expect([PHOTO_W, PHOTO_H]).toEqual([1920, 1080]);
    expect([PHOTO_TILT_MIN_DEG, PHOTO_TILT_MAX_DEG]).toEqual([40, 54]);
  });

  it('keeps a view that is already inside the limits', () => {
    expect(photoView(view())).toEqual(view());
  });

  it('lifts a low pitch to 40 and flattens a steep one to 54, whatever the map camera allows', () => {
    expect(photoView(view({ tilt: 30 })).tilt).toBe(40);
    expect(photoView(view({ tilt: 85 })).tilt).toBe(54);
    for (let tilt = 0; tilt <= 90; tilt += 5) {
      const t = photoView(view({ tilt })).tilt;
      expect(t).toBeGreaterThanOrEqual(40);
      expect(t).toBeLessThanOrEqual(54);
    }
  });

  it('keeps the distance where the page reads as paper cards, and the point on the page', () => {
    expect(photoView(view({ dist: 5 })).dist).toBe(PHOTO_DIST_MIN_M);
    expect(photoView(view({ dist: 18000 })).dist).toBe(PHOTO_DIST_MAX_M);
    const far = photoView(view({ x: 1e9, z: -1e9 }));
    expect(far).toEqual(clampView({ ...far }, EXPLORE_LIMITS));
    expect(Math.abs(far.x)).toBeLessThan(1e6);
  });

  it('is idempotent, so a held view is not nudged every frame', () => {
    const once = photoView(view({ tilt: 20, dist: 9000, heading: -30 }));
    expect(photoView(once)).toEqual(once);
  });
});

describe('the file name and the credit', () => {
  it('names the place and the time, in plain ASCII', () => {
    expect(photoFileName('Boudhanath', 16.5)).toBe('kathmandu-boudhanath-1630.png');
    expect(photoFileName('Patan Durbar Square', 6.25)).toBe('kathmandu-patan-durbar-square-0615.png');
    expect(photoFileName('बौद्धनाथ', 0)).toBe('kathmandu-valley-0000.png');
  });

  it('prints where, when and the map credit the open data asks for', () => {
    const t = creditText('Boudhanath', 16.5);
    expect(t).toContain('Boudhanath');
    expect(t).toContain('16:30');
    expect(t).toContain('OpenStreetMap contributors');
  });
});

describe('drawCreditStrip', () => {
  function stub() {
    const log: string[] = [];
    const rects: number[][] = [];
    const ctx = {
      fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textBaseline: 'alphabetic', shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
      fillRect: (...a: number[]) => { rects.push(a); log.push(`fill ${String(ctx.fillStyle)}`); },
      strokeRect: () => { log.push(`stroke ${String(ctx.strokeStyle)}`); },
      fillText: (t: string) => { log.push(`text ${t}`); },
      measureText: (t: string) => ({ width: t.length * 9 }),
      save: () => { log.push('save'); }, restore: () => { log.push('restore'); },
    } as unknown as StripContext;
    return { ctx, log, rects };
  }

  it('lays a small cream card in the lower-left corner with a thin dark edge, inside the frame', () => {
    const { ctx, log } = stub();
    const text = creditText('Boudhanath', 16.5);
    const box = drawCreditStrip(ctx, PHOTO_W, PHOTO_H, text);
    expect(box.x).toBeGreaterThan(0);
    expect(box.y + box.h).toBeLessThan(PHOTO_H);
    expect(box.y).toBeGreaterThan(PHOTO_H * 0.9);
    expect(box.x + box.w).toBeLessThan(PHOTO_W / 2 + box.x);
    expect(box.h).toBeLessThan(PHOTO_H * 0.05);
    expect(log).toContain('fill #EFE3C9');
    expect(log).toContain('stroke #3B2A1F');
    expect(log).toContain(`text ${text}`);
    expect(log[0]).toBe('save');
    expect(log.at(-1)).toBe('restore');
  });
});
