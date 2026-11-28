/**
 * Night practicals: the streetlight pools. Light moods (key, fill, sky, shadow tint, haze) live in paper/moods.ts;
 * this file only holds the lamp pool constants StreetLights and PropsRenderer share.
 */

/** One PointLight per streetlight within this radius of the player, nearest first. */
export const LAMP_RADIUS_M = 60;
/** Hard cap on live PointLights. */
export const LAMP_MAX_LIGHTS = 24;
/** PointLight reach and falloff. */
export const LAMP_DISTANCE_M = 18;
export const LAMP_DECAY = 2;
/** Candela of a lit streetlight at full night (the mood's `lamp` multiplies it). */
export const LAMP_INTENSITY = 220;
/** The spec's shop-bulb warm (docs/paper-spec.md, LIGHT line). */
export const LAMP_COLOR = 0xffd27a;
/** Height of the lamp head above the pole base (matches the placeholder streetlight model), metres, and its sideways reach. */
export const LAMP_HEAD_HEIGHT_M = 6.8;
export const LAMP_HEAD_REACH_M = 0.25;
/** Lamp multiplier above which the pool lights are on; below it they are hidden (no per-fragment cost by day). */
export const LAMP_ON_NIGHT = 0.05;
/** How often the nearest-lamp set is recomputed, seconds. */
export const LAMP_REFRESH_S = 0.25;
