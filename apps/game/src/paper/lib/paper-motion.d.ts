// Type declarations for the vendored paper-motion.js (the kit itself is plain ESM JavaScript, kept unchanged).
export class FlapSpring {
  constructor(opts?: { p?: number; size?: number; jitter?: number; quiverJitter?: number });
  p: number; v: number; atRest: boolean; locked: boolean; target: number;
  reset(p?: number): this;
  set(target: number): void;
  step(dt: number): number;
}
