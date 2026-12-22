# Kirtipur Bagh Bhairab

Tier B landmark on tile `x10_y13`, built from the recipe `paper.json` (kit: `ensemble`, with no model file). Sources are in `hero.json` `references`.

## What the recipe builds

- **Temple**: a `pagoda` of 3 tiers with brick walls and kraft tile roofs, on one low stone step. It faces south-south-west, toward the gate of the court.
- **Court**: a `terrace` site on the walled court of the temple. The temple stands at its north end.
- **Stair**: a short flight at the south edge of the court, fitted to the ground (`fit: "ground"`).

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Tiers | 3 roofs, rectangular plan | Wikipedia; Sannidhi; Karma Nepal |
| Front | South face (the weapons hang there), gate from the road to the south | Sannidhi |
| Plan and axis | 9.6 m by 8.3 m, long side at 108.6 deg | OpenStreetMap way 317754748 |
| Court | Walled quadrangle, about 30 m by 33 m | OpenStreetMap way 317754743; Sannidhi (about 30 m by 50 m) |
| Base | A low raised brick platform with one step | Luxury Retreats guide; Commons photos (Kirtipur 01, 03) |
| Roof pitch | About 30 deg on the lowest roof, deep eaves over a post verandah | Commons photo IMG_8037_03 |
| Lower roofs | Clay tile (jhingati); the top roof is metal | Karma Nepal; Commons photos |
| Position | 27.6794426, 85.2764636 | Wikipedia |

The sources do not give the height. The recipe uses an estimate from the photos (a door of about 2.2 m as the scale): about 12 m to the tip of the finial.

- `pagoda`: walls 8.4 m by 7.1 m, `storeyHeight` 2.8 m, `taper` 0.8, `shrink` 0.85, `overhang` 1.0 m (eaves 10.4 m by 9.1 m), `finial` 1.3 m.
- `podium`: 1 level, 0.35 m high, 0.6 m out from the walls. It is 9.6 m by 8.3 m, the OpenStreetMap outline. The hero steps onto it (one level is lower than his 0.45 m step).
- Stair: rise 0.2 m, tread 0.4 m, 3 m wide. The step count comes from the ground at the gate.

## Terrace and ground

The court is a hilltop terrace. The ground model falls about 4 m from the west side of the court to the east side, and stone steps go down to the east from the east gate (OpenStreetMap way 320166748). The page prints the hill as card layers every 8 m. The layer top round the court is 4.46 m over the anchor ground, so the lid is at 4.6 m. On the east side, the terrace wall stands over the next layer down, as the court wall stands over the slope.

The footprint is the court of OpenStreetMap way 317754743. Its west edge is moved 0.5 m inside the long building on the west side (way 649092583), so that building stays. The terrace walls stand on the footprint: no card corner is more than 0.04 m outside the ring, from any start corner.

The tile build removes the three OpenStreetMap buildings inside the footprint (ways 649092577, 649092579 and 649092581). The photos show an open paved court there with small shrines.

## Anchor

The anchor is the middle of the temple (OpenStreetMap way 317754748), 27.679476, 85.2764945. The point in `world/heroes/heroes.json` (27.6788, 85.2778) is about 150 m to the south-east, on houses. The tile does not change. That file is outside the paths of this card; it should move to the new point.

## Limits of the kit

- The roof profile is fixed in the kit: an eave skirt under a stepped lid, 0.42 of the storey height. On the lowest roof that is 1.18 m of rise over about 3.5 m from the eave to the top, about 19 deg against the 30 deg of the photo.
- All three roofs are kraft. The real top roof is metal, with a row of small finials on its ridge; the kit gives one finial.
- The swords and shields on the south face are not printed. The kit has no print for them.
- The two stone elephants at the stair to the verandah are not built. The kit has lion cards, not elephants.
- The ground storey is a verandah of posts round the inner wall. The kit builds a closed storey.
- The small shrines in the court are not built. No map source gives their positions.

## Check

```
bun run pipeline validate x10_y13
bun run pipeline validate --heroes kirtipur-bagh-bhairav
```
