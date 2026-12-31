/**
 * Shared shapes of the live-aircraft feature: the proxy's response (apps/game/functions/api/flights.ts), the client
 * that polls it (LiveFlights.ts) and the paper planes that draw it.
 */

/** Tribhuvan International (VNKT), the reference point for arriving / departing / passing. */
export const KTM = { lat: 27.6966, lon: 85.3591 } as const;
/** Radius of the feeds' circle around KTM, nautical miles (the point endpoints take it as `dist`). */
export const FEED_RADIUS_NM = 45;

/** One aircraft as the proxy returns it. Units follow the ADS-B feeds: feet, knots, feet per minute, degrees, seconds. */
export interface FeedAircraft {
  hex: string;
  /** Callsign, trimmed (may be empty). */
  flight: string;
  /** Registration. */
  r?: string;
  /** ICAO type designator (A320, AT72, B06 ...). */
  t?: string;
  lat: number;
  lon: number;
  /** Barometric altitude in feet, or the string `ground`. */
  alt_baro: number | 'ground';
  /** Ground speed, knots. */
  gs?: number;
  /** Track over the ground, degrees true. */
  track?: number;
  /** Vertical rate, feet per minute. */
  baro_rate?: number;
  /** Seconds since the position was last updated, at `now`. */
  seen_pos?: number;
  /** ADS-B emitter category (A1..A7, B..); A7 is a rotorcraft. Only some feeds carry it. */
  category?: string;
}

/** The proxy's JSON body. `now` is epoch milliseconds on the server's clock; `source` names the feed that answered; `age` is how many seconds ago it did. */
export interface FlightsResponse {
  now: number;
  ac: FeedAircraft[];
  source?: 'adsb.lol' | 'adsb.fi';
  age?: number;
}
