/**
 * Airline liveries by ICAO callsign prefix: a handful of paper colours per airline, no logos. The airline's name is
 * the only printed lettering. Colours come from the paper palette's families (cream stock, brick, marigold, flag blue,
 * moss, gilt) with a few airline-specific darks; nothing is a brand mark.
 */
import { PALETTE } from '../paper/palette.ts';

export interface Livery {
  /** Printed on the fuselage (the airline's name; a generic livery prints the callsign prefix). */
  name: string;
  /** Upper fuselage and the paper of the wings' top. */
  body: string;
  /** The lower fuselage. */
  belly: string;
  /** Fin and engine rims: the livery's lead colour. */
  tail: string;
  /** The cheat line along the windows. */
  stripe: string;
  /** Printed lettering. */
  text: string;
}

const CREAM = PALETTE.plaster, BELLY = PALETTE.rcc;
const L = (name: string, tail: string, stripe: string, o: Partial<Livery> = {}): Livery => ({ name, body: CREAM, belly: BELLY, tail, stripe, text: tail, ...o });

export const LIVERIES: Readonly<Record<string, Livery>> = {
  BHA: L('Buddha Air', PALETTE.marigold, PALETTE.flagBlue, { text: '#2F5F8A' }),
  YTI: L('Yeti Airlines', PALETTE.flagBlue, PALETTE.brick, { text: '#2F5F8A' }),
  SHA: L('Shree Airlines', PALETTE.brickDeep, PALETTE.marigold),
  HIM: L('Himalaya Airlines', PALETTE.brick, PALETTE.gilt),
  RNA: L('Nepal Airlines', '#9A3B33', PALETTE.flagBlue, { text: '#9A3B33' }),
  QTR: L('Qatar', '#6E2B43', '#6E2B43', { text: '#6E2B43' }),
  IGO: L('IndiGo', '#3A4A8E', '#3A4A8E', { text: '#3A4A8E' }),
  FDB: L('flydubai', '#B5473C', PALETTE.flagBlue, { text: '#B5473C' }),
  THY: L('Turkish', '#B8433A', PALETTE.brickDeep, { text: '#B8433A' }),
  ABY: L('Air Arabia', '#A0382E', '#A0382E', { text: '#A0382E' }),
};

/** Tail colours the generic livery draws from (by a hash of the prefix), so two unknown airlines rarely match. */
const GENERIC_TAILS = [PALETTE.moss, PALETTE.flagBlue, PALETTE.gilt, PALETTE.brick, '#6F6A8E', '#4F7F7A'];

/** The livery for a callsign prefix ('BHA', 'CCA', '' for none). */
export function liveryFor(prefix: string): Livery {
  const known = LIVERIES[prefix];
  if (known) return known;
  let h = 0; for (const ch of prefix) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const tail = GENERIC_TAILS[h % GENERIC_TAILS.length]!;
  return L(prefix || 'Charter', tail, GENERIC_TAILS[(h >> 3) % GENERIC_TAILS.length]!, { text: PALETTE.ink });
}
