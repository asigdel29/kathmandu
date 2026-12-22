# Dasharath Stadium (दशरथ रंगशाला)

Tier B landmark on tile `x15_y15`. The recipe `paper.json` builds the oval stands from the landmark kit (`ensemble` of `plinth` stairs and one `facade`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Date and use**: built in 1956 on the site of a large lotus pond, opened in 1958, renovated in 1998, 2011 and 2019; capacity 13,000 (Wikipedia).
- **Form** (Commons photographs of the 51st Tribhuvan University convocation): an athletics track round a football pitch, raked stands of plastic seats in blocks of blue, green and red, a covered main stand on one long side, roofs on posts over the stands, floodlight towers.
- **Plan**: the OpenStreetMap outlines. The stadium (way 16232252) is 219 m long and 138 m wide. Its long axis runs 15.7° west of north. The track (relation 8895748) is 189 m by 102 m outside; its inner edge is 163.4 m by 75.7 m. The pitch (way 172474075) is 106 m by 72 m. The stands are one C-shaped building round the north end, the east side and the south end (way 654424035, `height=13`, `min_height=3`), and the main stand on the west side (way 654424034, 85 m by 17.7 m).

## Parts

Sizes in metres, in the stadium frame: the origin is the centre spot, z runs along the long axis toward the south-south-east, x toward the east-north-east. The anchor is the centre spot, so this is also the hero frame (see Frame).

| Part | Kit | Plan | Height over its base |
|---|---|---|---|
| East stand | `plinth`, 40 steps of 0.2125 by 0.375, climbing east | 87.8 wide, 15 deep, foot 52 from the long axis | 8.5 |
| North and south ends | 10 `plinth` sections each, 40 steps, each climbing out from the curve centre | 16.3 wide at the foot, 15 deep, foot 51.4 from the curve centre | 8.5 |
| Main stand | `plinth`, 36 steps, climbing west | 85 wide, 13.5 deep | 7.65 |
| Main stand pavilion | `facade`, 17 bays, 3 storeys of 4.5, white, arcade | 85 by 3.9, behind the main stand | 14.2 |

Figures from a source:

- The plan: the curve centres 43.9 m each side of the centre spot and the foot of the stands 52 m out (from the inner track edge, 37.9 m radius, and the outer track edge); the back of the stands 67 m out (the C-shaped outline); the main stand length and depth (way 654424034).
- The C-shaped stand outline is tagged 13 m high from 3 m up (way 654424035, a roof over the stands). The stands stop at 8.5 m; the pavilion reaches 14.2 m.
- The covered main stand on the west side and the tiers of seats on the other three sides: the photographs.

Estimates (no source gives them):

- **Tiers (rows)**: the kit's stair rise is at most 0.2125 m, about half a seat row. 40 steps of 0.2125 m by 0.375 m are about 20 seat rows, 8.5 m high and 15 m deep: a rake of about 30°, read from the photographs.
- **Roof pitch**: the roofs over the stands are not built (the kit has no canopy on posts), so there is no roof pitch.
- **Plinth steps**: every stand is a stair the hero climbs: 40 steps (36 on the main stand).
- The pavilion storeys, its bays and its arcade.

## How the kit builds the oval

The `plinth` kit makes straight stairs. The east stand is one stair on the straight. Each curved end is 10 straight stairs, one for each 18° of the curve, each as wide as the chord at the foot. Between two sections a wedge opens toward the back, up to 4.7 m wide at the top row. It reads as the aisles between the blocks of seats.

The accents are flag blue (every fifth tread) and marigold (the stair sides). The real seats are blue, green and red.

## Frame

- `rotationDeg` is -15.7, so the long axis of the hero frame lies along the long axis of the stadium.
- **The anchor** is the centre spot (27.6950174, 85.3148807). The terrain grid under the stadium is not level: under the stands it lies from 4.1 m under to 3.9 m over the centre spot, highest under the main stand and the north-east end, lowest at the south-west end. The real site is level (a filled pond).
- **Ground fit.** Every part sets `"ground": "fit"`, so it stands on the ground under its own plan, not at the anchor height. The pavilion uses `"fitTo": "high"`: it sinks nowhere. Each of the 22 stairs uses `"fitTo": "high"` with a negative `baseY`, which sets the stair down from the highest ground under its plan (at the back) to 0.18 m under the highest ground of its front row. The first tread (0.2125 m) then clears the ground along the whole front, and the hero steps on where that ground is highest. `"fitTo": "mid"` alone would bury the front row of 12 sections, by up to 1.6 m (the east and main stands). `"high"` alone would leave the lowest first riser of 15 stairs over the hero's 0.45 m step (up to 1.42 m).
- **First riser.** The hero climbs a stair where the ground at its foot is at most about 0.03 m under the stair's base, so where the first riser is at most about 0.24 m. With a higher first riser the second riser, 0.375 m further in, is within reach of his body and stops him (in the walk test a first riser of 0.29 m stopped him). The 0.18 m set-in gives every stair a stretch of 0.8 m to 19 m along its front where he steps on.
- Where a stair stands over its ground, the kit's stone skirt closes the gap down to the ground. The skirt shows as a stone base in front of the stand, tallest where the ground falls along the front.

Heights in metres over the centre spot. "Plan" is the ground under the whole stair, "front row" is the ground along its foot, "skirt" is the height of the stone base at the lowest point of the front. The ends are numbered from east to west.

| Part | Ground, plan | Ground, front row | Fit | Stands at | Skirt |
|---|---|---|---|---|---|
| East stand | -2.21 to +2.42 | -2.21 to +1.66 | `high`, `baseY` -0.94 | +1.48 | 3.69 |
| North end 1 | +1.66 to +3.04 | +1.66 to +2.32 | `high`, `baseY` -0.90 | +2.14 | 0.48 |
| North end 2 | +2.32 to +3.11 | +2.32 to +2.92 | `high`, `baseY` -0.36 | +2.75 | 0.43 |
| North end 3 | +2.92 to +3.25 | +2.92 to +3.04 | `high`, `baseY` -0.39 | +2.86 | none |
| North end 4 | +2.67 to +3.91 | +2.67 to +3.01 | `high`, `baseY` -1.07 | +2.84 | 0.17 |
| North end 5 | +1.22 to +3.88 | +1.22 to +2.67 | `high`, `baseY` -1.39 | +2.49 | 1.27 |
| North end 6 | -1.08 to +2.34 | -1.08 to +1.22 | `high`, `baseY` -1.30 | +1.04 | 2.12 |
| North end 7 | -3.07 to -0.49 | -2.87 to -1.09 | `high`, `baseY` -0.77 | -1.26 | 1.61 |
| North end 8 | -3.79 to -2.64 | -3.34 to -2.87 | `high`, `baseY` -0.41 | -3.05 | 0.29 |
| North end 9 | -3.67 to -2.36 | -3.26 to -2.37 | `high`, `baseY` -0.18 | -2.54 | 0.72 |
| North end 10 | -2.57 to -0.44 | -2.36 to -0.45 | `high`, `baseY` -0.18 | -0.62 | 1.74 |
| South end 1 | -2.80 to -1.51 | -2.80 to -2.22 | `high`, `baseY` -0.88 | -2.39 | 0.41 |
| South end 2 | -3.09 to -2.49 | -3.02 to -2.80 | `high`, `baseY` -0.49 | -2.98 | 0.04 |
| South end 3 | -3.00 to -2.20 | -3.00 to -2.57 | `high`, `baseY` -0.55 | -2.75 | 0.25 |
| South end 4 | -2.57 to -1.50 | -2.57 to -2.08 | `high`, `baseY` -0.76 | -2.26 | 0.31 |
| South end 5 | -2.42 to -1.59 | -2.42 to -2.11 | `high`, `baseY` -0.70 | -2.29 | 0.13 |
| South end 6 | -3.21 to -1.93 | -3.21 to -2.42 | `high`, `baseY` -0.66 | -2.59 | 0.62 |
| South end 7 | -3.65 to -2.44 | -3.65 to -3.21 | `high`, `baseY` -0.94 | -3.38 | 0.27 |
| South end 8 | -4.01 to -2.99 | -4.00 to -3.65 | `high`, `baseY` -0.84 | -3.83 | 0.17 |
| South end 9 | -4.09 to -2.71 | -4.00 to -2.74 | `high`, `baseY` -0.20 | -2.91 | 1.09 |
| South end 10 | -2.73 to +0.23 | -2.73 to -0.14 | `high`, `baseY` -0.54 | -0.31 | 2.42 |
| Main stand | -0.35 to +3.10 | -0.21 to +2.95 | `high`, `baseY` -0.32 | +2.78 | 2.99 |
| Pavilion | -0.40 to +3.13 | | `high` | +3.13 | 3.5 (south-west side) |

- The `baseY` values follow the terrain grid of `x15_y15` as built today. A rebuilt grid can move the ground by a few centimetres; re-measure the front row and the first riser after a terrain change.
- **The anchor moves.** The point in `world/heroes/heroes.json` (27.6935, 85.3172) is in the houses about 250 m south-east of the stadium. A separate change moves it to the anchor.
- The footprint is the stadium outline (way 16232252). The tile build drops the two stand buildings of the tile (a1308848068, a1308848070), whose centres are inside it. The track and the pitch stay printed on the tile.
- The site is `none`: a printed page or a terrace would cover the pitch.

## Not built

- The roofs on posts over the stands and the floodlight towers.
- The seat colours: the treads are printed stone with a blue stripe.
- The gates and the outer walls: the back of each stand is open under its top row.

## Check

```
bun run pipeline validate x15_y15
bun run pipeline validate --heroes dashrath-rangasala
```
