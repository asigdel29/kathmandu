import type { Action } from './pickers.ts';
import { GLIDE_LAUNCHES, SAIL_LAUNCHES } from './launches.ts';

/**
 * `?sail=dunga|pedal&launch=<id>` or `?fly=pigeon|glider&launch=<id>`: start the game already afloat or aloft (the
 * review frames and the capture hook use it). An unknown boat, flyer or launch is ignored; a missing launch takes the
 * first one of its kind (Pashupati ghat, Chandragiri).
 */
export function parseRide(search: string): Action | undefined {
  const q = new URLSearchParams(search);
  const sail = q.get('sail'), fly = q.get('fly'), launch = q.get('launch');
  if (sail === 'dunga' || sail === 'pedal') {
    const l = launch === null ? SAIL_LAUNCHES[0]! : SAIL_LAUNCHES.find((s) => s.id === launch);
    return l ? { kind: 'sail', boat: sail, launch: l.id } : undefined;
  }
  if (fly === 'pigeon') return { kind: 'fly', flight: 'pigeon' };
  if (fly === 'glider') {
    const l = launch === null ? GLIDE_LAUNCHES[0]! : GLIDE_LAUNCHES.find((s) => s.id === launch);
    return l ? { kind: 'fly', flight: 'glider', launch: l.id } : undefined;
  }
  return undefined;
}
