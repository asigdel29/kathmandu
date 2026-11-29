/**
 * The interface motion contract as data (docs/paper-spec.md, "Interface motion"). The stylesheet carries the same
 * numbers; `contract.test.ts` reads the stylesheet and holds it to them.
 *
 * Who opens a card decides how it moves:
 * - a key press is a repeated action: 0 ms, nothing animates;
 * - a pointer press gets a short hinge tilt (a few degrees, ease-out, no overshoot);
 * - a system event that happens now and then (a mission ending) gets a slightly longer tilt;
 * - a first-time moment (the controls card on first load) gets the paper rise, once, with one overshoot.
 * Reduced motion keeps opacity and drops the movement.
 */
export type Trigger = 'key' | 'pointer' | 'system' | 'first-time';
export type MotionKind = 'instant' | 'tilt' | 'rise' | 'fade';
export interface Motion {
  kind: MotionKind;
  /** Enter duration, ms (0 = appears at once). */
  enterMs: number;
  /** Exit duration, ms; always at most the enter duration. */
  exitMs: number;
}

/** Enter and exit curve: strong ease-out, never ease-in. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** Moves that stay on screen. */
export const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
/** Cards and drawers sliding over the scene. */
export const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)';

export const LIMITS = { buttonMs: [100, 160], popoverMs: [125, 200], pickerMs: [150, 250], cardMs: 300, firstTimeMs: 600, flickPxPerMs: 0.11 } as const;

export function motionFor(trigger: Trigger, reducedMotion = false): Motion {
  if (trigger === 'key') return { kind: 'instant', enterMs: 0, exitMs: 0 };
  if (reducedMotion) return { kind: 'fade', enterMs: 120, exitMs: 100 };
  if (trigger === 'pointer') return { kind: 'tilt', enterMs: 180, exitMs: 140 };
  if (trigger === 'system') return { kind: 'tilt', enterMs: 240, exitMs: 160 };
  return { kind: 'rise', enterMs: 560, exitMs: 200 };
}

/**
 * An under-damped spring sampled as a CSS `linear()` easing: the card's hinge rises past flat by `overshoot` and
 * settles (zeta 0.6 overshoots ~9.5 %). `peakS` is when the first peak lands, `durationS` the whole move.
 */
export function springEasing(zeta: number, peakS: number, durationS: number, samples = 28): { css: string; overshoot: number; points: number[] } {
  const wd = Math.PI / peakS;
  const wn = wd / Math.sqrt(1 - zeta * zeta);
  const at = (t: number) => 1 - Math.exp(-zeta * wn * t) * (Math.cos(wd * t) + ((zeta * wn) / wd) * Math.sin(wd * t));
  const points: number[] = [];
  for (let i = 0; i <= samples; i++) points.push(i === samples ? 1 : at((i / samples) * durationS));
  const overshoot = Math.max(...points) - 1;
  const css = `linear(${points.map((p) => +p.toFixed(3)).join(', ')})`;
  return { css, overshoot, points };
}

/** Whether a drag that ended after `ms` over `px` is a flick that dismisses a drawer whatever the distance. */
export function isFlick(px: number, ms: number): boolean {
  return ms > 0 && Math.abs(px) / ms > LIMITS.flickPxPerMs;
}
