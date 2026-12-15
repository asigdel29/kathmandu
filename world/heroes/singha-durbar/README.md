# Singha Durbar (सिंहदरबार)

Tier B landmark on tile `x16_y16`. The recipe `paper.json` builds the west front from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **What stands**: only the west (front) wing is the old palace. A fire in 1973 destroyed the other wings, and they were rebuilt on the old foundation (Wikipedia, ICOMOS Nepal inventory).
- **Fire of 2025**: protesters set the building on fire on 9 September 2025 (Wikipedia). The recipe shows the front as it stood before that fire.
- **Date and designers**: Kumar Narsingh Rana and Kishor Narsingh Rana for Chandra Shumsher. The sources give 1903 (ICOMOS Nepal) and 1908 (Wikipedia) for the date.
- **Style**: neoclassical, with double-height Corinthian columns and an arched corridor (ICOMOS Nepal). "Well proportioned archways, between which rise double Corinthian colonnades", and a "dramatic central projection" (Spaces Nepal).
- **Porch**: "great pillars ... rise two floors above the ample porch" (Desmond Doig, Nepali Times). The recipe builds the centre with three arcaded storeys and the wings with two.
- **Lions**: lions flank the entrance (Around Trail). The recipe puts one lion card each side of the stair foot.
- **Pools**: the drive passes reflecting pools (Doig). The tile already has the pond from OpenStreetMap in front of the stair; the recipe adds no water.
- **Plan**: the west front of the OpenStreetMap outline (way 3148401) is 102.6 m long: a centre 30.8 m long that stands 6.5 m forward, between two wings of 35.9 m. It runs 12.8° clockwise from north and faces west.

## Parts

Sizes in metres, in the hero frame: the origin is the foot of the front stair, x runs along the front toward the south, z points out of the front (west).

| Part | Kit | Plan | Height over the terrace |
|---|---|---|---|
| Terrace (the site) | `terrace` | 105 by 14, rounded corners | lid 3.4 over the anchor |
| Centre, 5 bays | `shikhara`, 3 arcaded storeys of 5.5 | 6.16 square each, 30.8 in all | 19.9; the middle bay 20.9 |
| Wings, 6 bays each | `shikhara`, 2 arcaded storeys of 6.5 | 6 square each, 36 in all | 16.4 |
| Front stair | `plinth`, 20 steps of 0.17 by 0.25 | 10 wide, 5 long | 3.4 |
| Lions | `lion` | one each side of the stair foot | 2.0 |

## How the kit builds a neoclassical front

The kit has no palace piece. Each bay is a `shikhara` part whose arcaded storeys carry the print of pale stone arches, pilasters and a cornice. Its tower is 2 m of 24 thin layers, so it shows as a low stepped roof with a small gilt finial. The upper storey of each bay is 12 % narrower than the lower one; that is the kit's rule.

Roof pitch: none of the real roof is in the sources. The stepped roof is the kit's tower, kept low.

## Frame

- The anchor is the foot of the front stair (27.6980374, 85.3237249). The point in `world/heroes/heroes.json` (27.6983, 85.3230) is 77 m west of the front and stays as it is, because that file is outside this card's paths.
- `rotationDeg` is 102.8, so the front faces 12.8° north of west, as the OpenStreetMap outline does.
- The footprint is the terrace outline, a strip in front of the OpenStreetMap building. The centre of that building is outside the strip, so the tile build keeps it. It stands behind the bays as the rebuilt wings and the court.
- The bays therefore stand 6 m to 7 m forward of the surveyed front wall. The wing bays end 0.3 m in front of that wall; the centre bays reach 1.2 m into it.
- The terrain grid under the front rises 9 m from the north end to a point south of the centre. The lid is 3.4 m over the stair foot. The ground still stands up to 1.9 m over the lid for a few metres south of the centre.

## Not built

- The gate on the west road and the reflecting pools.
- The gilt lion with the flag on the roof (Doig). The kit has no roof figure.
- White stucco. The kit prints the arcade in pale stone.

## Check

```
bun run pipeline validate x16_y16
bun run pipeline validate --heroes singha-durbar
```
