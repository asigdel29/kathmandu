# New Bus Park, Gongabu (नयाँ बसपार्क)

Tier C landmark on tile `x14_y21`: the middle of the valley's long-distance bus station at Gongabu, inside the north-west corner of the Ring Road. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the label point of the bus station's OpenStreetMap area; x points east, z points south. Every part is turned 4 degrees clockwise (`yawDeg` 4), as the station's buildings are. Every part is fitted to the highest ground under it (`ground: "fit"`, `fitTo: "high"`).

| Part | Kit | Plan | Height |
|---|---|---|---|
| Bus bays (the site) | `page`, grey paving | the middle of the station, 164 by 105 | on the ground |
| Island of counters and sheds | `facade`, 1 storey of 4.2, arcade, white plaster, and its round west end (1 storey of 3.9) | 61.6 by 36, and 17 by 23 | 4.99 and 4.69 |
| Office block | `facade`, 2 storeys of 3.4, white plaster | 39.3 by 22.6 | 7.59 |
| Block south of it | `facade`, 2 storeys of 3.2, arcade | 32 by 15.5 | 7.19 |
| Toilet block | `facade`, 1 storey of 3.0, brick | 31.3 by 9.2 | 3.79 |
| Three platform shelters | `facade`, 1 storey of 3.6, arcade | 50.7 by 3, two side by side and one to the east | 4.39 |

## From the references

- **What it is**: Gongabu Bus Park, known as Naya Bus Park, the central bus station of Kathmandu on the north-east corner of the Ring Road, owned by the city (Wikipedia). The Commons photo of the platforms shows long shelters on posts over raised platforms, with the buses in bays between them.
- **Plan**: OpenStreetMap way 58754707 is the whole station, 84,102 m2, with the malls on its north side. The recipe takes the middle of it, where the bus bays, the counters and the shelters are: the island (way 297888856), the office block (208543842), the block south of it (904040746), the toilet block (208543848) and the three shelters (1373633503, 1373633504 and 1373633505, mapped as `building=roof`).
- **Heights**: no source gives them. The storeys are estimates from the shadows in aerial imagery (ESRI World Imagery).

## Frame and ground

- The anchor (27.73317, 85.30806) is the label point of way 58754707. The point in `world/heroes/heroes.json` (27.7352, 85.3145) is 670 m east-north-east of it, by Gongabu Chowk, and on tile `x15_y21`; the station is on tile `x14_y21`. `heroes.json` is outside this card's paths.
- The ground falls to the north. The smooth ground under the parts is 3.59 m under the anchor at the lowest (the north shelter) and 1.20 m over it at the highest. The site has no card-layer relief (the card follows the smooth ground to 0.13 m). Each part stands on the highest ground under it; the stone skirt under it shows the slope on the low side: 1.26 m under the island, 1.43 m under the office block, 2.33 m and 2.49 m under the two western shelters.
- The tile build removes the OpenStreetMap buildings whose middle is on the footprint (the parts above). A vertical ray scan over the footprint (1 m grid) hits the hero's parts, the paving, vehicles and people of the tile, and at the north-west corner of the footprint one tile building whose middle is outside it.

## Not built

- The open shelters: the kit's `facade` is a closed block, so each shelter, and the island of counters and waiting sheds, is a block with an arcade printed on it. The curved roofs on posts, the raised platforms and the open lot inside the island are not built.
- The buses (the kit has no vehicle; the tile's traffic still drives through), the hipped roofs of the office block and the malls and hotels on the north side of the station (they stay tile buildings).

## Check

```
bun run pipeline validate x14_y21
bun run pipeline validate --heroes gongabu-bus-park
```
