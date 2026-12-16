# Singha Durbar (सिंहदरबार)

Tier B landmark on tile `x16_y16`. The recipe `paper.json` builds the west front from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **What stands**: only the west (front) wing is the old palace. A fire in 1973 destroyed the other wings, and they were rebuilt on the old foundation (Wikipedia, ICOMOS Nepal inventory).
- **Fire of 2025**: protesters set the building on fire on 9 September 2025 (Wikipedia). The recipe shows the front as it stood before that fire.
- **Date and designers**: Kumar Narsingh Rana and Kishor Narsingh Rana for Chandra Shumsher. The sources give 1903 (ICOMOS Nepal) and 1908 (Wikipedia) for the date.
- **Style**: neoclassical, with double-height Corinthian columns and an arched corridor (ICOMOS Nepal). "Well proportioned archways, between which rise double Corinthian colonnades", and a "dramatic central projection" (Spaces Nepal).
- **Porch**: "great pillars ... rise two floors above the ample porch" (Desmond Doig, Nepali Times). The recipe builds three storeys: an arcaded ground storey and two floors.
- **Lions**: lions flank the entrance (Around Trail). The recipe puts one lion card each side of the stair foot.
- **Pools**: the drive passes reflecting pools (Doig). The tile already has the pond from OpenStreetMap in front of the stair; the recipe adds no water.
- **Plan**: the west front of the OpenStreetMap outline (way 3148401) is 102.6 m long: a centre 30.8 m long that stands 6.5 m forward, between two wings of 35.9 m. It runs 12.8° clockwise from north and faces west.

## Parts

Sizes in metres, in the hero frame: the origin is the foot of the front stair, x runs along the front toward the south, z points out of the front (west).

| Part | Kit | Plan | Height over the terrace |
|---|---|---|---|
| Terrace (the site) | `terrace` | 106.6 by 21.2 | lid 7.14 over the anchor |
| Front | `facade`, 17 bays, 3 storeys of 5.5 | 102.6 by 8 | 16.5 to the cornice, 17.3 with it |
| Portico | part of the `facade`: the 5 middle bays | 30.2 wide, 6.5 forward of the wall | 18 to its cornice, then a pediment |
| Front stair | `plinth`, 34 steps of 0.21 by 0.35 | 10 wide, 11.9 long | 7.14 |
| Lions | `lion` | one each side of the stair foot | 2.0 |

Figures from a source:

- The length of the front (102.6 m), the length of the centre (30.8 m) and its step forward (6.5 m): the OpenStreetMap outline.
- Three storeys, an arcade on the ground storey, columns the full height of the portico: Doig, ICOMOS Nepal, Spaces Nepal.
- White plaster: the catalogue note of this landmark in `world/heroes/heroes.json` ("long white neo-classical facade").

Estimates (no source gives them):

- The storey height (5.5 m) and the 17 bays (6 in each wing, 5 in the centre).
- The pediment and the 1.5 m that the portico stands over the roofline.
- The step count of the stair. It follows from the terrace height.

## How the kit builds the front

The front is one `facade` part: one long wall of bays under one cornice. The 5 middle bays carry the portico. The wall is lime-white plaster.

Roof pitch: none of the real roof is in the sources. The roof is the flat lid of the cornice.

## Frame

- The anchor is the foot of the front stair (27.6980504, 85.3236606).
- `rotationDeg` is 102.8, so the front faces 12.8° north of west, as the OpenStreetMap outline does.
- The front wall of the wings stands 0.3 m in front of the surveyed front wall. The portico front stands 0.3 m in front of the surveyed centre.
- The footprint is the terrace outline: the wall block and the forecourt in front of it. The centre of the OpenStreetMap building is outside it, so the tile build keeps that building. It stands behind the front as the rebuilt wings and the court.
- The terrain grid under the front is not level. Along the wall it rises 8.3 m from the north end to the south wing. From the stair foot to the wall it rises 4.9 m.
- The lid is 7.14 m over the stair foot. That is 0.1 m over the highest ground measured under the terrace (7.02 m, at the back of the south wing, on a grid of 13 by 10 points). No measured ground stands over the lid.
- The front wall of the terrace is therefore 9.5 m high at the north end and 1 m to 2.4 m high along the south wing.
- The ground at the stair foot falls 1.8 m from south to north across the 10 m width of the stair. The south half of the first treads is under the ground; the north half stands over it.

## Not built

- The gate on the west road and the reflecting pools.
- The gilt lion with the flag on the roof (Doig). The kit has no roof figure.
- Open colonnades. The columns of the portico and the pilasters of the wings are printed on the wall.

## Check

```
bun run pipeline validate x16_y16
bun run pipeline validate --heroes singha-durbar
```
