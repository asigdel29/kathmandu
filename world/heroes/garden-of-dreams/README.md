# Garden of Dreams (स्वप्नबगैँचा)

Tier B landmark on tile `x15_y18`. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Date and designer**: built in 1920 for Kaiser Shumsher Rana, designed by Kishore Narshingh (Wikipedia).
- **Contents**: 6,895 m² of gardens with three pavilions, an amphitheatre, ponds, pergolas and urns. Six pavilions stood at first, one for each season; half of the first garden remains (Wikipedia).
- **Style**: neo-classical, a formal and axial arrangement (Wikipedia). The recipe sets the pieces on the axis of the pond.
- **Pond**: OpenStreetMap maps the central pond 5.6 m wide and 17 m long, north to south (inside way 171301236). The recipe prints 14 m of it, with a stone edge.

## Parts

Sizes in metres, in the hero frame: the origin is the middle of the central pond, x east, z south.

| Part | Kit | Size |
|---|---|---|
| Paving and pond (the site) | `page` with a `river` line | a band 24 wide and 66 long from north-west to south-east; pond 5.6 by 14 |
| North-west pavilion | `shikhara`, one arcaded storey of 5.5 on two steps of 0.4 | 9 square, 9.4 high with the low roof |
| South-east pavilion | `shikhara`, one arcaded storey of 5 on two steps of 0.4 | 7.5 square, 8.9 high with the low roof |
| Amphitheatre steps | `plinth`, 6 steps of 0.2 by 0.9 | 10 wide, 1.2 high |
| Pond posts | `column`, no figure | 3 high, two |

Tier count: each pavilion has one storey. Roof pitch: each pavilion ends in the kit's stepped tower, 1.6 m of 24 thin layers, so it shows as a low stepped roof with a small gilt finial. Plinth steps: two under each pavilion, six in the amphitheatre.

## Limits

- **Two pavilions, not three.** The terrain grid falls about 12 m across the garden, from north-east to south-west. The kit stands every piece at the height of the anchor. Only the line from north-west to south-east through the pond is level, so the pieces stand on that line. A third pavilion would float or sink by 2 m or more.
- **Positions.** The sources do not give the positions of the pavilions or of the amphitheatre. Only the pond is placed from a map.
- The pavilion that OpenStreetMap maps west of the pond (way 389742604) stays a plain tile building. The ground there is 4.5 m under the anchor.
- The kit has no pergola, urn or lawn. The paving covers the lawns of the tile inside the band.

## Frame

The anchor is the middle of the central pond (27.7141037, 85.3148491). The point in `world/heroes/heroes.json` (27.7146, 85.3144) is 70 m north-west, on the Kaiser Mahal building. That file is outside this card's paths; it should move to the new point. `rotationDeg` is 0.

The footprint is the paved band. No OpenStreetMap building has its centre inside it.

## Check

```
bun run pipeline validate x15_y18
bun run pipeline validate --heroes garden-of-dreams
```
