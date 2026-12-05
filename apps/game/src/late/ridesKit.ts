/**
 * Sail and Fly as one chunk: the water the boats row on, the boats, the pigeon and the paraglider, the perches and the
 * flock on them, the thermals. Loaded after the first frame (or when a ride is asked for first); `main.ts` holds it as `rides`.
 */
export { WaterField } from '../sail/waterField.ts';
export { SAIL_VIEW, SailSession } from '../sail/SailSession.ts';
export { findShore } from '../sail/shore.ts';
export { FLIGHT_VIEW, GliderSession, PigeonSession } from '../fly/FlightSession.ts';
export { PerchField } from '../fly/flight.ts';
export { perchesFromRoofs, perchesFromTemple } from '../fly/perches.ts';
export { Pigeons } from '../fly/Pigeons.ts';
export { preparePigeon } from '../fly/paperFlyers.ts';
export { makeSky } from '../fly/sky.ts';
export { seededThermals } from '../fly/thermals.ts';
export { downhillYaw, GLIDE_LAUNCHES, launchXZ, SAIL_LAUNCHES, waterStart } from '../modes/launches.ts';
