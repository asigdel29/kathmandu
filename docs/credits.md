# Credits

Every asset that ships with the game is listed here with its source, author and licence. Map and terrain data attributions are in the README under "Data and credits".
Only CC0 sources (Poly Haven, Kenney, Quaternius, ambientCG) or CC-BY assets credited here are allowed. Code
vendored under an MIT licence is listed with its notice.

## Paper kit (`apps/game/src/paper/lib/*`, `apps/game/src/paper/lights.json`, `tools/look/kit/*`)

The paper look's plumbing (paper textures and material, printed cards, hinges and springs, the light rig, the
lens, sound and life helpers) is vendored from the papercraft kit by Shikhar, under the MIT licence, with one addition: `prismFold` takes a `back` option (the inner face of its walls: kraft by default, `'mirror'` for a printed inside) and the type file says so.
The look gate's capture and measure scripts (`tools/look/kit/capture.py`, `tools/look/kit/measure.py`) are vendored
from the same kit, unchanged, under the same notice.
Everything the camera sees (outlines, prints, palette, moods) is designed in `apps/game/src/paper/` for this
project against `docs/paper-spec.md`.

```
MIT License

Copyright (c) 2026 Shikhar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Interface type

The HUD and menus use system font stacks only (`docs/paper-spec.md`, Interface motion): Georgia for Latin and
Noto Sans Devanagari, Kohinoor Devanagari, Devanagari Sangam MN, Nirmala UI, Mukta or Lohit Devanagari for Devanagari,
whichever the player's system has. No font file ships with the game, so nothing is listed here.

## Building footprints

The footprints of the valley's buildings come from three sets, merged by `bun run pipeline ingest` (rules in `docs/contracts.md` sections 8 and 10). Raw downloads stay out of the repository (`data/raw/`, with sha256 values in `buildings-manifest.json`); what ships is the derived geometry in the tile files.

| Set | Source | Author | Licence | Changes |
|---|---|---|---|---|
| OpenStreetMap | https://www.openstreetmap.org/copyright | OpenStreetMap contributors | ODbL 1.0 | clipped to the valley; heights from `height` and `building:levels` |
| Overture Maps, `buildings` theme, release 2026-11-18.0 | https://overturemaps.org/ ; attribution page: https://docs.overturemaps.org/attribution/ | Overture Maps Foundation and its data contributors (including OpenStreetMap contributors) | ODbL 1.0 and CDLA-Permissive-2.0, per record | added where no OpenStreetMap footprint overlaps; snapped to 0.5 m and simplified; height or storeys kept when given |
| Google Open Buildings v3 | https://sites.research.google/gr/open-buildings/ | Google Research | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) | added where nothing else overlaps; 12 to 900 m² only; snapped to 0.5 m and simplified; heights guessed from the zone |

About card text (rendered by the paper UI): "Buildings: © OpenStreetMap contributors (ODbL), Overture Maps Foundation (ODbL and CDLA-Permissive-2.0), Google Open Buildings v3 (CC BY 4.0)."

## Shop boards, bus stops, place tags and road names (`packages/pipeline/src/signage/`, `apps/game/src/paper/signage/`, `apps/game/src/ui/RoadNames.ts`)

| Source | Link | Attribution | Licence | Used as |
|---|---|---|---|---|
| OpenStreetMap | https://www.openstreetmap.org/copyright | OpenStreetMap contributors | ODbL 1.0 | `name`, `name:ne` and `name:en` of `shop=*`, `craft=*`, `amenity=cafe\|restaurant\|pharmacy\|bank` features (shop boards); `highway=bus_stop`, `public_transport=platform` and `route=bus` relations with their `ref` (stop discs); `place=*` nodes (place tags); named `highway=trunk\|primary\|secondary` ways (road names on the HUD) |

Only the names and route numbers are taken, as text, and printed as paper pieces; no logos, no map imagery. The cut files are
derived data (`data/signage/<id>.json`, `shops.json`, `stops.json`, `labels.json` per tile) and stay under the ODbL: the
About card's line above covers them. The letters are set in the player's system fonts (Georgia for Latin, the
Devanagari stack of the interface for Devanagari) onto canvases at run time; no font file ships.

## Props and street life (`apps/game/src/paper/props/`, `apps/game/src/paper/life.ts`)

Every prop (trees, streetlights, poles, awnings, shrines, carts, bikes and the rest), the pieces that stand with them
and the street's creatures are drawn procedurally in code as printed paper cards, with colours from
`apps/game/src/paper/palette.ts`. There are no model files, no third-party meshes, textures or photographs, so there is
nothing to attribute. They are covered by the repository's MIT licence; the card kit they are built with is credited
above.

## Far range terrain (`packages/pipeline/src/range/`, `data/v1/range/`)

The coarse terrain of the far range (the sky card and the Himalaya) and the names and heights of the peaks come from two open sources, built by `bun run pipeline range` into `data/v1/range/` (`docs/contracts.md` section 10). Only numbers are kept: heights on a grid, and for each peak its elevation and position.

| Set | Link | Attribution | Licence | Used as |
|---|---|---|---|---|
| Terrain: Mapzen/AWS Terrain Tiles (terrarium) | https://registry.opendata.aws/terrain-tiles/ ; source data credits per https://github.com/tilezen/joerd/blob/master/docs/attribution.md | Mapzen, SRTM, NASA, USGS, ESA/GMTED and others, as listed in the attribution page | Open data on the AWS Open Data registry | heights for the two rings of the far range (zoom 9 and 8 tiles, sampled to 500 m and 1.5 km) |
| OpenStreetMap | https://www.openstreetmap.org/copyright | OpenStreetMap contributors | ODbL 1.0 | `natural=peak` nodes: elevation (`ele`) and position of the named peaks |

The peak names are written by the game, in English and Devanagari, from `packages/pipeline/src/range/peaks.ts`; the OpenStreetMap name tags are not used. OpenStreetMap data is ODbL; the peak heights are credited to OpenStreetMap contributors in the table above.

## Audio

All sounds are released under the Creative Commons CC0 1.0 Universal public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required; the authors are listed here anyway. The one recording left lives in `apps/game/public/audio/`, mono MP3 at 96 kbps, 44.1 kHz, taken from the public high-quality preview of its Freesound page.

| File | Description | Source | Author | Licence | Changes |
|---|---|---|---|---|---|
| `horn.mp3` | Car horn, double honk | https://freesound.org/people/DeVern/sounds/349922/ ("Car Horn Honk.wav") | DeVern | CC0 1.0 | 1.42–3.10 s excerpt, short fades, loudness normalised, mono |

Everything else you hear is synthesised in code at run time and ships no recordings: the paper flaps, footsteps, driving
rumble and pigeon wings (`apps/game/src/audio/`, on the kit's paper-sound synthesis), the felt piano and its hall, and the
temple bell (the kit's music synthesis). The score is generated in the Bhupali scale (Sa Re Ga Pa Dha) from a seed.

## Vehicles

No third-party models. The fourteen vehicle types are paper constructions in `apps/game/src/vehicles/`, drawn with the vendored kit and documented in `docs/vehicles.md`; they carry no brand names, logos or text.

## Sail and Fly data

No third-party models, images or code. The boats (`apps/game/src/sail/`), the pigeon, the paraglider and the cloud puffs
(`apps/game/src/fly/`) are paper constructions drawn with the vendored kit, and the maths (rowing, current, thermals,
ridge lift) is written for this project. The data they read is already credited above:

| Data | Source | Author | Licence | Use |
|---|---|---|---|---|
| Water polygons (the Bagmati, the Bishnumati, Taudaha, Rani Pokhari) | https://www.openstreetmap.org/copyright | OpenStreetMap contributors | ODbL 1.0 | the tiles' water triangles are the boats' water: where they may float and the way a river runs |
| Terrain heights | https://registry.opendata.aws/terrain-tiles/ | Terrain Tiles on AWS (Mapzen and the sources it lists) | per the registry page | the slope under a glider: ridge lift on faces that look at the sun, the launch heading, landing |
| Launch and ghat positions (Chandragiri, Phulchowki, Nagarkot; Pashupatinath, Tilganga and Teku ghats, Tankeshwor, Rani Pokhari, the Taudaha shore) | public place coordinates, rounded to four decimals | OpenStreetMap contributors | ODbL 1.0 | where a launch picker places the player |

## Facade textures

PBR texture sets from Poly Haven, released under the Creative Commons CC0 1.0 Universal public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required; the authors are listed here anyway. Files live in `apps/game/public/textures/facades/`: per building style one `<style>_diff.jpg` (colour, 1024², JPEG), `<style>_nor.jpg` (tangent-space normal, OpenGL convention) and `<style>_rough.jpg` (roughness, 512²). All three come from the 1k JPG downloads of the listed set. The facade material tints the colour map per style; the flat roofs of every style reuse the `rcc_unfinished` set.

| Style | Source | Author | Licence | Changes |
|---|---|---|---|---|
| `newari_brick` | https://polyhaven.com/a/brick_wall_006 (Brick Wall 006) | Jan Burghardt | CC0 1.0 | re-encoded JPEG, roughness map halved to 512² |
| `rcc_plaster_white` | https://polyhaven.com/a/white_stucco (White Stucco) | Amal Kumar | CC0 1.0 | re-encoded JPEG, roughness map halved to 512² |
| `rcc_plaster_pastel` | https://polyhaven.com/a/painted_plaster_wall (Painted Plaster Wall) | Amal Kumar | CC0 1.0 | re-encoded JPEG, roughness map halved to 512²; tinted per style at runtime |
| `rcc_unfinished` | https://polyhaven.com/a/concrete_layers_02 (Concrete Layers 02) | Rob Tuytel | CC0 1.0 | re-encoded JPEG, roughness map halved to 512² |
| `commercial_glass` | https://polyhaven.com/a/rectangular_facade_tiles (Rectangular Facade Tiles) | Charlotte Baglioni | CC0 1.0 | re-encoded JPEG, roughness map halved to 512²; tinted blue at runtime |
| `tin_shed` | https://polyhaven.com/a/corrugated_iron (Corrugated Iron) | Dimitrios Savva, Jenelle van Heerden | CC0 1.0 | re-encoded JPEG, roughness map halved to 512²; tinted blue at runtime |
| `temple_brick` | https://polyhaven.com/a/church_bricks_02 (Church Bricks 02) | Rob Tuytel | CC0 1.0 | colour map converted from PNG to JPEG, re-encoded JPEG, roughness map halved to 512² |
| `institutional` | https://polyhaven.com/a/beige_wall_001 (Beige Wall 001) | Dimitrios Savva, Rico Cilliers | CC0 1.0 | re-encoded JPEG, roughness map halved to 512²; tinted per style at runtime |
| `tile_roof` | https://polyhaven.com/a/clay_roof_tiles_03 (Clay Roof Tiles 03) | Amal Kumar | CC0 1.0 | re-encoded JPEG, roughness map halved to 512² |

## Ground textures

Surface photographs from Poly Haven, released under the Creative Commons CC0 1.0 Universal public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required; the authors are listed here anyway. Files live in `apps/game/public/textures/`; each is the 1k (1024 × 1024) diffuse map, re-encoded as progressive JPEG at quality 84. They are sampled in `apps/game/src/materials/terrain.ts` and `road.ts`.

| File | Used for | Source | Author | Licence |
|---|---|---|---|---|
| `terrain-dust.jpg` | dusty valley ground (default) | https://polyhaven.com/a/dry_ground_01 | Rob Tuytel | CC0 1.0 |
| `terrain-grass.jpg` | grass, parks, scrub | https://polyhaven.com/a/rocky_terrain_02 | Amal Kumar | CC0 1.0 |
| `terrain-farm.jpg` | farmland | https://polyhaven.com/a/farm_soil | Amal Kumar | CC0 1.0 |
| `terrain-forest.jpg` | forest floor | https://polyhaven.com/a/forest_ground_04 | Rob Tuytel (photography, processing), Rico Cilliers (minor adjustment) | CC0 1.0 |
| `terrain-rock.jpg` | slopes steeper than 35° | https://polyhaven.com/a/rock_face_03 | Dario Barresi (photography), Rico Cilliers (processing) | CC0 1.0 |
| `road-asphalt.jpg` | asphalt roads | https://polyhaven.com/a/asphalt_02 | Rob Tuytel | CC0 1.0 |
| `road-dirt.jpg` | unpaved roads, paths outside the `*-core` zones | https://polyhaven.com/a/dirt_floor | eye-candy.xyz | CC0 1.0 |
| `road-cobble.jpg` | paths in the `*-core` zones | https://polyhaven.com/a/cobblestone_floor_01 | Rob Tuytel | CC0 1.0 |

## Characters

No third-party models. The hero, the pedestrians and the drivers are paper puppets drawn in code (`apps/game/src/paper/figures.ts`, `puppet.ts`) with the vendored kit; they carry no brand names, logos or text.

## Transit and places

Bus routes, bus stops and named places (restaurants, momo shops, neighbourhoods, landmarks) come from OpenStreetMap, © OpenStreetMap contributors, available under the Open Database License 1.0 (https://www.openstreetmap.org/copyright). `bun run pipeline transit` keeps the `type=route` relations with `route=bus` or `route=trolleybus` and their member ways and stop nodes, the `highway=bus_stop` and `public_transport` nodes, and the named features listed in `docs/contracts.md` section 14; each place keeps its OpenStreetMap id, its name in Latin script and in Devanagari where mapped, a kind and its position. Routes are re-ordered and cut per tile; stops and places are not otherwise changed. The data ships as the per-tile `transit.json` and `places.json` and stays under the ODbL.

The activities are an original design (taxi meter and haggling, momo delivery, bus route, ride share); the fare tariff in `apps/game/src/activities/taxi.json` is a toy in the shape of the Kathmandu meter, with its sources named in the file.

## Weather, air quality and the sun

| Data | Source | Author | Licence | Use |
|---|---|---|---|---|
| Current weather (temperature, cloud cover, precipitation, weather code, visibility, wind, day flag) | https://open-meteo.com/ , forecast API `https://api.open-meteo.com/v1/forecast` | Open-Meteo.com | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), no key | polled every 10 minutes while the game is on Live weather; read by `apps/game/src/weather/` |
| Current air quality (PM2.5, US AQI) | https://open-meteo.com/en/docs/air-quality-api , `https://air-quality-api.open-meteo.com/v1/air-quality` | Open-Meteo.com | CC BY 4.0 | polled every 30 minutes; sets the paper haze |

Nothing from these services is stored or redistributed; the numbers move the paper light, haze, rain, mist and sway. The sky card
(HUD cloud button) carries the line "Weather and air: Open-Meteo.com (CC BY 4.0)."

The sun's position and the day's sunrise and sunset (`apps/game/src/world/sun.ts`) come from the NOAA general solar position
equations (equation of time, declination, hour angle), a published public formula set implemented here from the equations; no code
or data file is taken from anywhere. The Tihar dates (`apps/game/src/weather/tihar.ts`) are Laxmi Puja per year from the published
Nepali calendar, 2026 to 2032.

## Live aircraft feeds (`apps/game/functions/api/flights.ts`, `apps/game/src/air/`)

Aircraft positions are read at play time through the game's own `/api/flights` function, which asks one public
ADS-B source after another and caches the answer for 10 s. Nothing is bundled; no key is used. Callsign routes come
from the public route lookup named below, at most two requests in flight, cached in the player's browser session.

| Source | Used for | Terms |
|---|---|---|
| adsb.lol (https://api.adsb.lol), community ADS-B network | first source: aircraft within 45 NM of Tribhuvan | open data (ODbL 1.0), no key |
| adsb.fi open data (https://opendata.adsb.fi) | second source when the first does not answer | open data for non-commercial use, no key |
| OpenSky Network (https://opensky-network.org) | last source (`states/all` with a bounding box) | research and non-commercial use, credit "The OpenSky Network, https://opensky-network.org" |
| adsbdb (https://api.adsbdb.com) | callsign to route (from, to, airline name) | free public API, no key |

Aerodrome geometry (runway 02/20, taxiways, aprons, terminals, tower, gates) is derived from OpenStreetMap
(https://www.openstreetmap.org/copyright, ODbL 1.0, OpenStreetMap contributors) by `tools/tia/extract.ts` into
`apps/game/src/air/tia.json`. The airline colours in `apps/game/src/air/livery.ts` are plain colours and printed names;
no logo or trademark artwork ships.
