# Live aircraft over the valley

Real arrivals, departures and overflights near Tribhuvan International (VNKT, KTM) as paper planes. Sources and
licences: `docs/credits.md`. Look: `docs/paper-spec.md`.

## The feed: `GET /api/flights`

`apps/game/functions/api/flights.ts`, a Cloudflare Pages Function. It asks, in order, adsb.lol
(`/v2/point/27.6966/85.3591/45`), adsb.fi (`/api/v2/lat/27.6966/lon/85.3591/dist/45`) and OpenSky (`states/all`, bbox
27.2..28.2 N, 84.9..85.8 E), each with a 6 s timeout, and returns the first answer in one shape:

```json
{ "now": 1796049734067, "source": "adsb.lol",
  "ac": [{ "hex": "70aea9", "flight": "BHA808", "r": "9N-AJL", "t": "AT75", "lat": 27.5286, "lon": 85.2825,
           "alt_baro": 8900, "gs": 136, "track": 20.7, "baro_rate": -640, "seen_pos": 0 }] }
```

`alt_baro` is feet or `"ground"`, `gs` knots, `baro_rate` ft/min. The answer is stored with the Cache API for 10 s, so
every player shares one upstream request (`Cache-Control: public, max-age=10`, `X-Flights-Cache: HIT | MISS`). When
every source fails the function answers 502 with `Cache-Control: no-store`.

### Running it locally

```sh
bun run dev                                                  # Vite serves /api/flights from the same module
bun run build:app && cd apps/game && bunx wrangler pages dev dist --port 8788   # the Pages runtime itself
curl -i http://localhost:8788/api/flights                    # twice: the second answer says X-Flights-Cache: HIT
```

## The client: `apps/game/src/air/`

| File | What it does |
|---|---|
| `LiveFlights.ts` | polling (8 s when following a plane, 20 s normally, 45 s idle or hidden, back-off doubling to 120 s on failure), the aircraft store, route lookups (at most 2 in flight, cached) |
| `deadReckoning.ts` | position, ground speed, track and vertical rate carried forward from the last fix; each new fix is blended in over 4 s |
| `classify.ts` | ICAO type to airliner / turboprop / helicopter, wingspan, airline prefix, arriving / departing / passing |
| `airfield.ts`, `tia.ts` | the aerodrome as printed sheets on the terrain and the terminals and tower as folded cards; ground traffic snaps to the runway, taxiways and aprons |
| `paperPlane.ts`, `livery.ts` | the paper planes: box-fold fuselage, card wings, tail and engines, a printed livery per airline prefix |
| `tags.ts` | the paper tags (airline, callsign, route, altitude), hidden when the camera is above 12 km, and the feed-health tag |
| `AirTraffic.ts` | wires it to the scene on the game clock |

`?flights=fixtures/flights-tia.json` plays a recorded response instead of the live feed (for captures: the planes
and their routes are the same on every run). `?air=0` and `?air=1` set the "Air traffic" layer; the layers card opens
with `L` or the Layers tag.

## Data

`tools/tia/extract.ts` rebuilds `src/air/tia.json` and the fence, `src/air/aerodrome.json`, from `data/raw/valley.geojsonl`
(`bun tools/tia/extract.ts`). `tools/tia/make-fixture.ts` writes the capture fixture.
