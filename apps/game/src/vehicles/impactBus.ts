/**
 * The impact event of a crash of the driven vehicle, in a module of its own: the first frame's code holds the bus, and the
 * rules that find a crash (`impact.ts`) come with the vehicles' chunk.
 */
/** One impact: its strength (0 to 1), where it happened and the simulation clock. */
export interface Impact { strength: number; x: number; z: number; t: number }
export type ImpactListener = (e: Impact) => void;

/** The impact event: the game emits it once for each crash; the sound, the camera shake and the haptics listen. */
export class ImpactBus {
  private readonly listeners = new Set<ImpactListener>();
  /** Impacts emitted so far. */
  count = 0;
  last: Impact | undefined;

  /** Listen; the returned function stops listening. */
  on(fn: ImpactListener): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit(e: Impact): void {
    this.count++;
    this.last = e;
    for (const fn of this.listeners) fn(e);
  }
}
