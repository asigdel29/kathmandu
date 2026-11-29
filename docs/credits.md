# Credits

Every asset that ships with the game is listed here with its source, author and licence. Map and terrain data attributions are in the README under "Data and credits".
Only CC0 sources (Poly Haven, Kenney, Quaternius, ambientCG) or CC-BY assets credited here are allowed. Code
vendored under an MIT licence is listed with its notice.

## Paper kit (`apps/game/src/paper/lib/*`, `apps/game/src/paper/lights.json`)

The paper look's plumbing (paper textures and material, printed cards, hinges and springs, the light rig, the
lens, sound and life helpers) is vendored unchanged from the papercraft kit by Shikhar, under the MIT licence.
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

## Props and street life (`apps/game/src/paper/props/`, `apps/game/src/paper/life.ts`)

Every prop (trees, streetlights, poles, awnings, shrines, carts, bikes and the rest), the pieces that stand with them
and the street's creatures are drawn procedurally in code as printed paper cards, with colours from
`apps/game/src/paper/palette.ts`. There are no model files, no third-party meshes, textures or photographs, so there is
nothing to attribute. They are covered by the repository's MIT licence; the card kit they are built with is credited
above.

## Audio

All sounds are released under the Creative Commons CC0 1.0 Universal public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required; the authors are listed here anyway. Files live in `apps/game/public/audio/`, mono MP3 at 96 kbps, 44.1 kHz. Freesound sounds were taken from the public high-quality preview of each page.

| File | Description | Source | Author | Licence | Changes |
|---|---|---|---|---|---|
| `ambience-market.mp3` | Old-core market murmur: an afternoon in Basantapur, Kathmandu, near Freak Street | https://freesound.org/people/__O/sounds/325899/ ("Durbar.wav") | __O | CC0 1.0 | 0–9 s excerpt, 8 s seamless loop (1 s crossfade), loudness normalised, mono |
| `ambience-traffic.mp3` | Suburb traffic hum: a traffic jam in Nepal | https://freesound.org/people/isohoo/sounds/501820/ ("traffic jam.wav") | isohoo | CC0 1.0 | 53.5–62.5 s excerpt, 8 s seamless loop (1 s crossfade), loudness normalised, mono |
| `ambience-wind.mp3` | Hills wind: wind in the bush on the top of Kitt Peak, Arizona | https://freesound.org/people/felix.blume/sounds/135193/ | felix.blume | CC0 1.0 | 37–46 s excerpt, 8 s seamless loop (1 s crossfade), loudness normalised, mono |
| `engine-loop.mp3` | Car engine loop; playback rate follows vehicle speed | https://opengameart.org/content/racing-car-engine-sound-loops (`loop_0.wav`) | domasx2 (cut from a public-domain pdsounds.org recording) | CC0 1.0 | loudness normalised, re-encoded |
| `horn.mp3` | Car horn, double honk | https://freesound.org/people/DeVern/sounds/349922/ ("Car Horn Honk.wav") | DeVern | CC0 1.0 | 1.42–3.10 s excerpt, short fades, loudness normalised, mono |
| `temple-bell.mp3` | Temple bell at the Pashupatinath old-age home, Kathmandu | https://freesound.org/people/pashupati_007/sounds/199901/ ("bell_rings.mp3") | pashupati_007 | CC0 1.0 | single strike from 11.0 s, 7 s with 2 s fade-out, loudness normalised |

## Vehicle models

No third-party models. `apps/game/public/models/vehicles/*.glb` (tempo, taxi, motorbike, micro, bus, truck) are original work, built by the Blender Python scripts in `tools/vehicles/` and released under the same licence as this repository. Shapes follow the vehicles seen on Kathmandu roads (Safa tempo, Maruti-style taxi, commuter motorbike, microbus, Sajha-style bus, Tata-style lorry); they carry no brand names, logos or text. Documented in `docs/vehicles.md`.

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

## Characters (`apps/game/public/models/characters/*.glb`)

Bodies and animation clips come from two Quaternius packs released under the Creative Commons CC0 1.0 Universal public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required; the author is listed here anyway. Both packs share one 65-bone humanoid skeleton, so the clips bind to the bodies by bone name. Everything else (clothes, skin tones, topi, skirts and tunics) is original work built by `tools/characters/build.py` (`sh tools/characters/fetch.sh <dir>` downloads the two packs; see `tools/characters/README.md`), covered by the repository's MIT licence.

| Asset | Source | Author | Licence | Changes |
|---|---|---|---|---|
| Base bodies (`Superhero_Male`, `Superhero_Female`) and the `Hair_Buzzed`, `Hair_SimpleParted`, `Hair_Beard`, `Hair_Long`, `Hair_Buns` meshes used by `player`, `ped_0`..`ped_3` | https://quaternius.itch.io/universal-base-characters (Universal Base Characters, Standard) | Quaternius | CC0 1.0 | slimmed torso, arms and legs; pedestrian bodies decimated to about 5.6k triangles; colour texture re-baked per variant at 1024² with new skin tone and clothes (the pack texture is only the source of the skin detail); normal and roughness maps dropped; hair recoloured and skinned to the head bone; scaled to 0.93 |
| Animation clips `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, `Jump_Start`, `Jump_Loop`, `Jump_Land`, `Sitting_Enter`, `Driving_Loop`, `Sitting_Idle_Loop` | https://quaternius.com/packs/universalanimationlibrary.html (Universal Animation Library, Standard; also https://opengameart.org/content/universal-animation-library) | Quaternius | CC0 1.0 | renamed to `idle`, `walk`, `run`, `sprint`, `jump_start`, `jump_loop`, `jump_land`, `enter`, `drive`, `sit`; resampled by the glTF exporter; the pedestrian models carry `idle` and `walk` only |
