# Golden Temple (हिरण्यवर्ण महाविहार)

Tier C landmark on tile `x16_y13`: Hiranya Varna Mahavihar (Kwa Bahal), the Buddhist courtyard monastery north of Patan Durbar Square. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the middle of the courtyard; x points east, z points south. The building stands 35° off the compass: its courtyard faces south-east, north-east, south-west and north-west. Heights are over the terrace lid.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Terrace (the site) | `terrace` | the OpenStreetMap outline, 25.1 by 26.1 | lid 1.4 over the anchor |
| Main temple, north-west side, facing the court | `pagoda`, 3 tiers, gilt roofs, brick | 10.1 by 7.3 | 18.3 with the finial |
| North-east and south-west wings | `facade`, brick, 15 bays, 2 storeys of 2.65 | 25.0 by 7.5 | 6.0 with the cornice |
| Entrance wing, south-east side, in two blocks | `facade`, brick, 3 bays, 2 storeys of 2.4 | 4.2 by 6.5 each, a passage of 2.5 between | 5.5 with the cornice |
| Swayambhu chaitya shrine, middle of the court | `pagoda`, 1 tier, gilt roof, on a podium of one level | 3.0 square, podium 4.2 | 6.0 |
| Lions at the outer gate | `lion` | a pair, 3.8 apart | 1.3 |
| Entrance stair from Bagalamukhi Marg | `plinth`, `fit: "ground"` | 2.4 wide | to the lid |

## From the references

- **Court**: a Newar bahal, a rectangular, almost square courtyard with buildings on four sides (Wikipedia). OpenStreetMap relation 4624856 gives the outer outline (25.1 by 26.1 m) and the open court (10.0 by 11.0 m). The wings are the space between, 7.5 m deep on each side.
- **Entrance**: the main entrance is on the south-eastern side (Wikipedia; Rubin Museum: "entrance on the east side"). The OpenStreetMap footway from Bagalamukhi Marg meets the outline in the middle of that side, so the passage is there. The stone main gate is flanked by a pair of stone lions (Wikipedia).
- **Main temple**: it stands opposite the entrance, on the western side (Wikipedia, Rubin Museum). It is four storeys high with three gilt roofs, and its facade is mostly gilt sculpture and engraved brick (Wikipedia, Ancient History Sites). The recipe builds a `pagoda` of 3 tiers with gilt roofs and brick walls. The lowest storey is 6.2 m high, as high as two storeys of the wings, so the first roof stands just over the wing roofline.
- **Central shrine**: an enshrined chaitya of Swayambhu in the middle of the court, under a gilt roof, with four doors (Wikipedia, Rubin Museum). The recipe builds a 1-tier gilt `pagoda` on a low podium.
- **Wings**: the vihara is described as a three-storey structure (Ancient History Sites). The recipe builds two storeys with a flat cornice, so that the gilt roofs of the temple stand clear over them (see Estimates).

## Roof pitch and steps

- **Main temple**: the kit builds each roof as an eave skirt (half the roof height) under a stepped lid (0.74 of the eave plan). Each roof is 0.42 of its storey wall: 2.60 m, 1.43 m and 0.79 m high, over storeys of 6.2 m, 3.41 m and 1.88 m (`shrink` 0.55). Each plan is 0.72 of the one below (`taper`). The eaves stand 1.0 m out at the lowest roof. A 2.0 m gilt finial crowns it.
- **Central shrine**: one gilt roof 1.0 m high with 0.8 m eaves on a 2.4 m storey, a 2.2 m finial, and one podium level 0.41 m high (0.35 m rise and the lid card), under the hero's 0.45 m step.
- **Entrance stair**: treads 0.4 m deep and 0.16 m high, fitted to the ground. The kit gives it 9 steps from the street to the lid.

## Frame and ground

- The anchor (27.6752237, 85.324602) is the middle of the open court in OpenStreetMap. The point in `world/heroes/heroes.json` (27.6749, 85.3243) is about 47 m south-west of it, outside the building. That file is outside this card's paths.
- The ground under the outline falls 2.4 m from the west corner (1.32 m over the anchor) to the middle of the north-east side (1.11 m under it), measured on the smooth heightfield on a 0.5 m grid. The kit stands every part at one height, so a printed page would leave the north-east wing in the air and bury the south-west wing. The site is a terrace: the lid is 1.4 m over the anchor, 0.08 m over the highest ground measured under it. Its walls are 0.08 m to 2.5 m high.
- The footprint is the outer outline of relation 4624856. The next tile build removes the OpenStreetMap building of the monastery (its centre is in the footprint) and no other building.

## Estimates (no source gives them)

- The storey heights of the wings and the temple, the temple's height (16.3 m to the top roof, 18.3 m to the finial top) and the eave overhangs.
- The size of the central shrine and its podium.
- The width of the entrance passage (2.5 m) and of the stair (2.4 m).

## Not built

- The bell tower over the entrance gate, the gate's roof and its torana. The kit stands every part on the lid, so nothing can stand on the wing. The passage is open to the sky.
- The two gilt elephants on tortoises inside the entrance. The kit has no elephant.
- The small tower with a gilt roof beside the main temple, the chaityas on the temple roofs, the banners and the struts.
- The pitched tile roofs of the wings: the `facade` kit has a flat cornice only.

## Check

```
bun run pipeline validate x16_y13
bun run pipeline validate --heroes golden-temple
```
