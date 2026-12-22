# Tribhuvan University (त्रिभुवन विश्वविद्यालय)

Tier C landmark on tile `x12_y13`: the Central Office of Tribhuvan University on the Kirtipur ridge, the main building of the campus. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, in the east block; x points east, z points south.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Terrace (the site) | `terrace` | the east and middle blocks with a strip round them, 75 m by 51 to 60 m | lid 0.45 over the anchor ground |
| East block, the front | `facade`, 15 bays, 3 storeys of 3.5, red and white (`pink`), a portico with a pediment over the middle 3 bays, end pavilions | 52 by 28, front to the east | 10.5; the portico 14 |
| Front stair | `plinth`, 8 m wide, rise 0.16, fitted to the ground | in front of the portico | from the ground to the lid |
| Middle block | `facade`, 11 bays, 3 storeys of 3.3, `pink` | 36 by 32.7, front to the north | 9.9 |
| West wing, north part | `facade`, 10 bays, 3 storeys of 3.2, `pink`, fitted to the ground (`fitTo: high`, `baseY` -0.77) | 32.35 by 28, front to the west | 9.6, on a stone skirt |
| West wing, south part | `facade`, 6 bays, 3 storeys of 3.2, `pink`, fitted to the ground (`fitTo: high`, `baseY` -0.907) | 19.15 by 28, front to the west | 9.6, on a stone skirt |

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Front | 3 storeys; white pilasters and cornices with red panels; a raised middle pavilion with a gable over 3 window bays; gabled bays towards both ends; tiled hip roofs | Commons photo TU building |
| Plan | One outline of about 95 m by 66 m: a west wing, a middle block and an east block | OpenStreetMap way 177616023 ("TU Central office") |
| Forecourt | The parking of the Central Office east of the building | OpenStreetMap way 954501489; the photo shows parked buses and motorbikes in front |

The sources give no heights. The recipe uses estimates from the photo, with a storey of about 3.5 m as the scale. The front to the east, onto the parking, is an estimate from the plan and the photo. The split of the outline into three blocks follows the satellite imagery.

## Terrace and ground

- The ground slopes down to the south-east. The tile flattens the terrain under the footprint to the anchor ground; the lid is 0.45 m over it, so that it clears a strip of terrain south of the middle block that is up to 0.37 m over the anchor ground.
- Outside the footprint the ground is up to 1.9 m over the anchor on the north and 3.9 m under it at the south-east corner; the terrace walls reach 5 m under the lid (`below`).
- The footprint leaves out a contour card 8 m high north-west of the middle block (the ridge top there is drawn as the next card layer). The north face of the middle block stands on the footprint's edge, next to that card. The footprint is not convex there; the terrace walls stand on it (no card corner more than 0.04 m outside the ring).
- The west wing is outside the footprint, on the ridge: the smooth ground under its plan is 1.52 m under to 3.88 m over the anchor ground. It is two fitted parts (`ground: "fit"`, `fitTo: "high"`) split at 6.5 m south of the anchor, so each stands on its own ground. The fit follows the smooth ground, but the page draws card layers, so each `baseY` sets the base just over the highest drawn ground along the part's walls (vertical rays on the terrain card, 0.3 m outside each wall, every 1 m). The stone skirt closes the rest. Heights over the anchor ground:

| Part | Smooth ground under the plan | Drawn ground along the walls | Base | Skirt foot |
|---|---|---|---|---|
| North part (z -25.85 to 6.5) | 0.30 to 3.88 | 0.03 to 3.06 (3.06 at the north face, 14.5 m east of the west face) | 3.11 | 0.30 under the lowest drawn ground on the west face |
| South part (z 6.5 to 25.65) | -1.62 to 1.36 | -1.57 to 0.39, and the terrace lid (0.45) on its east strip | 0.45, flush with the lid | 0.30 to 0.35 under the drawn ground on the west and south faces |

- No wall is buried: the highest drawn ground is 0.05 m under the north part's base and 0.06 m under the south part's. No base floats: a horizontal ray scan finds wall or skirt down to the drawn ground on every face. The only exception is the tile's own card step 11 m west of the wing's north-east corner, where the drawn ground drops from the slope to the flattened ground at the anchor height: the skirt stops 0.05 m under the anchor ground there, and the step face below it is the tile's.
- The tile build removes the whole OpenStreetMap outline (way 177616023): its middle is in the footprint. The three blocks replace it.

## Walk

The hero walks up the front stair (fitted to the ground, rise 0.16 m) to the portico. From the north lawn he walks onto the lid along the north side of the east block. The game moves the walker on the smooth ground model, which is up to 1.3 m over the lid at the north edge; his feet are drawn on the lid. He walks round the west wing on the slope, from its north-west corner down the west face to the south-west corner and along the south face; the terrace wall at the footprint's west edge (1.9 m) stops him south-east of the wing.

## Anchor

The anchor (27.6792842, 85.2937204) is in the east block. The point in `world/heroes/heroes.json` (27.6812, 85.29) is about 420 m to the west-north-west, in tile `x12_y14`, which issue #209 lists. The Central Office is in tile `x12_y13`, so `hero.json` uses that tile.

## Estimates (no source gives them)

- The storey heights, the portico and the pavilions, the plans of the three blocks inside the outline, and the front of the east block.

## Not built

- The tiled hip roofs. The facade kit has a flat roof under one cornice.
- The inner courts of the blocks.
- The round fountain with the statue in front of the building and the garden. The kit has no fountain and no statue.
- The other buildings of the campus: they are tile buildings.

## Check

```
bun run pipeline validate x12_y13
bun run pipeline validate --heroes tu-kirtipur
```
