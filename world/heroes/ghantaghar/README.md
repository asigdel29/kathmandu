# Ghantaghar (घण्टाघर)

Tier B landmark on tile `x15_y17`. The recipe `paper.json` builds the clock tower from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Form**: a white square tower of the Rana years, rebuilt after the 1934 earthquake (Wikipedia, Republica). The Kathmandu Post calls it a five-storey white monument. The photo of 2018 shows, from the foot up: a plain shaft, the clock stage with a clock on each face, a cornice and a parapet, an open lantern of round arches, a wide round canopy, a dome and a short pinnacle.
- **Height**: the first tower of 1894 was 100 ft (30.5 m) high (ECS Nepal, Atlas Obscura). No source gives the height of the present tower. OpenStreetMap tags 15 m, but the photo shows the tower standing well over its four-storey neighbours. The recipe builds 28.6 m over the plinth, read from the photo with the clock stage as the scale.
- **Plan**: OpenStreetMap maps the tower's site as a round of 12 m across (way 194744621). The recipe uses that round as the footprint and stands a shaft 6.0 m square in its middle.

## Parts

All heights are over the lid of the round plinth.

| Part | Kit | Size (m) |
|---|---|---|
| Round plinth (the `terrace` site) | site | 12 across, lid 0.42 over the anchor |
| Shaft, three storeys, arcade on the ground storey | `facade` | 6.0 square, 4.2 per storey, cornice to 13.3 |
| Clock stage | `facade` | 5.4 square, 4.4 high, cornice to 18.4 |
| Parapet | `stupa` plinth level | 6.0 square, 0.9 high, to 19.3 |
| Lantern of round arches | `facade` | 4.4 square, 3.2 high, cornice to 23.2 |
| Canopy | `stupa` drum and flat dome | 7.9 across, 0.65 high |
| Dome and pinnacle | `stupa` | drum 4.4 across and 0.9 high, dome 2.2 high, five-step gilt pinnacle 1.6 high |
| Stair | `plinth`, fitted to the ground | 2.4 wide, rise 0.16, tread 0.4, on the south side |

The tower is turned 15 degrees, square to the Tri-Chandra campus building behind it (OpenStreetMap way 169444613).

## How the kit builds it

The kit has no tower piece. The shaft, the clock stage and the lantern are `facade` blocks set one on the other, each a little narrower. The parapet is the plinth level of a `stupa` part whose small dome is hidden in the lantern. The canopy and the dome are two `stupa` parts that stand on tall plinth levels hidden inside the lantern: a part can be raised 20 m at most (`baseY`). The eyes of their harmika boxes are inside the dome or 0.5 m wide under the pinnacle.

## Ground

The smooth ground under the round falls 0.68 m from the north-east edge to the south edge (world y 10.65 to 9.97; anchor 10.30). The lid is 0.42 m over the anchor, at 10.72: it clears the highest ground and the terrain card (10.68) on the north side, where the hero steps up onto it, and it stands 0.75 m over the street on the south side, where a stair of four steps fitted to the ground climbs to it.

## Limits of the kit

- No clock face. The kit prints windows in the bays of a facade; the four clocks and the yellow name plates under them are not built.
- The lantern is square with round arches. The real lantern has corner columns.
- The parapet is a plain stone band, not a balustrade.

## Layout

The anchor is the middle of the OpenStreetMap round (27.7075085, 85.3168184), 2 m from the point in `world/heroes/heroes.json`. The tile build keeps no building inside the round (a vertical ray scan over the footprint hits only the tower and the terrain).

The tile's Tri-Chandra campus building behind the tower stands 10 storeys high (OpenStreetMap `building:levels` 10). It is a tile matter and is not changed here.

## Check

```
bun run pipeline validate x15_y17
bun run pipeline validate --heroes ghantaghar
```
