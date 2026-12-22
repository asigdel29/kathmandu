# Kathmandu View Tower (काठमाडौं भ्यू टावर)

Tier C landmark on tile `x15_y17`: the unfinished concrete tower on the Old Bus Park site, east of Tundikhel and Ratnapark. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the tower's plan; x points east, z points south. Heights are over the anchor ground.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Apron (the site) | `page`, concrete paving | the tower's leaf-shaped plan, 4 m wider on every side | on the ground |
| Floors 1-4 | `facade`, 14 bays, 4 storeys of 3.3, white plaster | 56 by 34, long side toward 138 degrees (`yawDeg` 48) | 0.76 to 14.75 |
| Floors 5-8 | `facade`, the same plan | 56 by 34 | 14.75 to 28.74 |
| Floors 9-10 | `facade`, 4 storeys of 4.37 (the lower two inside the block under it) | 54 by 32 | 28.74 to 38.27 |

## From the references

- **Height**: planned as a 29-storey tower of 130 m (Wikipedia; The Himalayan Times, 2015). The first approval (2015) was for two basements and ten upper floors, and the builder put up a 12-storey structure, which is those two basements and ten floors (Khabarhub, 2025). A revised map of 2024 allows two basements and 17 upper floors; the work is held up by a dispute between the city and the builder (Khabarhub; ePardafas, 2025). The recipe builds the ten floors that stand.
- **Plan**: OpenStreetMap way 1373708583 is the tower's outline: a leaf of 3,111 m2, 81 m long from north-west to south-east and up to 50 m wide. The plot is 11,890 m2 (Khabarhub).
- **Form**: in aerial imagery (ESRI World Imagery) the tower is a bare concrete frame with a flat slab on top and a long shadow to the north-west.

## Frame and ground

- The anchor (27.7039373, 85.3172968) is the middle of the OpenStreetMap outline. The point in `world/heroes/heroes.json` (27.7035, 85.3164) is about 100 m west-south-west of the tower, on the road by the old bus stop; that file is outside this card's paths.
- The smooth ground under the tower's plan is 0.61 m under the anchor at its lowest and 0.76 m over it at its highest. The lowest block is a fitted part (`ground: "fit"`, `fitTo: "high"`): it stands on the highest ground under it, and its stone skirt shows up to 1.37 m on the low side and reaches 0.3 m into the ground.
- The blocks above stand at the anchor height with `baseY`: floors 5-8 on the lid of floors 1-4 (14.75), floors 9-10 at the kit's highest `baseY` (20), with their lower two storeys inside floors 5-8 so that their storey lines meet the lid at 28.74.
- The tile build removes the OpenStreetMap outline 1373708583 (its middle is on the footprint). The low building of way 1373708584 against the tower's south-west side stays a tile building.

## Estimates (no source gives them)

- The storey height (3.3 m) and the height of the top two storeys (4.37 m, from the kit's `baseY` limit).
- The plan as one rectangle: the kit's `facade` is a box, so the leaf is built as the largest rectangle inside it (56 by 34, 61 % of the outline). The printed apron shows the leaf.

## Not built

- The leaf-shaped plan and the curved walls (the kit has no curved wall); the bare concrete frame with open floors (the `facade` prints windows on plastered walls; the walls are the kit's cream plaster).
- The two basements, the cranes, the scaffolding and the site fence.

## Check

```
bun run pipeline validate x15_y17
bun run pipeline validate --heroes kathmandu-view-tower
```
