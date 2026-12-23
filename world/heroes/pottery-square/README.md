# Pottery Square (कुम्हाले टोल)

Tier C landmark on tile `x29_y12`: Pottery Square (Talako Tole, Kumhale Tole) in Bhaktapur, south-west of Taumadhi, the brick-paved square where the potters set their pots out to dry, with the two-roofed Jetha Ganesh temple and a small one-roofed shrine. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the catalogue point of the square (4 m west of the OpenStreetMap point); x points east, z points south. Heights are over the foot of each part's plinth.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Paving (the site) | `page` | the open square between the house rows on the north and south, east of the card-layer step (see Frame and ground) | on the ground |
| Jetha Ganesh temple | `pagoda`, 2 tiers, kraft tile roofs, brick body | 4.2 by 4.2 at the lowest storey, centre (7, -2) | 7.4 to the top roof, 8.7 with the finial |
| Its plinth | the pagoda's `podium`, 2 levels of 0.26 m | 6.2 by 6.2 at the foot | 0.52 |
| Small shrine | `pagoda`, 1 tier, kraft tile roof, brick body | 2.6 by 2.6, centre (14.5, 2) | 3.2 to the roof, 4.7 with the finial |
| Its plinth | `podium`, 1 level of 0.3 m | 3.6 by 3.6 | 0.3 |

## From the references

- **Square**: brick paving laid in herringbone, framed by four- and five-storey brick houses with carved windows; rows of grey and black pots dry on the paving and on low brick platforms; straw and clay heaps at the edges (Wikimedia Commons: "Pottery Square, Bhaktapur" and "La place des potiers").
- **Jetha Ganesh**: a small temple of two tile roofs over a brick and timber storey, on a low plinth (Wikimedia Commons: "Jetha Ganesh, Bhaktapur"). The photo shows the lower roof about 1.6 times the height of a person over the plinth, and two roofs of about equal pitch. The recipe builds 2 tiers, 4.2 m square, storeys of 2.6 and 2.2 m.
- **Small shrine**: the panoramas from the south-east corner of the square (Commons, panoramio) show a single-roofed shrine beside the two-roofed temple. The recipe builds a 1-tier pagoda, 2.6 m square.

## Frame and ground

- OpenStreetMap has the square as a point (node 12287948902, "Pottery Square (Talako Tole)") and no outline of the square or of the temples. The anchor is the point in `world/heroes/heroes.json`, 4 m west of it, on the west edge of the open square. The footprint keeps clear of the OpenStreetMap house outlines on the north (0.6 m from the nearest) and south, and of the shop awnings on the north row.
- The places of the two temples are estimates from older aerial imagery (Bing), where two dark roofs stand in the open square, and from the panoramas. The imagery places them to about 5 m.
- The smooth ground falls to the east and south-east: from +0.71 m (north-west corner of the footprint) to -2.90 m (east corner), against the anchor. A card layer of the tile's relief (the 8 m layer at world y 40, 1.8 m over the anchor) covers the south-west part of the square, along a line from (-4, -5) to (11, 8). The footprint stops 1 m short of that line, so no part and no print is under the card.
- Both temples are fitted parts (`ground: "fit"`, `fitTo: "high"`). Jetha Ganesh: the ground under its plinth foot falls from -0.18 to -1.34 m; the plinth foot stands at the highest point and the stone skirt under it shows up to 1.2 m on the south-east side. The small shrine: the ground falls from -1.62 to -2.26 m; its skirt shows up to 0.64 m on the south-east side.
- A vertical ray scan over the footprint (1 m grid) hits no tile building: only the hero, pigeons and the awning edges of the north row.

## Estimates (no source gives them)

- The places of the temples, their plan sizes, storey heights, taper, overhang, finials and plinth heights.
- The outline of the square on the east (the houses there have no outline in OpenStreetMap).

## Not built

- The pots drying in rows, the potters' wheels, the straw and clay heaps and the brick drying platforms: the kit has no small props.
- The pati (open rest house) and the shrines at the edges of the square; the part of the square under the card-layer step.
- The white plaster walls of the small shrine: the kit's pagoda body is brick or timber.

## Check

```
bun run pipeline validate x29_y12
bun run pipeline validate --heroes pottery-square
```
