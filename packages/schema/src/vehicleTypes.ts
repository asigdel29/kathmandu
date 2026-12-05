/**
 * The vehicle type names, without the schema library: the game's first frame reads URL parameters and the save against this list,
 * and must not carry the whole validator for it. `vehicle.ts` builds its enum from it.
 */
export const VEHICLE_TYPES = ['tempo', 'taxi', 'motorbike', 'micro', 'bus', 'truck', 'scooter', 'rickshaw', 'bolero', 'police', 'localbus', 'ebus', 'delivery', 'tractor'] as const;
export type VehicleKind = (typeof VEHICLE_TYPES)[number];
export const isVehicleType = (v: unknown): v is VehicleKind => typeof v === 'string' && (VEHICLE_TYPES as readonly string[]).includes(v);
