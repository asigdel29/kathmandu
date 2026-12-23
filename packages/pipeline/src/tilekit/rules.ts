// The thresholds of the mechanical tile check, in one place. docs/runbooks/tile.md states the same numbers for curators.

/** Every limit the tile check applies. Lengths are metres, areas are square metres. */
export const RULES = {
  /** A footprint smaller than this can be removed without another reason. */
  removeUnderM2: 6,
  /** A small footprint below this area needs a manual decision if no other rule applies. */
  borderlineUnderM2: 12,
  /** Minimum separation of the wall crossings. The midpoint must clear each wall by half this distance. */
  crossingSpanM: 3,
  /** A carriageway away from the centreline must cover at least a quarter of a footprint. */
  carriagewayFraction: 0.25,
  /** Minimum overlap area, so that a small corner of a kiosk is not enough. */
  carriagewayM2: 3,
  /** A prop's `y` can differ from the terrain by this much. */
  terrainToleranceM: 0.3,
  /** A taxi or walker start keeps this distance from every wall. */
  spawnWallM: 1.2,
  /** A shrine keeps this distance from every wall. */
  shrineWallM: 2,
  /** A sign or an awning stands this far in front of a wall: nearest and farthest. */
  signBandM: [0.3, 0.6],
  /** A shrine keeps this distance from the centreline of every vehicle road. */
  shrineRoadM: 4.5,
  /** A shrine also keeps this distance from the edge of the carriageway, so a wide road asks for more room. */
  shrineKerbM: 1.5,
  /** Prayer flags keep this distance from the centreline of every vehicle road. */
  flagsRoadM: 3,
  /** The number of `taxi_spawn` props in a tile: fewest and most. */
  taxiSpawns: [2, 4],
  /** The number of `ped_spawn` props in a tile: fewest and most. */
  pedSpawns: [6, 10],
  /** With less vehicle road than this, the spawn counts are a warning. */
  shortRoadM: 150,
  /** The number of fact bullets in tile.md: fewest and most. */
  factBullets: [3, 6],
  /** The number of one-line mission ideas in tile.md: fewest and most. */
  missionHooks: [2, 3],
  /** The most words in one sentence of tile.md. */
  sentenceWords: 25,
  /** Only larger outlines with separate buildings inside qualify for a grounds review. */
  groundsOverM2: 3000,
  /** An approximate count in tile.md can differ from the features by this fraction (and always by 2). */
  aboutFraction: 0.1,
} as const;

/** Slack for values that the files round to two decimals. */
export const ROUNDING_M = 0.006;
