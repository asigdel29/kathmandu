# Tribhuvan Airport (त्रिभुवन विमानस्थल)

Tier B landmark on tile `x20_y16`. The recipe `paper.json` builds the International Terminal from the landmark kit (`ensemble` of `facade` parts on a `terrace`). There is no model file. The sources are in `hero.json` `references`.

The runway, the taxiways and the aprons are not part of this recipe. The game draws them from OpenStreetMap (`apps/game/src/air/tia.json`).

## From the references

- **Date**: the terminal building was completed in 1989 and inaugurated on 18 February 1990 (Wikipedia, CAAN airport guide). The control tower and operations building were completed in 1987 (CAAN airport guide).
- **Style**: a Canadian consortium designed the terminal "to reflect Nepali architecture theme"; the outside is brick masonry (The Himalayan Times).
- **Form** (Commons photographs `2009-03_Kathmandu_10.jpg` and `Arrived_Tribhuvan_International_Airport_-_panoramio.jpg`): a red-brick hall under a large stepped brick roof that steps down on every side (a hipped roof of terraces), a row of arched vaults along the land-side front, a three-storey brick block with bands of windows to the north, and a pale concrete control tower behind that block.
- **Plan**: the OpenStreetMap outlines. The terminal (way 327224048, `building:colour=brown`, `height=5`) has a land-side front 182.7 m long that runs 22° east of north and faces west-north-west. The drop-off canopy in front of it (way 1034702531, `height=6.5`) is 17.7 m deep. The operations block (way 211751537, `building:levels=3`, `building:material=brick`) stands north of the terminal, 10 m back from its front, with a round notch in its back wall.

## Parts

Sizes in metres, in the hero frame: the origin is the middle of the terminal front, x runs along the front toward the south-south-west, z points out of the front (west-north-west). The terminal stands at z < 0.

| Part | Kit | Plan | Height over the terrace |
|---|---|---|---|
| Terrace (the site) | `terrace` | the footprint: hall, wings, operations block, and the kerb in front | lid 2.2 over the anchor |
| Hall | `facade`, 24 bays, 1 storey, arcade | 182.7 by 69 | 6.5, 7.2 with the cornice |
| Stepped roof | 7 `facade` blocks on the hall, each 3.5 m in on every side and 1.5 m higher | 175.7 by 62 to 133.7 by 20 | 8.7 to 17.7 |
| Airside wings | 4 `facade` blocks, 2 storeys of 4.5 | the back and end parts of the outline | 9.7 |
| Link to the operations block | `facade`, 2 storeys of 4.5 | 23.8 by 16 | 9.7 |
| Operations block | `facade`, 3 storeys of 4.2, brick | 38 by 16 | 13.3 |
| Control tower | `facade`, 4 storeys of 6.2, white | 7 by 7 | 25.5 |
| Front stair | `plinth`, fitted to the ground: 46 steps of 0.16 by 0.32 | 12 wide, 14.7 long | 2.2 (7.4 over the car park at its foot) |

Figures from a source:

- The plan of every part, the length of the front (182.7 m) and the depth of the kerb (17.7 m): the OpenStreetMap outlines.
- The ground storey of the hall at 6.5 m: the height of the canopy outline (way 1034702531).
- Brick walls: the outline tags, The Himalayan Times and the photographs. Three storeys of the operations block: its outline.
- The arcade of the front, the stepped roof that steps down on all four sides, the tower behind the operations block: the photographs.

Estimates (no source gives them):

- **Roof tiers**: the photographs show about nine rows of steps from the canopy to the ridge. The recipe builds 7 steps.
- **Roof pitch**: 1.5 m of rise for 3.5 m of step, about 23°, read from the photographs. The ridge stands 17.7 m over the kerb.
- **Plinth steps**: the real kerb is a drive at the level of the car park; there is no stair. The stair follows from the terrace height (see Frame).
- The storey heights of the wings, the operations block and the tower. The tower stands in the round notch of the operations block outline.
- The airside wings are simplified to four rectangles on the outline.

## How the kit builds the roof

The `facade` kit has a flat cornice only. The stepped roof is a stack of 7 brick `facade` blocks on the hall, one inside the other. Each block stands 1.5 m over the one around it, so its top storey and its cornice are the riser of one step and its lid is the tread. The window print on each riser reads as the slots in the real steps.

## Frame

- The anchor is the middle of the terminal front (27.6993705, 85.3562539). `rotationDeg` is 112, so the front faces 22° north of west, as the OpenStreetMap outline does.
- **The anchor moves.** The point in `world/heroes/heroes.json` (27.6966, 85.3591) is on the airfield, about 415 m south-east of the terminal. A separate change moves it to the anchor.
- The footprint is the plan of the parts plus the kerb (the canopy outline). The OpenStreetMap terminal, canopy and operations block have their centres inside it, so the tile build drops them (624 to 621 buildings). The Arrivals hall (way 327212841) stays a tile building.
- The terrain grid under the terminal is not level. It rises 8.4 m from the front to the middle of the hall and falls 9 m toward the south-west end. On the kerb it is at most 1.4 m over the anchor.
- The lid is 2.2 m over the anchor: over the highest ground of the kerb, with a margin for the terrain mesh. Higher ground under the hall stays inside the closed brick blocks.
- The car park falls away from the front, so the front wall of the kerb is 2.6 m to 10.2 m high (highest at the south-south-west end) and the stair is long. The real kerb is at road level.
- The ground behind the hall, between the wings, rises up to 5.6 m over the lid outside the footprint. It covers the foot of the back wall there.

## Not built

- The open vaults of the canopy: the arcade of the hall front prints them.
- The cab and the antennas of the control tower: the kit has no roof figure.
- The Domestic Terminal, the hangars and the airside buildings.

## Check

```
bun run pipeline validate x20_y16
bun run pipeline validate --heroes tribhuvan-airport
```
