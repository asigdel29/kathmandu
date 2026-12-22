# Kaiser Mahal (कैसर महल)

Tier C landmark on tile `x15_y18`. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Date and client**: Chandra Shumsher Rana built the palace in 1895 for his son Kaiser Shumsher, on the site of an older palace (Wikipedia). The Kaiser Library is in it.
- **Style and walls**: neo-classical, brick and mortar under plaster (Wikipedia). The recipe uses the kit's palace front (`facade`) in white plaster.
- **Plan**: three storeys and four wings (Remote Lands). OpenStreetMap maps the building as a ring round one courtyard (relation 1650246, old name Keshar Mahal): 53.9 m by 59.8 m, with the west range running on 21.8 m south of the south front. The courtyard is 28.3 m by 36.5 m.
- **Entrance**: the palace's east entrance faces the gate on Kanti Path (Urban Decay, 2017). The recipe puts a portico with a pediment on the middle three bays of the east wing.

## Parts

Sizes in metres, in the hero frame: the origin is the middle of the courtyard, x east, z south, turned 2.6° (`rotationDeg`) with the OpenStreetMap outline.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Paving (the site) | `page` | the building outline, 1 m out; the courtyard is paved | flat on the ground |
| North wing | `facade`, 14 bays, faces north | 53.9 by 9.0 | 3 storeys of 4.6, 14.5 with the cornice |
| West wing, courtyard half | `facade`, 10 bays, faces west | 36.8 by 15.2 | 3 storeys of 4.4, 13.9 |
| West wing, south half | `facade`, 9 bays, faces west | 36.1 by 15.2 | 3 storeys of 4.5, 14.2 |
| East wing | `facade`, 9 bays, faces east, portico over 3 bays | 36.8 by 10.3, portico 3 out | 3 storeys of 4.4, 13.9, portico 1.5 over the cornice |
| South wing | `facade`, 10 bays, faces south | 38.4 by 14.3 | 3 storeys of 4.6, 14.5 |

Abutting wings have different storey heights, so their cornice lids are not in one plane. The ground storey of every wing is an arcade.

## Ground

The smooth ground falls about 3.8 m across the palace, toward the north-east. Every wing is fitted to the highest ground under its plan (`ground: "fit"`, `fitTo: "high"`), so no wall sinks. The kit's stone skirt closes the gap down to the lowest ground. Ground under each part, against the ground at the anchor:

| Part | Lowest | Highest (the base) | Skirt |
|---|---|---|---|
| North wing | -2.27 | -0.42 | 1.85 |
| West wing, courtyard half | -2.12 | +0.85 | 2.97 |
| West wing, south half | -1.83 | +1.43 | 3.26 |
| East wing (with the portico) | -2.17 | +0.07 | 2.24 |
| South wing | -0.93 | +1.54 | 2.47 |

The west wing is two parts so that each half stands on its own ground; as one part its skirt would be 3.6 m.

## Frame

- The anchor is the middle of the courtyard (27.7147592, 85.3143739). The point in `world/heroes/heroes.json` (27.715, 85.3135) is about 90 m west, on the houses west of the palace. That file is outside this card's paths.
- The footprint is the building outline, 1 m out. The tile build removes the OpenStreetMap building (relation 1650246), whose centre is inside it.
- The Garden of Dreams hero is south-east of the palace. The two footprints do not overlap.

## Not built

- The kit has no pitched roof, balustrade, tower or dome. Each wing ends in the kit's flat cornice.
- The palace's gate on Kanti Path and the garden west of the palace stay as the tile draws them.
- Window rhythm, bay counts and storey heights are read from the photos, not from a survey.

## Check

```
bun run pipeline validate --heroes kaiser-mahal
bun run pipeline validate x15_y18
```
