# Basantapur Durbar Square (Hanuman Dhoka)

Tier A landmark on tile `x14_y17`. The recipe `paper.json` builds it from the landmark kit (`ensemble`, 21 parts). There
is no model file. The sources are in `hero.json` `references`.

## From the references

| Piece | Tiers | Plinth | Height | Sources |
|---|---|---|---|---|
| Taleju | 3 roofs, gilded sheets | 12 stages | 35-36.6 m (Korn: "some 40 m" with the plinth) | Korn, Wiesner, AroundTrail, Commons photo |
| Maju Dega | 3 roofs | 9 steps, 24.90 m x 24.95 m at the foot, 7.44 m high | 23.54 m; temple 16.10 m; ground floor 8.44 m | Korn (measured survey), Wikipedia |
| Trailokya Mohan Narayan | 3 roofs | 5 stages, central stair | not published | Nepali Times, The Longest Way Home |
| Shiva-Parvati | 1 roof, 2 storeys, faces south, 2 stone lions | 2 stages | not published | Lonely Planet, The Longest Way Home |
| Kumari Ghar | 3 storeys, entrance on the north side, 2 stone lions | stone plinth 0.6 m | not published | Lonely Planet, The Built Culture |
| Gaddi Baithak | white, 1908, colonnade of 3 arches between paired columns | - | - | Commons photo, Uncover Nepal |
| Basantapur tower | 9 storeys: 4 roofs over a 4-storey brick body | - | not published | Wikipedia (Nautalle Durbar), Commons photo |

Roof pitch: Gutschow gives 30 degrees as the usual slope of a temple roof; the Virginia Tech thesis measures 20-25 degrees
per tier on photographs. The Taleju photo on Commons gives about 23-25 degrees. The kit builds each roof 0.42 of its storey
high; the overhangs are set so that the lower roofs are 25-30 degrees (the planner computes the pitch from the eave edge
to the wall of the next storey).

## Parts

Sizes in metres, in the hero frame: x east, z south, origin at the anchor. The temples and wings are placed on their
OpenStreetMap outlines; the yaw of each follows its outline (the square's grid is turned about 11 degrees clockwise).

| Part | Kit | Size | Roof pitch |
|---|---|---|---|
| Taleju | `pagoda`, 3 tiers, gilt, storey 5.2 m | 12.5 square; podium 5 levels of 2.74 m, 47.7 at the foot (the OSM plinth) | 26.7, 25.9, 19.7 |
| Maju Dega | `pagoda`, 3 tiers, storey 4.41 m | 8.44 square; podium 5 levels of 1.428 m, 24.9 at the foot | 30.0, 29.1, 23.2 |
| Maju Dega stair | `plinth`, 36 steps of 0.2067 x 0.25 | 3.2 wide, up the east face to the top level (7.44 m) | - |
| Trailokya Mohan | `pagoda`, 3 tiers, storey 3.0 m | 6 square; podium 5 levels of 0.8 m, 13.1 at the foot | 28.7, 27.9, 22.2 |
| Trailokya stair | `plinth`, 21 steps of 0.2048 x 0.25 | 2.4 wide, up the east face to the top level (4.3 m) | - |
| Shiva-Parvati | `pagoda`, 1 tier, storey 6.0 m (two floors) | 12 x 7; podium 2 levels of 0.5 m; 2 lions | 27.4 |
| Kumari Ghar | `facade`, brick, 4 storeys of 3.4 m | 20.9 x 24; 2 lions at the north door | flat |
| Gaddi Baithak | `facade`, white, 2 storeys of 5.5 m, arcade, portico of 3 bays, end pavilions | 36.1 x 12, front to the west | flat |
| Gaddi Baithak south wing | `facade`, white, 2 storeys of 5 m | 31.6 x 14 | flat |
| Hanuman Dhoka wings (7) | `facade`, brick, 3 storeys of 3.4-3.6 m | on the OSM blocks round Nasal Chowk and Lohan Chowk | flat |
| Basantapur tower | `pagoda`, 4 tiers, storey 3.2 m, on a podium of 4 levels of 2.9 m | 9 square, 27.5 m high | 26.7, 25.1, 23.5, 15.7 |

Tier count: Taleju 3, Maju Dega 3, Trailokya Mohan 3, Shiva-Parvati 1, Basantapur tower 4 roofs. Plinth steps: Taleju 5
levels for 12 stages, Maju Dega 5 levels for 9 steps (the podium has at most 5 levels), Trailokya 5, Shiva-Parvati 2.
The hero climbs the Maju Dega stair and the Trailokya stair to the top level of the podium.

## Limits

- **The ground is not level.** The terrain grid under the square rises about 5 m from the Maju Dega steps to the Kumari
  Ghar and to the Taleju plinth. The kit stands every piece at the height of the anchor. The anchor is a low point between
  the Gaddi Baithak and the palace (0.8 m under the point in `world/heroes/heroes.json`), so no piece floats by more than
  0.2 m. The higher ground buries the foot of the others: the Taleju podium by 1.4-5.0 m, the Trailokya podium by 1.6-3.9 m,
  the Kumari Ghar by 3.4-5.0 m. The Kumari Ghar is therefore 4 storeys high in the recipe, so that about 3 storeys
  (10 m) stand over the ground.
- **Fewer plinth steps.** The kit's podium has at most 5 levels. Taleju (12 stages) and Maju Dega (9 steps) keep the
  height and the width of the real plinth in 5 levels.
- **Flat roofs on the palace.** The `facade` kit ends in one flat cornice. The real wings of Hanuman Dhoka have tiled
  hipped roofs; a pitched roof on the facade is a kit change.
- **Not built.** The Hanuman statue at the gate, the Taleju bell, Jagannath, Kal Bhairab, Narayan and the small shrines
  stay as the tile builds them (outside the footprint) or are left out. The garuda in front of Trailokya Mohan is left out.
- **Positions.** The sources give no plan of the square. Every piece is placed on its OpenStreetMap outline.

## Frame

The anchor (27.7041737, 85.3068986) is 10 m west and 14 m south of the point in `world/heroes/heroes.json`
(27.7043, 85.307). That file is outside this card's paths. `rotationDeg` is 0.

The footprint is one ring round the square (Maju Dega, Trailokya Mohan, Shiva-Parvati, Gaddi Baithak, Kumari Ghar), the
palace round Nasal Chowk and Lohan Chowk, and the Taleju plinth. The tile build removes the OSM buildings whose centres
fall inside it; the recipe rebuilds the named ones and the palace blocks. It leaves out Kasthamandap (its own hero), the
Narayan temple and the shops on the north side of the square.

## Check

```
bun run pipeline validate --heroes ktm-durbar-square
bun run pipeline validate x14_y17
```
