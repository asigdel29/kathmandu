/**
 * The street's dressing as one chunk: the props (poles, trees, shop fronts, clutter), the people's pigeons and dogs, the
 * words on boards and road names, the Tihar strings and the weather's paper (rain, mist). The first frame needs none of it,
 * so the game loads it once that frame is out (a test or a capture run loads it first); `main.ts` holds it as `street`.
 */
export { PropsRenderer } from '../world/PropsRenderer.ts';
export { StreetLife } from '../paper/life.ts';
export { WeatherPaper } from '../paper/weatherPaper.ts';
export { TiharStrings } from '../paper/tiharStrings.ts';
export { Signage } from '../paper/signage/Signage.ts';
export { RoadNames } from '../ui/RoadNames.ts';
