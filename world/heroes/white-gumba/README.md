# White Gumba (सेतो गुम्बा)

Tier C landmark on tile `x08_y20`: the Druk Amitabha Mountain nunnery (Seto Gumba), a group of white-walled monastery blocks on the hilltop above Ramkot. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, in the court between the blocks; x points east, z points south.

| Part | Kit | Plan | Height over the lid |
|---|---|---|---|
| Court and terrace (the site) | `terrace` | the compound, 70 m by 18 to 25 m | 0.16 over the anchor ground |
| Main temple, lower block | `facade`, 3 storeys, white, a porch over the middle 3 bays | 18.5 by 24, front to the west, onto the court | 10.8 |
| Main temple, upper hall | `facade`, 4 storeys, white | 12 by 14, 3 m east of the lower block's middle | 14.4 |
| Main temple, top room | `facade`, 4 storeys of 4.3, white | 6 by 6, 5 m east of the lower block's middle | 17.2 |
| South wing | `facade`, 2 storeys, white | 18.1 by 7.8, front to the north, onto the court | 6.8 |
| West block | `facade`, 3 storeys of 3.3, white | 14 by 14, front to the east, onto the court | 9.9 |

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Walls | White plaster, dark window frames, flat roofs with gilt ornaments; blocks step up the hill | Commons photos (Druk Amitabha Mountain Monastery, Amitabh Monastery); Wikipedia |
| Main temple plan | 24 m by 18.5 m, sides at 86.6° and 176.6° | OpenStreetMap way 341877110; place of worship node 14072964998 next to it |
| South wing plan | 18.1 m by 7.8 m, long side at 92.6° | OpenStreetMap way 341877126 |
| Compound | about 70 m east to west, the main temple at the east end, a court west of it | satellite imagery against the OpenStreetMap outlines |
| Gate | on the road south of the compound | OpenStreetMap node 14073012715 |

The sources give no heights and no plan of the west block. The recipe uses estimates from the photos, with a storey of about 3.5 m as the scale. The front of the main temple (to the west, onto the court) is an estimate from the plan of the compound.

## Terrace and ground

- The hill is drawn as card layers every 8 m (`paper/page/contour.ts`). The court and the main temple are on one layer. The next layer up starts at the north edge of the court, and the next layer down at the south edge.
- The anchor (27.7247898, 85.2618391) is where the smooth ground is at the top of the court's layer (0.04 m under it). The lid is 0.16 m over the anchor ground, 0.11 m over the layer.
- The footprint stays on the court's layer and under it: its north edge follows the foot of the upper layer, with a bend east of the court where the upper layer steps back. Along the south edge the lid is about 8 m over the lower layer; the terrace wall reaches 9 m under the lid (`below`), as the compound stands on a retaining wall over the slope.
- The terrace walls stand on the footprint: no card corner is more than 0.04 m outside the ring.
- The tile build removes the main temple (way 341877110) and the south wing (way 341877126). The north wing (way 341877109) has its middle on the upper layer, outside the footprint, and stays a tile building at the north edge of the court.

## Walk

The hero walks into the court from the north-west, between the west block and the upper layer, and to the porch of the main temple. The game moves the walker on the smooth ground model and draws his feet on the card or the lid. In the court the smooth ground is up to 3.7 m over the lid (at the north-west corner; 3.1 m measured on the walk); this is in the game, not in the recipe.

## Anchor

The point in `world/heroes/heroes.json` (27.7248, 85.2618) is about 4 m from the anchor. The tile does not change.

## Estimates (no source gives them)

- The storey counts and heights, the upper hall and the top room of the main temple, and the porch.
- The west block: its plan, its place and its storeys.

## Not built

- The roof ornaments: the gilt Dharma wheel with two deer, the victory banners and the gilt roofs. The kit has no card for them.
- The dark red band under the roofs and the Tibetan window frames. The facade kit prints palace bays.
- The north wing and the other buildings up the hill: they are tile buildings.
- The garden, the prayer wheels and the statues.

## Check

```
bun run pipeline validate x08_y20
bun run pipeline validate --heroes white-gumba
```
