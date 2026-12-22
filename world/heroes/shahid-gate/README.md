# Shahid Gate (शहीद गेट)

Tier C landmark on tile `x15_y16`. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Name and date**: the memorial arch Nepal Smarak, called Shahid Gate, designed by Shankar Nath Rimal and inaugurated on 13 April 1961 (Wikipedia). It honours four martyrs who stood up to the Rana rule; their statues stand on its arms (Wikipedia).
- **Height**: 40 ft, 12.2 m (Himalayan News Service, citing Saphalya Amatya, *Monuments Around Tundikhel*). The recipe builds 12.1 m from the platform top to the top of the crowning pavilion, and a small gilt finial over it.
- **Form**: a pagoda-style memorial (Rimal, in Farakdhar). One tall arch, wide enough for an elephant with a howdah and an open umbrella, carries a small roofed pavilion at its apex (the photos). A lower roofed pavilion with one arched opening stands at each foot of the arch and holds the busts (the photos).
- **Platform**: the memorial stands on a platform reached by a flight of stairs, in a round garden (Rai, *Memorial Architecture*, 2011). Relief panels are fixed to the platform under the arch (Kathmandu Post).
- **Stone**: the photos show the arch and the pavilions faced in pinkish-grey stone blocks. The recipe uses the kit's pink plaster for the arch block and the kit's stone for the pavilions.
- **Orientation**: the photo with Dharahara behind the arch shows the arch face-on from the east, so the arch spans north to south and faces east and west.

## Parts

Sizes in metres, in the hero frame: the origin is the middle of the round garden (OpenStreetMap way 193705373), x east, z south. `rotationDeg` is 0.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Platform (the site) | `terrace` | 9 by 21, the long side north to south | lid 0.8 over the anchor |
| Arch block | `facade`, 3 bays, one arcaded storey, faces east | 8.4 by 2.6 | 7.4, 8.1 with the cornice |
| Crowning pavilion | `shikhara`, one arcaded storey of 2.4, a stepped top of 1.6, gilt finial | 2.8 square | on the arch block's cornice, top 12.1 over the platform |
| North and south pavilions | `shikhara`, one arcaded storey of 3.0, a stepped top of 1.4 | 5.0 square, 0.1 from the arch block | 4.4 |
| East stair | `plinth`, 8 steps of 0.1675 by 0.35 | 3 wide, 2.8 long | from the drawn ground to the lid |
| West stair | `plinth` fitted to the ground, 18 steps of 0.16 by 0.35 | 3 wide, 6.3 long | from the walk ground to the lid |

## Ground

- The drawn ground here is one flat card layer, 0.54 m under the smooth ground at the anchor. The smooth ground under the platform runs from -2.24 m (south-west corner) to +1.74 m (north-east corner).
- The lid is 0.8 m over the anchor, 1.34 m over the drawn ground, so the platform shows as a low stone base on every side.
- East stair: the smooth ground at its foot is over the drawn ground, so the stair stands on the drawn ground (`baseY` -0.54) and reaches the lid in 8 steps. The walk ground meets its treads; the hero climbs it.
- West stair: the smooth ground at its foot is about 1.5 m under the drawn ground. A stair standing on the drawn ground was a wall for the walk there (measured: stuck at the first tread). The stair is fitted to the smooth ground (`fit: "ground"`): 18 steps of 0.16, the lowest 10 inside the card, 8 over it. The hero climbs it.
- The walk follows the smooth ground (a game limit): on the north part of the platform the hero walks over the lid (0.40 m measured at (3.2, -7.2); up to 0.94 m at the north-east corner).

## Frame

- The anchor is the middle of the round garden (27.699587, 85.314966). The point in `world/heroes/heroes.json` (27.6997, 85.3147) is about 30 m west-north-west, on the road round the garden. That file is outside this card's paths.
- The footprint is the platform. No OpenStreetMap building is in it.

## Not built

- The arch itself: the kit has no arch piece. The arch block is a wall with three tall round-headed openings under one cornice, and the hero cannot pass through it.
- The four busts and the statue on the top: the kit has no figure piece.
- The relief panels, the fence round the garden and the flag.
- The heights of the pavilions and the size of the platform are read from the photos, not from a survey.

## Check

```
bun run pipeline validate --heroes shahid-gate
bun run pipeline validate x15_y16
```
