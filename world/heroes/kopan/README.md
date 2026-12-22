# Kopan Monastery

Tier B landmark on tile `x21_y22`, built from the recipe `paper.json` (kit: `ensemble`, with no model file). Sources are in `hero.json` `references`.

## What the recipe builds

- **Main gompa**: three `facade` blocks, one inside the other, each taller and set further back. The front block is 3 storeys of lime-white plaster. A brick block behind it rises one storey higher, and a small white top room stands over that. The front has a porch over the middle 3 bays.
- **Snow lions**: a pair of `lion` cards, one each side of the entrance.
- **Court**: a `terrace` site on the gompa and the paved court in front of it, on the hilltop.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Plan and axis | 30.4 m by 19.8 m, long side at 77.6 deg | OpenStreetMap way 206085866 |
| Front | East-north-east, onto the paved court (way 1416492637); a kora path runs round the north and west sides (way 311542211) | OpenStreetMap; FPMT Mandala 1997 |
| Front storeys | 3 storeys of windows, a porch and balcony over the middle 3 bays, 1 window bay each side | Commons photo Kopan Monastery Main Gompa |
| Upper storeys | Rooms on the first and second floors, an apartment on the next floor, a small room on the top | FPMT Mandala 1997 |
| Hall | Seats 700, four pillars, 28 ft (8.5 m) ceiling at the statue | FPMT Mandala 1997 |
| Entrance | 5 steps up to the porch, a snow lion each side | Commons photos Kopan 02, Kopan 03 |
| Roof ornaments | A Dharma wheel between two deer, victory banners at the corners | FPMT Mandala 1997; Altitude Himalaya |

The sources do not give the height. The recipe uses an estimate from the photo, with a 2.2 m door as the scale:

- Front block: 19.8 m wide, 30.4 m deep, 3 storeys of 3.8 m, cornice at 12.1 m. Porch: 3 bays, 2 m forward of the wall, 1 m over the roofline.
- Brick block: 17 m by 20 m, 4 m back from the middle, 4 storeys of 3.8 m, top at 15.9 m.
- Top room: 7 m by 7 m, 7 m back from the middle, top at 18.3 m.
- Lions: 1.4 m high, 3.5 m each side of the axis, 1 m in front of the porch.

## Terrace and ground

The gompa stands on Kopan hill, and the ground falls to the south-east. The model ground falls about 5 m across the court and about 9 m from the north-west corner to the south edge. The page prints the hill as card layers every 8 m. The layer top under the gompa and the court is 0.23 m over the anchor ground, so the lid is at 0.4 m. Along the south edge the next layer down is 7.77 m under the anchor, and the terrace wall stands on it (`below` 8.6 m), as the gompa stands on a retaining wall over the slope. The next layer up starts just outside the north-west corner, so no part of the lid is under it.

The footprint is the convex hull of the gompa (way 206085866) and the paved court (way 1416492637). The terrace walls stand on the footprint: no card corner is more than 0.04 m outside the ring, from any start corner and both windings.

The tile build removes the gompa building (way 206085866). No other building has its middle in the footprint.

## Walk

The hero walks from the kora path north of the court onto the lid and to the porch between the lions. The ground at the north edge of the court is level with the lid, so no stair is needed. The steps that go down east from the court (way 311127890) are not built: the layer card there is up to 4 m above the ground model, and a fitted stair would be inside it.

On the lid the game draws the hero too high. It adds the foot lift (the printed layer top minus the ground model) to his height on the lid as well, and the ground model is under the lid here. In front of the porch the lift is 1.56 m. This is in the game code, not in the recipe.

## Anchor

The anchor is the middle of the gompa (OpenStreetMap way 206085866), 27.7424137, 85.3642172. The point in `world/heroes/heroes.json` (27.7427, 85.3637) is about 60 m to the west-north-west, on the garden west of the gompa. The tile does not change. That file is outside the paths of this card; it should move to the new point.

## Limits of the kit

- The facade kit prints palace bays: pilasters, a dentil cornice and shuttered windows. The Tibetan details are not printed: the dark red band under the roof with its white discs, the window frames that narrow upward, and the white valances.
- The plaster is lime-white. The real walls are a pale yellow.
- The roof ornaments (the Dharma wheel with two deer, the victory banners, the gilt eave over the balcony) are not built. The kit has no card for them.
- The 5 entrance steps are not built. A part stands on the lid; a stair stands on the ground under it.
- The stupas, the prayer-wheel house and the other buildings of the monastery are not part of this landmark. They are tile buildings.

## Check

```
bun run pipeline validate x21_y22
bun run pipeline validate --heroes kopan
```
