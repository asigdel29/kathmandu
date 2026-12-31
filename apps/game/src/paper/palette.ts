/**
 * The project's paper palette (docs/paper-spec.md, PALETTE line). Every colour the paper look uses comes from here;
 * nothing is copied from the kit's example world.
 */
export const PALETTE = {
  groundLight: '#D9CBB0', // dust-ochre valley page
  groundDark: '#B9A98A', // shade, ploughed fields
  brick: '#B0533A', // Newari brick (lead family)
  brickDeep: '#8E3F2D',
  timber: '#5A3A28', // dark timber
  kraft: '#8F7259', // tile roofs: kraft card (STOCK line), a value step under the brick
  plaster: '#EFE3C9', // cream, never white
  roofFar: '#A08B70', // flat roofs from far out: a value step under the ground (the overview's painter has its own copy)
  rcc: '#C9C2B4', // unfinished grey-beige concrete
  marigold: '#E8902B', // accent 1
  flagBlue: '#3F7DB3', // accent 2
  gilt: '#C9A24A', // printed matte gold
  moss: '#5E7A4C', // tree crowns
  farmland: '#A3A85A',
  ink: '#2E2520',
  cutEdge: '#3B2A1F',
  road: '#9E9385', // warm grey road strip
  water: '#7E8468', // Bagmati wash
  shadowDay: '#B98753',
  shadowDusk: '#9B6E8A',
  shadowNight: '#2B3556',
  hazeDay: '#E6D6BC',
  hazeGolden: '#C9A48C',
  hazeNight: '#3A4466',
} as const;

/** Night practicals: lit panes and lamp pools (spec LIGHT line). */
export const PRACTICALS = { shopBulb: '#FFD27A', butterLamp: '#FFB347', tiharString: '#FF9E5C' } as const;

/** The paper stock multiplied under prints and the ground: warm cream (never white). */
export const STOCK = '#F4F0E8';
