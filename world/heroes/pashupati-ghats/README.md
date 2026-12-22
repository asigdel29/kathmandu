# Pashupati Ghats (पशुपति घाट)

Tier B landmark: the stone steps and cremation platforms of Arya Ghat on the west bank of the Bagmati, south of the Pashupatinath temple. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the OpenStreetMap outline of Arya Ghat (way 80913711); x points east, z points south. The bank runs from north-north-east to south-south-west, at 13.7° from north.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Ghat steps and paving (the site) | `page` with a `river` line | a strip 8.5 m wide and 86 m long along the bank, from the water's edge to the lane | on the ground |
| Cremation platforms, 5 | 4 `plinth` parts each: two back-to-back one-step stairs per level, 2 levels | 5.0 by 5.0 at the foot, 3.6 by 3.6 at the top | 0.42 |
| Small shrines, 3 | `shikhara`, no corner towers, a gilt top, a podium of 2 levels | 1.6 square, 3.2 square at the podium foot | 4.5 over the podium |

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Place | Arya Ghat, a strip about 3.5 m wide and 87 m long on the west bank | OpenStreetMap way 80913711 |
| Bank and river | The Bagmati, about 20 m wide here; the west bank line of the water | OpenStreetMap ways 751466756 (water area) and 751466758 (centreline) |
| Form | Stone steps down to the water, square raised platforms at the water's edge for the pyres, small stone shrines along the top of the steps | the photos in `references` |

## Ghat steps, platforms and shrines

- **Ghat steps**: the site page prints them: the kit's river line draws three stepped stone bands beside the water (10 m to 15 m from the line). The line is 10 m east of the bank, parallel to it, so the bands lie on the bank and the water's edge is the bank of the OpenStreetMap water area. The page ends 0.5 m past the bank; the tile's own water is the river beyond it.
- **Platforms**: each is two levels of 0.21 m (a `plinth` of one step, the highest rise the schema allows). A level is a pair of one-step stairs back to back, one climbing toward the river and one away from it, so the level is closed on all four sides and has steps on its land and river faces. The lower level is 5.0 m square, the upper 3.6 m. Each platform stands with its middle 1 m east of the bank, so it juts 3.5 m over the water.
- **Shrines**: three small stone shikharas of 4.5 m on two podium levels of 0.25 m, 5.8 m west of the bank, between the platforms. Each is a fitted part (`ground: "fit"`, `fitTo: "high"`).

## Frame and ground

- The anchor (27.709213, 85.348397) is the middle of the outline of Arya Ghat. It is on tile `x19_y17`, 81 m from its north edge; the issue card names `x19_y18`, the tile of the point in `world/heroes/heroes.json` (27.7105, 85.3479). That point is in the Pashupatinath temple court, about 160 m north-west of the ghat. The file is outside this card's paths.
- The footprint stays south and west of the footprint of `pashupatinath` (13.6 m clear at the nearest point), and 0.5 m east of the tile buildings on the lane. A vertical ray scan on a 0.5 m grid over the footprint (2,923 points) hits no tile building.
- The ground is nearly flat across the bank and falls 2.1 m from north to south along it. The platforms stand at a fixed height each (`baseY`, no ground fit, so both stairs of a level stand at the same height): 0.02 m under the lowest smooth ground under the 5.0 m plan, so no platform floats. The smooth ground under each plan (over the anchor), and the base:

| Platform | Middle | Lowest | Highest | Base |
|---|---|---|---|---|
| 1 | (10.09, -31.76) | -0.023 | 0.251 | -0.043 |
| 2 | (6.44, -16.76) | 0.211 | 0.484 | 0.191 |
| 3 | (2.79, -1.76) | -0.179 | 0.240 | -0.199 |
| 4 | (-0.86, 13.24) | -0.953 | -0.583 | -0.973 |
| 5 | (-4.50, 28.24) | -1.648 | -1.381 | -1.668 |

  Where the ground is high (the land side of platforms 2 and 3), the lower level is in the ground. The full height shows on the river side.
- Over two points on the bank (about 7, -24) the terrain card stands up to 0.02 m over the page.

## Estimates (no source gives them)

- The platform size and height, the number of levels, and how far they jut over the water.
- The shrines: their number, place, size and height.

## Not built

- Steps that go down below the ground to the water. The ground is the smooth heightfield and the river is printed at its height, so the ghat steps are printed on the page and the platforms stand up from it.
- The pyres, the smoke, the stone ramps, the bridges and the buildings of the electric crematorium. The kit has no piece for them.
- The white shrines on the east bank. They are in the footprint of `pashupatinath`.

## Check

```
bun run pipeline validate x19_y17
bun run pipeline validate --heroes pashupati-ghats
```
