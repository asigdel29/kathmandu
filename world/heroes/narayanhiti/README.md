# Narayanhiti Palace Museum (नारायणहिटी दरबार संग्रहालय)

Tier B landmark on tile `x15_y18`. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Date and architect**: King Mahendra ordered the palace in 1963. Benjamin Polk designed it. Construction ended in 1969 (Wikipedia).
- **Composition**: a horizontal composition that runs east to west, with a "high central throne room and its even higher temple spire to the right" (Polk, quoted in the Himalayan Times and in the SOAS thesis).
- **Roofs**: a hipped pagoda roof with a pinnacle over the throne room, and large eaves (SOAS thesis, Bijju's Collections). The recipe builds the throne room as a `pagoda` of two tiers with a 3 m overhang and a gilt finial. Each wing is a `pagoda` of one tier with a 2.5 m overhang.
- **Roof pitch**: the kit builds each roof as an eave skirt under a stepped lid, 0.42 of the wall height. The kit has no sloped hip, so the pitch is stepped.
- **Walls**: brick is the facing material (SOAS thesis). The kit prints Newari brick.
- **Throne room height**: the hall is 60 ft (18.3 m) high and stands above the reception hall (Wikipedia, Bijju's Collections). The recipe builds 23.0 m of wall and roof over the terrace: two storeys of 9.0 m and 7.2 m with their roofs.
- **Temple spire**: higher than the throne room (Polk). The recipe builds a `shikhara` that ends 31 m over the terrace. The exact height is not published; the ratio is read from the photos.
- **Plan**: the OpenStreetMap outline (way 338888000) is 102 m long. The wings, the centre block and the south and north projections follow it.
- **Stair**: OpenStreetMap maps the front steps as a way 7.5 m long (way 1327280208). The recipe builds 12 steps of 0.17 m by 0.625 m, 12 m wide. The count is the kit's, not a survey.

## Parts

Sizes in metres, in the hero frame: the origin is the foot of the front stair, x runs along the front to the east, z toward the viewer.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Terrace (the site) | `terrace` | the palace outline, 0.5 to 1.2 out | lid 2.04 over the anchor |
| Throne room | `pagoda`, 2 tiers | 17.6 by 18 | 23.0, finial 2.5 |
| Temple spire | `shikhara`, 14 layers on one arcaded storey | 8 square | 31 with the finial |
| West wing | `pagoda`, 1 tier | 47.1 by 25 | 11.4 |
| East wing | `pagoda`, 1 tier | 26.7 by 20 | 11.4 |
| South block | `pagoda`, 1 tier | 13.2 by 15.9 | 7.1 |
| North block | `pagoda`, 1 tier | 15 by 7.6 | 11.4 |
| Front annexe | `pagoda`, 1 tier | 28.8 by 10.5 | 5.7 |
| Front stair | `plinth` | 12 wide, 7.5 long | 2.04 |

The front annexe replaces OpenStreetMap way 1813414018, a low building in front of the east wing. Its height is not published; the recipe keeps it under the wing's eave.

## Frame

- The anchor is the foot of the front stair (27.7147245, 85.3180556), so the stair stands on the ground. The point in `world/heroes/heroes.json` (27.7141, 85.3186) is 87 m south-east of the palace and stays as it is, because that file is outside this card's paths.
- `rotationDeg` is 6.1: the long edges of the OpenStreetMap outline run 6.1° clockwise from east.
- The terrain grid under the palace falls 8.7 m toward the west end. The terrace lid clears the highest ground, and its walls reach 11 m down, so the west end shows a high stone wall.
- The footprint is the terrace outline. The tile build removes the two OpenStreetMap buildings inside it (ways 338888000 and 1813414018).

## Not built

- The south gate on Durbar Marg is 165 m south of the stair. It is outside the footprint.
- The east guest block (OpenStreetMap way 338887988) stays a plain tile building.
- The kit has no pink plaster print. The walls show the brick of the kit.

## Check

```
bun run pipeline validate x15_y18
bun run pipeline validate --heroes narayanhiti
```
