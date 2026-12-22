# Tundikhel (टुँडिखेल)

Tier B landmark on tile `x15_y17`. The recipe `paper.json` builds the Khula Manch stage at the north end of Tundikhel from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## What it is

Tundikhel is the long open ground in the middle of the city, between Ratna Park in the north and Shahid Gate in the south (Wikipedia). Its north end, the Khula Manch ("open stage"), is the ground of the big public meetings (photo of April 1990 on Wikimedia Commons). The grass and the paths of the ground are the tile's own print. The hero is the stage that gives the Khula Manch its name: a raised platform on the south side of the ground, facing north over it, with a white shell over its back.

## From the references

- **Stage plan**: 23.4 m by 6.7 m, turned 6.8 degrees from east-west (OpenStreetMap way 195516754). Aerial imagery shows a white curved roof over it, open to the north.
- **Ground**: the Khula Manch ground north of the stage is 220 m by 150 m (OpenStreetMap way 81148060). The parade ground and the stands of the Sainik Manch are south of a row of trees behind the stage.
- The sources give no heights. The platform height (1.0 m over the anchor), the back wall (4.4 m) and the hood are estimates from the 1990 photo, with the people as the scale.

## Parts

All heights are over the stage floor.

| Part | Kit | Size (m) |
|---|---|---|
| Stage platform (the `terrace` site) | site | 23.4 by 6.7, floor 1.0 over the anchor, stone walls 3.0 deep |
| Back wall, seven round arches | `facade` | 22.2 long, 1.0 deep, 4.4 high, cornice to 5.1 |
| Hood over the back of the stage | `facade`, raised 4.4 | 23.0 by 3.2, 1.1 high |
| Stair, middle of the front | `plinth`, fitted to the ground | 4.0 wide, rise 0.16, tread 0.4 |

## Limits of the kit

- No curved shell. The white shell is a flat hood with a cornice over the back half of the stage.
- No open canopy: the walk takes a part's plan as a wall from the ground up to its top, so a roof on columns over the whole stage closes the stage to the hero. The hood stops 3.4 m short of the front edge, and the front of the stage is open to walk on.

## Ground

The smooth ground falls 1.4 m from the south-west corner of the stage to the north-east (world y 5.88 to 4.46; anchor 5.24). The floor, at 6.24, is 0.36 m over the highest of it. North of the stage the tile prints the ground on the smooth heightfield (about 4.5 to 4.8 along the front edge). Behind the stage the tile draws the tree belt as a card layer at 8.0 (`paper/page/contour.ts`), 1.8 m over the stage floor: the back wall stands against it. The stage floor is up to 1.8 m over the ground at the front edge; the stair in the middle of the front lands on the ground at 4.7.

## Layout

The anchor is the middle of the stage outline (27.7045769, 85.3150621). The point in `world/heroes/heroes.json` (27.7051, 85.315) is the middle of the Khula Manch ground, 58 m north of the stage. The tile build removes the OpenStreetMap building of the stage.

## Check

```
bun run pipeline validate x15_y17
bun run pipeline validate --heroes tundikhel
```
