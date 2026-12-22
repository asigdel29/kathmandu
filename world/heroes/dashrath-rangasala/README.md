# Dasharath Stadium (दशरथ रंगशाला)

Tier B landmark on tile `x15_y15`. The recipe `paper.json` builds the oval stands from the landmark kit (`ensemble` of `plinth` stairs and one `facade`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Date and use**: built in 1956 on the site of a large lotus pond, opened in 1958, renovated in 1998, 2011 and 2019; capacity 13,000 (Wikipedia).
- **Form** (Commons photographs of the 51st Tribhuvan University convocation): an athletics track round a football pitch, raked stands of plastic seats in blocks of blue, green and red, a covered main stand on one long side, roofs on posts over the stands, floodlight towers.
- **Plan**: the OpenStreetMap outlines. The stadium (way 16232252) is 219 m long and 138 m wide. Its long axis runs 15.7° west of north. The track (relation 8895748) is 189 m by 102 m outside; its inner edge is 163.4 m by 75.7 m. The pitch (way 172474075) is 106 m by 72 m. The stands are one C-shaped building round the north end, the east side and the south end (way 654424035, `height=13`, `min_height=3`), and the main stand on the west side (way 654424034, 85 m by 17.7 m).

## Parts

Sizes in metres, in the stadium frame: the origin is the centre spot, z runs along the long axis toward the south-south-east, x toward the east-north-east. The hero frame is this frame moved to the anchor (see Frame).

| Part | Kit | Plan | Height over the anchor |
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
- The kit stands every part at the height of the anchor. The terrain grid under the stadium is not level: under the foot of the stands it lies from 4.0 m under to 2.95 m over the centre spot, highest under the main stand and lowest at the south-west end. The real site is level (a filled pond).
- **The anchor** is on the pitch, 23.5 m east-north-east and 26.25 m south-south-east of the centre spot (27.6948467, 85.3151821), where the ground is 2.5 m under the centre spot. So the foot of every stand is 2.5 m under the centre spot. The front edge of the south-west sections stands up to 1.5 m over the ground there; the side walls of the stairs reach 2.5 m under the foot and close the gap at the sides. Elsewhere the lowest rows are under the ground, by up to 5.45 m at the middle of the main stand.
- **The anchor moves.** The point in `world/heroes/heroes.json` (27.6935, 85.3172) is in the houses about 250 m south-east of the anchor, outside the stadium. A separate change moves it to the anchor.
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
